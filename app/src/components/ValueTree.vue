<script setup lang="ts">
import { computed, ref } from "vue";
import type { Node } from "../store";

const props = defineProps<{ node: Node; depth?: number }>();
const depth = computed(() => props.depth ?? 0);
const open = ref(depth.value < 2);

const isContainer = computed(() => props.node.t === "list" || props.node.t === "dict");
const size = computed(() => {
  const n = props.node;
  if (n.t === "list") return n.items.length + (n.more ?? 0);
  if (n.t === "dict") return n.entries.length + (n.more ?? 0);
  return 0;
});
const isPlainKey = (k: Node) => k.t === "str" && /^[\w$-]+$/.test(k.v);
</script>

<template>
  <span class="vt">
    <template v-if="node.t === 'str'">
      <span class="s">"{{ node.v }}"</span><span v-if="node.more" class="muted"> …+{{ node.more }} chars</span>
    </template>
    <span v-else-if="node.t === 'num'" class="n">{{ node.v }}<span v-if="node.kind === 'bigint'" class="muted">n</span></span>
    <span v-else-if="node.t === 'bool'" class="b">{{ node.v }}</span>
    <span v-else-if="node.t === 'null'" class="k">null</span>
    <span v-else-if="node.t === 'undefined'" class="k">undefined</span>
    <span v-else-if="node.t === 'fn'" class="f">ƒ {{ node.v }}()</span>
    <span v-else-if="node.t === 'circular'" class="muted">↻ circular {{ node.cls }}</span>
    <span v-else-if="node.t === 'maxdepth'" class="muted">{{ node.cls }} {…} (max depth)</span>
    <span v-else-if="node.t === 'repr'"><span class="cls">{{ node.cls }}</span> <span class="r">{{ node.v }}</span></span>

    <template v-else-if="isContainer">
      <button class="toggle" :aria-expanded="open" @click="open = !open">
        <span class="caret" :class="{ open }">▸</span>
        <span class="cls">{{ node.cls }}</span>
        <span class="muted">({{ size }})</span>
        <span v-if="!open" class="muted">{{ node.t === "list" ? "[…]" : "{…}" }}</span>
      </button>
      <div v-if="open" class="children">
        <template v-if="node.t === 'list'">
          <div v-for="(item, i) in node.items" :key="i" class="row">
            <span class="key idx">{{ i }}</span><span class="sep">:</span>
            <ValueTree :node="item" :depth="depth + 1" />
          </div>
        </template>
        <template v-else-if="node.t === 'dict'">
          <div v-for="([k, v], i) in node.entries" :key="i" class="row">
            <span v-if="isPlainKey(k)" class="key">{{ (k as any).v }}</span>
            <span v-else class="key"><ValueTree :node="k" :depth="depth + 1" /></span><span class="sep">:</span>
            <ValueTree :node="v" :depth="depth + 1" />
          </div>
        </template>
        <div v-if="(node as any).more" class="row muted">… {{ (node as any).more }} more</div>
      </div>
    </template>
  </span>
</template>

<style scoped>
.vt { font-family: var(--mono); font-size: 12.5px; line-height: 1.55; }
.s { color: var(--tok-str); white-space: pre-wrap; word-break: break-word; }
.n { color: var(--tok-num); }
.b, .k { color: var(--tok-kw); }
.f { color: var(--tok-fn); }
.r { color: var(--fg); white-space: pre-wrap; word-break: break-word; }
.cls { color: var(--tok-cls); }
.muted { color: var(--muted); }
.toggle {
  all: unset; cursor: pointer; display: inline-flex; gap: 4px; align-items: baseline; border-radius: 3px;
}
.toggle:hover { background: var(--hover); }
.toggle:focus-visible { outline: 2px solid var(--accent); }
.caret { display: inline-block; transition: transform 0.1s; color: var(--muted); width: 10px; }
.caret.open { transform: rotate(90deg); }
.children { padding-left: 16px; border-left: 1px solid var(--border); margin-left: 4px; }
.row { display: flex; gap: 6px; align-items: baseline; }
.key { color: var(--tok-key); flex-shrink: 0; }
.key.idx { color: var(--muted); }
.sep { color: var(--muted); margin-left: -5px; }
</style>
