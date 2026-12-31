// Run: pnpm js:build && ENABLE_SLOG=true node examples/node_demo.mjs
import { slog, flush } from "../clients/js/dist/index.js";

slog("Hello from Node", { map: new Map([["k", 1]]), set: new Set([1, 2]), big: 10n ** 20n, when: new Date(0) }).purple().label("node");
const cyclic = { name: "loop" };
cyclic.self = cyclic;
slog(cyclic).orange();
function failing() { throw new TypeError("cannot read x of undefined"); }
try { failing(); } catch (e) { slog().exception(e).red(); }
await flush();
