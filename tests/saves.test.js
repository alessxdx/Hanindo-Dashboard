/* Database saves: lists load past Supabase's 1,000-row page, a failed edit
   is reported instead of shown as saved, and a PO edit never loses lines.
   fetch is faked; no network. */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(files, fetchImpl) {
  const sandbox = {
    console, Response, alert() {}, document: { getElementById: () => null, addEventListener() {}, querySelectorAll: () => [] },
    window: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {}, location: { hostname: "localhost", hash: "" }, setTimeout, clearTimeout,
    sbToken: () => "token", fetch: fetchImpl,
  };
  vm.createContext(sandbox);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8"), sandbox, { filename: f });
  return sandbox;
}
const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

test("sbGet loads every page, in a fixed order", async () => {
  const urls = [];
  const all = Array.from({ length: 2345 }, (_, i) => ({ id: i }));
  const sb = load(["supabase.js"], async (url) => {
    urls.push(url);
    const off = +url.match(/offset=(\d+)/)[1], lim = +url.match(/limit=(\d+)/)[1];
    return json(all.slice(off, off + lim));
  });
  const rows = await sb.sbGet("tracker_entries");
  assert.strictEqual(rows.length, 2345);
  assert.strictEqual(urls.length, 3);
  assert.ok(urls.every((u) => u.includes("order=created_at.asc,id.asc")));
});

test("customer_defaults has no id column, so its pages are ordered by customer", async () => {
  let asked = "";
  const sb = load(["supabase.js"], async (url) => { asked = url; return json([]); });
  await sb.sbGet("customer_defaults");
  assert.ok(asked.includes("order=created_at.asc,customer.asc"));
});

test("sbGet gives null when a page fails, not half a list", async () => {
  let n = 0;
  const sb = load(["supabase.js"], async () => (n++ ? json({}, 500) : json(Array.from({ length: 1000 }, (_, i) => ({ id: i })))));
  assert.strictEqual(await sb.sbGet("tracker_entries"), null);
});

test("sbPatch throws when the save didn't happen", async () => {
  for (const [fake, why] of [
    [async () => { throw new TypeError("Failed to fetch"); }, /no connection/],
    [async () => json({}, 401), /signed out/],
    [async () => json({ message: "bad" }, 400), /HTTP 400/],
    [async () => json([]), /isn't in the database/],
  ]) {
    const sb = load(["supabase.js"], fake);
    await assert.rejects(sb.sbPatch("others", "1", { a: 1 }), why);
  }
  const ok = load(["supabase.js"], async () => json([{ id: "1" }]));
  assert.deepStrictEqual(await ok.sbPatch("others", "1", { a: 1 }), [{ id: "1" }]);
});

test("poInsertLines saves all lines in one request, poDeleteLines keeps the new ones", async () => {
  const calls = [];
  const sb = load(["supabase.js", "tracker.js", "po.js"], async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) });
    if (init.method === "POST") return json(JSON.parse(init.body).map((r, i) => ({ ...r, id: "n" + i })));
    return json([]);
  });
  const got = await sb.poInsertLines("po1", [{ description: "A", qty: 1 }, { description: "B", qty: 2 }]);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].body.length, 2);
  assert.deepStrictEqual(got.map((l) => [l._id, l.poId]), [["n0", "po1"], ["n1", "po1"]]);
  await sb.poDeleteLines("po1", ["n0", "n1"], false);
  assert.match(calls[1].url, /po_lines\?po_id=eq\.po1&id=not\.in\.\(n0,n1\)$/);
});

test("poInsertLines throws when the database refuses", async () => {
  const sb = load(["supabase.js", "tracker.js", "po.js"], async () => json({ message: "no" }, 400));
  await assert.rejects(sb.poInsertLines("po1", [{ description: "A" }]), /HTTP 400/);
});
