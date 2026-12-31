<script setup lang="ts">
import { computed, ref } from "vue";
import { state, toggleLabel, type Entry, type Node } from "../store";
import ValueTree from "./ValueTree.vue";

const props = defineProps<{ entry: Entry }>();

const time = computed(() => {
  const d = new Date(props.entry.receivedAt);
  return d.toLocaleTimeString(undefined, { hour12: false }) + "." + String(d.getMilliseconds()).padStart(3, "0");
});

const originText = computed(() => {
  const o = props.entry.origin;
  if (!o) return "";
  const file = o.file.split(/[\\/]/).slice(-2).join("/");
  return `${file}:${o.line}`;
});

const copied = ref(false);
async function copyOrigin() {
  const o = props.entry.origin;
  if (!o) return;
  try {
    await navigator.clipboard.writeText(`${o.file}:${o.line}`);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1000);
  } catch {
    /* clipboard unavailable */
  }
}

const isVendor = (file: string) => /node_modules|^node:|site-packages|\/lib\/python3/.test(file ?? "");

function tableRows(n: Node): [string | Node, Node][] {
  if (n.t === "dict") return n.entries.map(([k, v]) => [k.t === "str" ? k.v : k, v]);
  if (n.t === "list") return n.items.map((v, i) => [String(i), v]);
  return [["value", n]];
}
</script>

<template>
  <article class="entry" :class="entry.color ? `c-${entry.color}` : ''">
    <header class="meta">
      <span class="time">{{ time }}</span>
      <button
        v-if="entry.label" class="label" :class="{ on: state.labels.has(entry.label) }"
        :title="state.labels.has(entry.label) ? `Stop filtering by “${entry.label}”` : `Only “${entry.label}”`"
        :aria-pressed="state.labels.has(entry.label)" @click="toggleLabel(entry.label)"
      >{{ entry.label }}</button>
      <span v-if="entry.client" class="client">{{ entry.project ? `${entry.project} · ` : "" }}{{ entry.client }}</span>
      <span class="spacer" />
      <button
        v-if="entry.origin"
        class="origin"
        :title="`${entry.origin.file}:${entry.origin.line}${entry.origin.function ? ' in ' + entry.origin.function : ''} — click to copy`"
        @click="copyOrigin"
      >
        {{ copied ? "copied ✓" : originText }}
      </button>
    </header>

    <div v-for="(p, i) in entry.items" :key="i" class="payload">
      <div v-if="p.type === 'log'" class="log">
        <div v-for="(v, j) in p.content.values" :key="j" class="value"><ValueTree :node="v" /></div>
      </div>

      <pre v-else-if="p.type === 'text'" class="text">{{ p.content.text }}</pre>

      <table v-else-if="p.type === 'table'" class="table">
        <tbody>
          <tr v-for="([k, v], j) in tableRows(p.content.value)" :key="j">
            <th><template v-if="typeof k === 'string'">{{ k }}</template><ValueTree v-else :node="k" /></th>
            <td><ValueTree :node="v" /></td>
          </tr>
        </tbody>
      </table>

      <div v-else-if="p.type === 'exception'" class="exc">
        <div class="exc-head"><span class="exc-class">{{ p.content.class }}</span> {{ p.content.message }}</div>
        <ol class="frames" reversed>
          <li v-for="(f, j) in [...(p.content.frames ?? [])].reverse()" :key="j" :class="{ first: j === 0, vendor: isVendor(f.file) }">
            <span class="fn">{{ f.function ?? "(anonymous)" }}</span>
            <span class="loc">{{ f.file }}:{{ f.line }}</span>
            <code v-if="f.code" class="code">{{ f.code }}</code>
          </li>
        </ol>
      </div>
    </div>
  </article>
</template>

<style scoped>
.entry {
  --stripe: var(--border);
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--stripe);
  border-radius: 6px;
  padding: 8px 12px 10px;
}
.c-green { --stripe: var(--green); }
.c-orange { --stripe: var(--orange); }
.c-red { --stripe: var(--red); }
.c-purple { --stripe: var(--purple); }
.c-blue { --stripe: var(--blue); }
.c-gray { --stripe: var(--gray); }

.meta { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--muted); margin-bottom: 6px; min-width: 0; }
.time { font-variant-numeric: tabular-nums; }
.label {
  border: 0; font: inherit; cursor: pointer;
  background: var(--stripe); color: var(--on-stripe); padding: 1px 7px; border-radius: 10px; font-weight: 600;
}
.label:hover { filter: brightness(1.1); }
.label.on { outline: 2px solid var(--fg); outline-offset: 1px; }
.label:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.entry:not([class*="c-"]) .label { background: var(--hover); color: var(--fg); }
.client { opacity: 0.8; }
.spacer { flex: 1; }
.origin {
  all: unset; cursor: pointer; font-family: var(--mono); font-size: 11px; color: var(--muted);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 50%;
}
.origin:hover { color: var(--accent); text-decoration: underline; }
.origin:focus-visible { outline: 2px solid var(--accent); }

.payload + .payload { margin-top: 8px; }
.value + .value { margin-top: 4px; }
.text { margin: 0; font-family: var(--mono); font-size: 12.5px; white-space: pre-wrap; word-break: break-word; }

.table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
.table th, .table td { border: 1px solid var(--border); padding: 3px 8px; vertical-align: top; text-align: left; }
.table th { width: 1%; white-space: nowrap; font-family: var(--mono); font-weight: 500; color: var(--tok-key); background: var(--surface-2); }

.exc-head { font-family: var(--mono); font-size: 13px; margin-bottom: 6px; word-break: break-word; }
.exc-class { color: var(--red); font-weight: 700; }
.frames { margin: 0; padding-left: 28px; font-size: 12px; }
.frames li { padding: 2px 0; color: var(--muted); }
.frames li.first { color: var(--fg); }
.frames li.vendor { opacity: 0.55; }
.frames .fn { font-family: var(--mono); color: var(--tok-fn); margin-right: 8px; }
.frames .loc { font-family: var(--mono); word-break: break-all; }
.frames .code { display: block; font-family: var(--mono); color: var(--fg); background: var(--surface-2); padding: 1px 6px; border-radius: 3px; margin-top: 2px; white-space: pre-wrap; }
</style>
