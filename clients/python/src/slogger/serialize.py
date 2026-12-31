"""Turn arbitrary Python values into the protocol's typed value tree (Node)."""

from __future__ import annotations

import dataclasses
import enum
import math
from typing import Any, Dict, List, Optional

MAX_DEPTH = 6
MAX_ITEMS = 100
MAX_STR = 10_000

Node = Dict[str, Any]


def _cls(value: Any) -> str:
    return type(value).__qualname__


def _str(s: str) -> Node:
    if len(s) > MAX_STR:
        return {"t": "str", "v": s[:MAX_STR], "more": len(s) - MAX_STR}
    return {"t": "str", "v": s}


def _safe_repr(value: Any) -> str:
    try:
        r = repr(value)
    except Exception as e:  # repr itself can raise
        r = f"<repr failed: {type(e).__name__}>"
    return r if len(r) <= MAX_STR else r[:MAX_STR] + "…"


def _object_attrs(value: Any) -> Optional[Dict[str, Any]]:
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {f.name: getattr(value, f.name, None) for f in dataclasses.fields(value)}
    attrs: Dict[str, Any] = {}
    d = getattr(value, "__dict__", None)
    if isinstance(d, dict):
        attrs.update(d)
    for klass in type(value).__mro__:
        for slot in getattr(klass, "__slots__", ()) or ():
            if isinstance(slot, str) and slot not in ("__dict__", "__weakref__") and hasattr(value, slot):
                attrs[slot] = getattr(value, slot)
    return attrs if attrs or d is not None else None


def to_node(value: Any, depth: int = 0, path: Optional[set] = None) -> Node:
    path = path if path is not None else set()

    # Scalars first (bool before int: bool is an int subclass).
    if value is None:
        return {"t": "null"}
    if isinstance(value, bool):
        return {"t": "bool", "v": value}
    if isinstance(value, enum.Enum):
        return {"t": "repr", "cls": _cls(value), "v": f"{_cls(value)}.{value.name}"}
    if isinstance(value, int):
        return {"t": "num", "v": str(int(value)), "kind": "int"}
    if isinstance(value, float):
        v = "nan" if math.isnan(value) else ("inf" if value == math.inf else ("-inf" if value == -math.inf else repr(value)))
        return {"t": "num", "v": v, "kind": "float"}
    if isinstance(value, str):
        return _str(value)
    if isinstance(value, (bytes, bytearray)):
        return {"t": "repr", "cls": _cls(value), "v": _safe_repr(bytes(value[:MAX_ITEMS * 10]))}

    oid = id(value)
    if oid in path:
        return {"t": "circular", "cls": _cls(value)}
    if depth >= MAX_DEPTH:
        return {"t": "maxdepth", "cls": _cls(value)}

    path.add(oid)
    try:
        if isinstance(value, dict):
            entries: List[List[Node]] = []
            for i, (k, v) in enumerate(value.items()):
                if i >= MAX_ITEMS:
                    break
                entries.append([to_node(k, depth + 1, path), to_node(v, depth + 1, path)])
            node: Node = {"t": "dict", "cls": _cls(value), "entries": entries}
            if len(value) > MAX_ITEMS:
                node["more"] = len(value) - MAX_ITEMS
            return node

        if isinstance(value, (list, tuple, set, frozenset)):
            items = []
            for i, v in enumerate(value):
                if i >= MAX_ITEMS:
                    break
                items.append(to_node(v, depth + 1, path))
            node = {"t": "list", "cls": _cls(value), "items": items}
            if len(value) > MAX_ITEMS:
                node["more"] = len(value) - MAX_ITEMS
            return node

        if isinstance(value, type) or _is_function(value):
            return {"t": "fn", "v": getattr(value, "__qualname__", _safe_repr(value))}

        # Objects whose class defines its own __repr__ (datetime, Decimal, UUID, Path, numpy…)
        # read better as repr than as an attribute dump. Dataclasses still get the field dump.
        is_dc = dataclasses.is_dataclass(value)
        if not is_dc and type(value).__repr__ is not object.__repr__:
            return {"t": "repr", "cls": _cls(value), "v": _safe_repr(value)}
        attrs = _object_attrs(value)
        if attrs is None:
            return {"t": "repr", "cls": _cls(value), "v": _safe_repr(value)}
        entries = []
        for i, (k, v) in enumerate(attrs.items()):
            if i >= MAX_ITEMS:
                break
            entries.append([_str(str(k)), to_node(v, depth + 1, path)])
        node = {"t": "dict", "cls": _cls(value), "entries": entries}
        if len(attrs) > MAX_ITEMS:
            node["more"] = len(attrs) - MAX_ITEMS
        return node
    except Exception as e:
        return {"t": "repr", "cls": _cls(value), "v": f"<unserializable: {type(e).__name__}: {e}>"}
    finally:
        path.discard(oid)


def _is_function(value: Any) -> bool:
    import types

    return isinstance(value, (types.FunctionType, types.BuiltinFunctionType, types.MethodType, types.LambdaType))
