<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import EntryCard from "./components/EntryCard.vue";
import {
  COLORS, state, ingest, visibleEntries, activeScreen, newScreen, clearAll, availableLabels, toggleLabel, clearFilters,
  type Received,
} from "./store";

interface Status { port: number; listening: boolean; error: string | null }
const status = ref<Status | null>(null);
const hasFilters = computed(() => state.colors.size > 0 || state.labels.size > 0 || state.search.trim() !== "");
const list = ref<HTMLElement | null>(null);
const stickToBottom = ref(true);
const unlisten: UnlistenFn[] = [];

async function refreshStatus() {
  status.value = await invoke<Status>("get_status");
}

onMounted(async () => {
  // Listen first, then replay the backlog; ingest() dedupes by seq.
  unlisten.push(await listen<Received>("slogger://request", (e) => ingest(e.payload)));
  unlisten.push(await listen("slogger://status", refreshStatus));
  for (const r of await invoke<Received[]>("get_backlog")) ingest(r);
  await refreshStatus();
});
onUnmounted(() => unlisten.forEach((u) => u()));

function onScroll() {
  const el = list.value;
  if (el) stickToBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
}
watch(
  () => visibleEntries.value.length,
  async () => {
    if (!stickToBottom.value) return;
    await nextTick();
    list.value?.scrollTo({ top: list.value.scrollHeight });
  },
);

function toggleColor(c: string) {
  state.colors.has(c) ? state.colors.delete(c) : state.colors.add(c);
}
async function onClear() {
  await invoke("clear_backlog");
  clearAll();
}

const pySnippet = `python -m pip install -e clients/python
from slogger import slog
slog("hello", {"a": 1}).red().label("demo")`;
const jsSnippet = `import { slog } from "slogger-client"
slog("hello", { a: 1 }).red().label("demo")`;
</script>

<template>
  <div class="shell">
    <header class="toolbar">
      <div class="screens" role="tablist" aria-label="Screens">
        <button
          v-for="s in state.screens" :key="s.id" role="tab" class="screen-tab"
          :aria-selected="s.id === state.activeScreenId" @click="state.activeScreenId = s.id"
        >
          {{ s.name }} <span class="count">{{ s.entries.filter((e) => e.items.length).length }}</span>
        </button>
        <button class="icon-btn" title="New screen" aria-label="New screen" @click="newScreen()">＋</button>
      </div>
      <div class="controls">
        <div class="swatches" aria-label="Filter by color">
          <button
            v-for="c in COLORS" :key="c" class="swatch" :class="[`sw-${c}`, { on: state.colors.has(c) }]"
            :title="`Only ${c}`" :aria-pressed="state.colors.has(c)" @click="toggleColor(c)"
          />
          <button
            class="swatch sw-none" :class="{ on: state.colors.has('none') }"
            title="Only entries without a color" :aria-pressed="state.colors.has('none')" @click="toggleColor('none')"
          />
        </div>
        <input v-model="state.search" class="search" type="search" placeholder="Search…" aria-label="Search entries" />
        <button v-if="hasFilters" class="btn-link" title="Reset color, label and search filters" @click="clearFilters">Reset</button>
        <button class="btn" @click="onClear">Clear</button>
      </div>
      <div v-if="availableLabels.length" class="labels" aria-label="Filter by label">
        <span class="labels-title">Labels</span>
        <button
          v-for="l in availableLabels" :key="l" class="chip" :class="{ on: state.labels.has(l) }"
          :aria-pressed="state.labels.has(l)" @click="toggleLabel(l)"
        >{{ l }}</button>
      </div>
    </header>

    <div v-if="status && !status.listening && status.error" class="banner error">
      Could not listen on 127.0.0.1:{{ status.port }} — {{ status.error }}. Is another Slogger (or app) using this port?
      Start with <code>SLOGGER_PORT=…</code> to pick another.
    </div>

    <main ref="list" class="list" @scroll="onScroll">
      <EntryCard v-for="e in visibleEntries" :key="e.uuid" :entry="e" />

      <div v-if="!visibleEntries.length" class="empty">
        <template v-if="activeScreen.entries.some((e) => e.items.length)">
          <p>No entries match the current filter.</p>
        </template>
        <template v-else>
          <h1>Waiting for slogs…</h1>
          <p>Send something from Python or JavaScript:</p>
          <pre>{{ pySnippet }}</pre>
          <pre>{{ jsSnippet }}</pre>
        </template>
      </div>
    </main>

    <footer class="statusbar">
      <span class="dot" :class="status?.listening ? 'ok' : 'bad'" />
      <span v-if="status?.listening">Listening on 127.0.0.1:{{ status.port }}</span>
      <span v-else-if="status">Not listening</span>
      <span class="spacer" />
      <span>{{ visibleEntries.length }} shown</span>
    </footer>
  </div>
</template>

