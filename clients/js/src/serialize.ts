/** Turn arbitrary JS values into the protocol's typed value tree (Node). */

export type Node =
  | { t: "str"; v: string; more?: number }
  | { t: "num"; v: string; kind: "int" | "float" | "bigint" }
  | { t: "bool"; v: boolean }
  | { t: "null" }
  | { t: "undefined" }
  | { t: "list"; cls: string; items: Node[]; more?: number }
  | { t: "dict"; cls: string; entries: [Node, Node][]; more?: number }
  | { t: "fn"; v: string }
  | { t: "circular"; cls: string }
  | { t: "maxdepth"; cls: string }
  | { t: "repr"; cls: string; v: string };

export const MAX_DEPTH = 6;
export const MAX_ITEMS = 100;
export const MAX_STR = 10_000;

function str(s: string): Node {
  return s.length > MAX_STR ? { t: "str", v: s.slice(0, MAX_STR), more: s.length - MAX_STR } : { t: "str", v: s };
}

function className(v: object): string {
  try {
    const proto = Object.getPrototypeOf(v);
    if (proto === null) return "Object";
    return proto.constructor?.name || "Object";
  } catch {
    return "Object";
  }
}

function describeDomNode(v: any): string {
  if (v.nodeType === 1) {
    const tag = String(v.tagName).toLowerCase();
    const id = v.id ? `#${v.id}` : "";
    const cls = typeof v.className === "string" && v.className ? "." + v.className.trim().split(/\s+/).join(".") : "";
    return `<${tag}${id}${cls}>`;
  }
  return v.nodeName ?? "Node";
}

function isDomNode(v: any): boolean {
  return typeof (globalThis as any).Node === "function" && v instanceof (globalThis as any).Node;
}

export function toNode(value: unknown, depth = 0, path: WeakSet<object> = new WeakSet()): Node {
  switch (typeof value) {
    case "string":
      return str(value);
    case "number":
      return { t: "num", v: String(value), kind: Number.isInteger(value) ? "int" : "float" };
    case "bigint":
      return { t: "num", v: value.toString(), kind: "bigint" };
    case "boolean":
      return { t: "bool", v: value };
    case "undefined":
      return { t: "undefined" };
    case "symbol":
      return { t: "repr", cls: "Symbol", v: value.toString() };
    case "function":
      return { t: "fn", v: value.name || "anonymous" };
  }
  if (value === null) return { t: "null" };

  let obj = value as any;
  try {
    // Vue reactive proxies: serialize the raw object; refs: show their value.
    if (obj.__v_raw) obj = obj.__v_raw;
    if (obj.__v_isRef === true) {
      return { t: "dict", cls: "Ref", entries: [[str("value"), toNode(obj.value, depth + 1, path)]] };
    }
    if (obj.$ && typeof obj.$.uid === "number") {
      return { t: "repr", cls: "ComponentInstance", v: `<${obj.$.type?.name ?? obj.$.type?.__name ?? "Component"}>` };
    }
  } catch {
    /* exotic proxy */
  }

  const cls = className(obj);
  if (path.has(obj)) return { t: "circular", cls };

  try {
    if (obj instanceof Date) return { t: "repr", cls: "Date", v: isNaN(obj.getTime()) ? "Invalid Date" : obj.toISOString() };
    if (obj instanceof RegExp) return { t: "repr", cls: "RegExp", v: String(obj) };
    if (obj instanceof Error) return { t: "repr", cls, v: `${obj.name}: ${obj.message}` };
    if (obj instanceof Promise) return { t: "repr", cls: "Promise", v: "Promise {…}" };
    if (obj instanceof WeakMap || obj instanceof WeakSet) return { t: "repr", cls, v: `${cls} {…}` };
    if (isDomNode(obj)) return { t: "repr", cls, v: describeDomNode(obj) };
    if (ArrayBuffer.isView(obj) && !(obj instanceof DataView)) {
      const arr = Array.from(obj as any as ArrayLike<number>).slice(0, MAX_ITEMS);
      return { t: "repr", cls, v: `${cls}(${(obj as any).length}) [${arr.join(", ")}${(obj as any).length > MAX_ITEMS ? ", …" : ""}]` };
    }

    if (depth >= MAX_DEPTH) return { t: "maxdepth", cls };
    path.add(obj);
    try {
      if (Array.isArray(obj) || obj instanceof Set) {
        const all = Array.isArray(obj) ? obj : Array.from(obj);
        const node: Node = { t: "list", cls, items: all.slice(0, MAX_ITEMS).map((v) => toNode(v, depth + 1, path)) };
        if (all.length > MAX_ITEMS) node.more = all.length - MAX_ITEMS;
        return node;
      }
      if (obj instanceof Map) {
        const entries: [Node, Node][] = [];
        for (const [k, v] of obj) {
          if (entries.length >= MAX_ITEMS) break;
          entries.push([toNode(k, depth + 1, path), toNode(v, depth + 1, path)]);
        }
        const node: Node = { t: "dict", cls: "Map", entries };
        if (obj.size > MAX_ITEMS) node.more = obj.size - MAX_ITEMS;
        return node;
      }
      const keys = Object.keys(obj);
      // Built-ins like URL / Headers keep state in internal slots: show their string form.
      if (keys.length === 0 && cls !== "Object") {
        const s = String(obj);
        if (s !== "[object Object]" && !s.startsWith("[object ")) return { t: "repr", cls, v: s };
      }
      const entries: [Node, Node][] = keys.slice(0, MAX_ITEMS).map((k) => {
        let v: Node;
        try {
          v = toNode(obj[k], depth + 1, path);
        } catch (e) {
          v = { t: "repr", cls: "Error", v: `<getter threw: ${String(e)}>` };
        }
        return [str(k), v];
      });
      const node: Node = { t: "dict", cls, entries };
      if (keys.length > MAX_ITEMS) node.more = keys.length - MAX_ITEMS;
      return node;
    } finally {
      path.delete(obj);
    }
  } catch (e) {
    return { t: "repr", cls, v: `<unserializable: ${String(e)}>` };
  }
}
