export interface Frame {
  file: string;
  line: number;
  function: string | null;
}

// V8:      "    at fn (http://host/src/App.vue?t=1:12:5)"  /  "    at http://host/x.js:1:2"
// Firefox/Safari: "fn@http://host/x.js:1:2"
const V8 = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/;
const GECKO = /^(.*?)@(.+?):(\d+):(\d+)$/;

export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const raw of stack.split("\n")) {
    const m = V8.exec(raw) ?? GECKO.exec(raw.trim());
    if (!m) continue;
    let fn = m[1] || null;
    if (fn) fn = fn.replace(/^async /, "").replace(/^new /, "");
    frames.push({ file: m[2], line: Number(m[3]), function: fn });
  }
  return frames;
}

/** Strip query strings / hashes and the dev-server origin: "http://localhost:5173/src/App.vue?t=1" → "/src/App.vue". */
export function cleanFile(file: string): string {
  let f = file.replace(/[?#].*$/, "");
  try {
    const url = new URL(f);
    if (url.protocol === "file:") return decodeURIComponent(url.pathname);
    if (url.protocol === "http:" || url.protocol === "https:") return url.pathname;
  } catch {
    /* plain path */
  }
  return f;
}

const libFiles = new Set<string>();

/** Each library module registers its own URL so origin detection can skip library frames by filename. */
export function registerLibFile(url: string): void {
  libFiles.add(cleanFile(url));
}

export function isLibFrame(frame: Frame): boolean {
  return libFiles.has(cleanFile(frame.file)) || frame.file.startsWith("node:") || frame.file === "native";
}