<style>
:root {
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
  --bg: #f4f4f6; --surface: #ffffff; --surface-2: #f6f6f8; --fg: #1d1d22; --muted: #6b6b76;
  --border: #e2e2e7; --hover: #ececf1; --accent: #5b5bd6;
  --green: #2f9e57; --orange: #e0821e; --red: #d93f3f; --purple: #8b5cf6; --blue: #3b82f6; --gray: #8a8a94;
  --on-stripe: #fff;
  --tok-str: #b4471f; --tok-num: #1f6fd1; --tok-kw: #9b2fc7; --tok-fn: #0e8a7c; --tok-cls: #7a5a00; --tok-key: #5a2fc7;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #141418; --surface: #1c1c22; --surface-2: #23232a; --fg: #e8e8ee; --muted: #9a9aa6;
    --border: #2e2e37; --hover: #2a2a33; --accent: #8f8fff;
    --green: #3fbf6f; --orange: #f0993a; --red: #f06060; --purple: #a98bff; --blue: #5ea2ff; --gray: #8a8a94;
    --on-stripe: #111;
    --tok-str: #f0a37a; --tok-num: #79b8ff; --tok-kw: #d39bff; --tok-fn: #5fd4c4; --tok-cls: #e5c07b; --tok-key: #b4a2ff;
  }
}
* { box-sizing: border-box; }
html, body, #app { height: 100%; margin: 0; }
body { background: var(--bg); color: var(--fg); font-family: var(--sans); font-size: 13px; }
</style>

<style scoped>
.shell { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
.toolbar, .banner, .statusbar { flex: none; }
.toolbar {
  display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between;
  padding: 8px 12px; background: var(--surface); border-bottom: 1px solid var(--border);
}
.screens { display: flex; gap: 4px; overflow-x: auto; min-width: 0; }
.screen-tab, .icon-btn, .btn {
  border: 1px solid var(--border); background: var(--surface-2); color: var(--fg);
  border-radius: 6px; padding: 4px 10px; font: inherit; cursor: pointer; white-space: nowrap;
}
.screen-tab[aria-selected="true"] { background: var(--accent); border-color: var(--accent); color: #fff; }
.screen-tab .count { opacity: 0.7; font-size: 11px; margin-left: 2px; }
.icon-btn { padding: 4px 8px; }
.btn:hover, .icon-btn:hover, .screen-tab:not([aria-selected="true"]):hover { background: var(--hover); }
button:focus-visible, .search:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.controls { display: flex; gap: 10px; align-items: center; }
.swatches { display: flex; gap: 5px; }
.swatch {
  width: 16px; height: 16px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; padding: 0; opacity: 0.45;
}
.swatch.on { opacity: 1; border-color: var(--fg); }
.swatch:hover { opacity: 1; }
.sw-green { background: var(--green); } .sw-orange { background: var(--orange); } .sw-red { background: var(--red); }
.sw-purple { background: var(--purple); } .sw-blue { background: var(--blue); } .sw-gray { background: var(--gray); }
.sw-none { background: transparent; border: 2px dashed var(--muted); }
.sw-none.on { border-style: solid; border-color: var(--fg); }
.labels { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; order: 3; }
.labels-title { font-size: 11px; color: var(--muted); margin-right: 4px; }
.chip {
  border: 1px solid var(--border); background: var(--surface-2); color: var(--fg); font: inherit; font-size: 11.5px;
  border-radius: 10px; padding: 1px 9px; cursor: pointer; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.chip:hover { background: var(--hover); }
.chip.on { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn-link { all: unset; cursor: pointer; font-size: 11.5px; color: var(--accent); }
.btn-link:hover { text-decoration: underline; }
.btn-link:focus-visible, .chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.search {
  width: 200px; border: 1px solid var(--border); background: var(--surface-2); color: var(--fg);
  border-radius: 6px; padding: 5px 9px; font: inherit;
}
.banner { padding: 8px 12px; font-size: 12.5px; }
.banner.error { background: color-mix(in srgb, var(--red) 18%, var(--surface)); border-bottom: 1px solid var(--red); }
.list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.empty { margin: auto; text-align: center; color: var(--muted); max-width: 520px; }
.empty h1 { font-size: 18px; color: var(--fg); font-weight: 600; }
.empty pre {
  text-align: left; background: var(--surface); border: 1px solid var(--border); border-radius: 6px;
  padding: 10px 12px; font-family: var(--mono); font-size: 12px; color: var(--fg); overflow-x: auto;
}
.statusbar {
  display: flex; align-items: center; gap: 6px; padding: 4px 12px; font-size: 11.5px; color: var(--muted);
  background: var(--surface); border-top: 1px solid var(--border);
}
.statusbar .spacer { flex: 1; }
.dot { width: 8px; height: 8px; border-radius: 50%; }
.dot.ok { background: var(--green); } .dot.bad { background: var(--red); }
</style>
