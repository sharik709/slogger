import { computed, reactive, ref, shallowReactive } from "vue";

export type Node =
  | { t: "str"; v: string; more?: number }
  | { t: "num"; v: string; kind: string }
  | { t: "bool"; v: boolean }
  | { t: "null" }
  | { t: "undefined" }
  | { t: "list"; cls: string; items: Node[]; more?: number }
  | { t: "dict"; cls: string; entries: [Node, Node][]; more?: number }
  | { t: "fn"; v: string }
  | { t: "circular"; cls: string }
  | { t: "maxdepth"; cls: string }
  | { t: "repr"; cls: string; v: string };

export interface Origin {
  file: string;
  line: number;
  function?: string | null;
  hostname?: string | null;
}

export interface Payload {
  type: string;
  content: any;
  origin?: Origin | null;
}

export interface Received {
  seq: number;
  received_at: number;
  request: { uuid: string; payloads: Payload[]; meta?: { client?: string; version?: string; project?: string } };
}

export const COLORS = ["green", "orange", "red", "purple", "blue", "gray"] as const;
const CONTENT_TYPES = new Set(["log", "text", "table", "exception"]);

export interface Entry {
  uuid: string;
  receivedAt: number;
  client: string | null;
  project: string | null;
  origin: Origin | null;
  color: string | null;
  label: string | null;
  items: Payload[];
  searchText: string;
}

export interface Screen {
  id: number;
  name: string;
  entries: Entry[];
}

let screenId = 0;
const newScreenObj = (name: string): Screen => reactive({ id: ++screenId, name, entries: [] });

export const state = reactive({
  screens: [newScreenObj("Screen 1")] as Screen[],
  activeScreenId: 1,
  search: "",
  colors: new Set<string>(),
  labels: new Set<string>(),
});

const byUuid = shallowReactive(new Map<string, Entry>());
const seen = new Set<number>();
export const lastSeq = ref(0);

function currentScreen(): Screen {
  return state.screens[state.screens.length - 1];
}

function getEntry(uuid: string, r: Received): Entry {
  let e = byUuid.get(uuid);
  if (!e) {
    e = reactive({
      uuid,
      receivedAt: r.received_at,
      client: r.request.meta?.client ?? null,
      project: r.request.meta?.project ?? null,
      origin: null,
      color: null,
      label: null,
      items: [],
      searchText: "",
    }) as Entry;
    byUuid.set(uuid, e);
    currentScreen().entries.push(e);
  }
  return e;
}

function nodeText(n: Node | undefined): string {
  if (!n) return "";
  switch (n.t) {
    case "str":
    case "num":
    case "fn":
    case "repr":
      return String(n.v);
    case "bool":
      return String(n.v);
    case "list":
      return n.cls + " " + n.items.map(nodeText).join(" ");
    case "dict":
      return n.cls + " " + n.entries.map(([k, v]) => nodeText(k) + " " + nodeText(v)).join(" ");
    default:
      return n.t;
  }
}

function payloadText(p: Payload): string {
  const c = p.content ?? {};
  switch (p.type) {
    case "log":
      return (c.values ?? []).map(nodeText).join(" ");
    case "text":
      return c.text ?? "";
    case "table":
      return nodeText(c.value);
    case "exception":
      return `${c.class} ${c.message} ` + (c.frames ?? []).map((f: any) => `${f.file} ${f.function}`).join(" ");
  }
  return "";
}

function resetAll() {
  byUuid.clear();
  state.screens = [newScreenObj("Screen 1")];
  state.activeScreenId = state.screens[0].id;
}

export function newScreen(name?: string) {
  const following = state.activeScreenId === currentScreen().id;
  const s = newScreenObj(name || `Screen ${state.screens.length + 1}`);
  state.screens.push(s);
  if (following) state.activeScreenId = s.id;
}

export function clearAll() {
  resetAll();
}

export function ingest(r: Received) {
  if (seen.has(r.seq)) return;
  seen.add(r.seq);
  lastSeq.value = Math.max(lastSeq.value, r.seq);
  const { uuid, payloads } = r.request;
  if (!uuid || !Array.isArray(payloads)) return;

  for (const p of payloads) {
    switch (p.type) {
      case "clear_all":
        resetAll();
        continue;
      case "new_screen":
        newScreen(p.content?.name);
        continue;
    }
    const e = getEntry(uuid, r);
    if (!e.origin && p.origin) e.origin = p.origin;
    if (p.type === "color") e.color = p.content?.color ?? null;
    else if (p.type === "label") e.label = p.content?.label ?? null;
    else if (CONTENT_TYPES.has(p.type)) {
      e.items.push(p);
      e.searchText += " " + payloadText(p).toLowerCase();
    } else {
      e.items.push({ type: "text", content: { text: `Unknown payload type "${p.type}"` }, origin: p.origin });
    }
  }
}

export const activeScreen = computed(
  () => state.screens.find((s) => s.id === state.activeScreenId) ?? currentScreen(),
);

export const visibleEntries = computed(() => {
  const q = state.search.trim().toLowerCase();
  return activeScreen.value.entries.filter((e) => {
    if (!e.items.length) return false;
    if (state.colors.size && !state.colors.has(e.color ?? "none")) return false;
    if (state.labels.size && !state.labels.has(e.label ?? "")) return false;
    if (!q) return true;
    return (
      e.searchText.includes(q) ||
      (e.label ?? "").toLowerCase().includes(q) ||
      (e.origin?.file ?? "").toLowerCase().includes(q)
    );
  });
});

/** Distinct labels on the active screen, plus any selected label (so it stays deselectable). */
export const availableLabels = computed(() => {
  const set = new Set<string>(state.labels);
  for (const e of activeScreen.value.entries) if (e.items.length && e.label) set.add(e.label);
  return [...set].sort((a, b) => a.localeCompare(b));
});

export function toggleLabel(l: string) {
  state.labels.has(l) ? state.labels.delete(l) : state.labels.add(l);
}

export function clearFilters() {
  state.colors.clear();
  state.labels.clear();
  state.search = "";
}
