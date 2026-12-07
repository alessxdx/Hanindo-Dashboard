/* Tables pasted from emails are saved as "| a | b |" lines, with "^" where a
   cell is merged down from the row above and <br> for a line break inside a
   cell. trkLines shows them as one table with the merged cells spanning rows.
   Names and amounts are made up. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadWithTracker } = require("./helpers");

const PASTED = [
  "| **Serial Number** | **Parts** | **Cost** | **Total** |",
  "| SN# TEST0001 | Roller<br>Part # 1111 | $10.00 | **$60.00** |",
  "| ^ | Head | $30.00 |  |",
  "| ^ | Labour | $20.00 |  |",
  "| SN# TEST0002 | Cutter | $40.00 | **$40.00** |",
].join("\n");

test("trkLines: ^ cells merge into the cell above (rowspan)", () => {
  const html = loadWithTracker().trkLines(PASTED);
  assert.equal((html.match(/<table/g) || []).length, 1);
  assert.match(html, /<td class='mid' rowspan='3'>SN# TEST0001<\/td>/);
  assert.doesNotMatch(html, />\^</);
  assert.equal((html.match(/<tr>/g) || []).length, 5);
  assert.match(html, /<tr><td class='in'>Head<\/td>/);
  assert.match(html, /<tr><td>SN# TEST0002<\/td>/);
});

test("trkLines: <br> puts a cell's second line beside the first, text stays escaped, $ amounts align right", () => {
  const sb = loadWithTracker();
  const html = sb.trkLines(PASTED);
  assert.match(html, /<td>Roller <span class=.sub.>Part # 1111<\/span><\/td>/);
  assert.match(html, /<td class='num'>\$10\.00<\/td>/);
  assert.match(html, /<td class='num'><strong>\$60\.00<\/strong><\/td>/);
  const bad = sb.trkLines("| a | b |\n| <img src=x onerror=alert(1)> | 1<br><script> |");
  assert.doesNotMatch(bad, /<img|<script/);
});
