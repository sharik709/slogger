import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { slog, configure, flush, toNode, exceptionContent, isTruthy, catchExceptions, config } from "../dist/index.js";
import { execFileSync } from "node:child_process";
import { SloggerPlugin } from "../dist/vue.js";

let server;
let received = [];

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push(JSON.parse(body));
      res.end('{"ok":true}');
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  configure({ host: "127.0.0.1", port: server.address().port, enabled: true });
});
after(() => server.close());

test("serializer matches the protocol log fixture shape", () => {
  assert.deepEqual(toNode({ id: 42, tags: ["a", true, null] }), {
    t: "dict",
    cls: "Object",
    entries: [
      [{ t: "str", v: "id" }, { t: "num", v: "42", kind: "int" }],
      [{ t: "str", v: "tags" }, { t: "list", cls: "Array", items: [{ t: "str", v: "a" }, { t: "bool", v: true }, { t: "null" }] }],
    ],
  });
});

test("serializer edge cases", () => {
  const a = [];
  a.push(a);
  assert.deepEqual(toNode(a).items[0], { t: "circular", cls: "Array" });
  const shared = [1];
  assert.deepEqual(toNode([shared, shared]).items.map((n) => n.t), ["list", "list"]);
  assert.deepEqual(toNode(10n ** 30n), { t: "num", v: (10n ** 30n).toString(), kind: "bigint" });
  assert.equal(toNode(new Map([[{ k: 1 }, "v"]])).entries[0][0].t, "dict");
  assert.equal(toNode(new Set([1])).cls, "Set");
  assert.equal(toNode(new Date(0)).v, "1970-01-01T00:00:00.000Z");
  assert.equal(toNode(Symbol("s")).t, "repr");
  assert.deepEqual(toNode(function named() {}), { t: "fn", v: "named" });
  assert.equal(toNode(undefined).t, "undefined");
  class User { constructor() { this.name = "x"; } }
  assert.equal(toNode(new User()).cls, "User");
  const throwing = { get boom() { throw new Error("no"); } };
  assert.equal(toNode(throwing).entries[0][1].t, "repr");
  assert.deepEqual(toNode(new URL("http://x.test/a")), { t: "repr", cls: "URL", v: "http://x.test/a" });
  // Vue refs / reactive proxies
  assert.equal(toNode({ __v_isRef: true, value: 3 }).cls, "Ref");
});

test("chained calls in one tick are batched into one request with origin", async () => {
  received = [];
  const s = slog("hello", { a: 1 }).red().label("db");
  await flush();
  assert.equal(received.length, 1);
  const req = received[0];
  assert.equal(req.uuid, s.uuid);
  assert.deepEqual(req.payloads.map((p) => p.type), ["log", "color", "label"]);
  assert.equal(req.meta.client, "js");
  assert.match(req.payloads[0].origin.file, /client\.test\.mjs$/);
});

test("later modifier reuses the uuid", async () => {
  received = [];
  const s = slog("x");
  await flush();
  s.green();
  await flush();
  assert.equal(received.length, 2);
  assert.equal(received[1].uuid, s.uuid);
  assert.equal(received[1].payloads[0].type, "color");
});

test("exception content: innermost frame last", () => {
  function inner() { throw new TypeError("bad"); }
  let err;
  try { inner(); } catch (e) { err = e; }
  const c = exceptionContent(err);
  assert.equal(c.class, "TypeError");
  assert.equal(c.message, "bad");
  assert.equal(c.frames.at(-1).function, "inner");
});

test("vue plugin chains existing errorHandler and reports", async () => {
  received = [];
  const calls = [];
  const app = {
    config: { globalProperties: {}, errorHandler: (...args) => calls.push(args) },
    provide() {},
  };
  SloggerPlugin.install(app, { host: "127.0.0.1", port: server.address().port });
  assert.equal(typeof app.config.globalProperties.$slog, "function");
  app.config.errorHandler(new Error("boom"), { $: { type: { name: "MyComp" } } }, "render function");
  await flush();
  assert.equal(calls.length, 1);
  const types = received[0].payloads.map((p) => p.type);
  assert.deepEqual(types, ["exception", "label", "color"]);
  assert.equal(received[0].payloads[1].content.label, "<MyComp> render function");
});

test("viewer down never throws and backs off", async () => {
  configure({ host: "127.0.0.1", port: 1 });
  const t0 = Date.now();
  for (let i = 0; i < 50; i++) slog(i);
  await flush();
  assert.ok(Date.now() - t0 < 2000);
  configure({ port: server.address().port });
});

test("ENABLE_SLOG truthiness", () => {
  for (const v of ["true", "TRUE", " 1 ", "yes", "on", true, 1]) assert.equal(isTruthy(v), true, String(v));
  for (const v of [undefined, null, "", "false", "0", "no", "nope", false, 0]) assert.equal(isTruthy(v), false, String(v));
});

test("disabled by default; ENABLE_SLOG=true enables (fresh process)", () => {
  const url = new URL("../dist/index.js", import.meta.url).href;
  const run = (env) =>
    execFileSync(process.execPath, ["--input-type=module", "-e", `import { config } from ${JSON.stringify(url)}; console.log(config.enabled, config.port)`], {
      env: { PATH: process.env.PATH, ...env },
    }).toString().trim();
  assert.equal(run({}), "false 23600");
  assert.equal(run({ ENABLE_SLOG: "false" }), "false 23600");
  assert.equal(run({ ENABLE_SLOG: "true", SLOGGER_PORT: "junk" }), "true 23600");
});

test("disabled: nothing is sent, nothing is serialized, no hooks installed", async () => {
  configure({ enabled: false });
  received = [];
  let touched = false;
  const trap = { get x() { touched = true; return 1; } };
  slog("secret", trap).red().label("x");
  slog().table(trap).text("t").exception(new Error("e")).newScreen("n").clearAll();
  const listenersBefore = process.listenerCount("uncaughtException");
  catchExceptions();
  assert.equal(process.listenerCount("uncaughtException"), listenersBefore);

  const app = { config: { globalProperties: {}, errorHandler: undefined }, provide() {} };
  SloggerPlugin.install(app, { enabled: false });
  assert.equal(app.config.errorHandler, undefined);

  await flush();
  assert.equal(touched, false);
  assert.deepEqual(received, []);
  configure({ enabled: true });
});

test("serializer error never throws", async () => {
  received = [];
  const evil = { get x() { throw new Error("boom"); } };
  assert.doesNotThrow(() => slog(evil).red());
  await flush();
  assert.equal(config.enabled, true);
});
