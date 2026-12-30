/* The tracker's "By country" order. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWithTracker, plain } = require("./helpers.js");

const P = (name, country, d, c) => ({ name, country, act: { d, c: c || "" }, createdAt: "" });
const order = (list) => plain(loadWithTracker().trkGroupByCountry(list, (p) => p.act).map((p) => p.name));

test("countries by their latest update, newest first inside each", () => {
  assert.deepEqual(order([
    P("A", "Singapore", "2026-12-01"), P("B", "Vietnam", "2026-12-20"),
    P("C", "Singapore", "2026-12-28"), P("D", "Vietnam", "2026-11-01"), P("E", "Thailand", "2026-12-10"),
  ]), ["C", "A", "B", "D", "E"]);
});

test("no country goes last; spelling case and spaces don't split a country; same day uses the time logged", () => {
  assert.deepEqual(order([
    P("none", "", "2026-12-30"), P("old", "vietnam ", "2026-12-02", "1"), P("new", "Vietnam", "2026-12-02", "2"), P("none2", "", "2026-12-01"),
  ]), ["new", "old", "none", "none2"]);
});

test("the given list is left as it was", () => {
  const list = [P("A", "X", "2026-01-01"), P("B", "Y", "2026-02-01")];
  order(list);
  assert.deepEqual(list.map((p) => p.name), ["A", "B"]);
});
