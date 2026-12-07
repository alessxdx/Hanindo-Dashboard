/* Test helpers: load the browser scripts into a Node vm sandbox (no build,
   no npm packages) and fake the pdf.js text layer so the readers can be
   tested without real PDF files. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const JS_DIR = path.join(__dirname, "..", "js");

/* Fresh sandbox with parse.js + poread.js loaded as plain scripts, the way
   index.html loads them. Globals they expect from other files are stubbed. */
function loadReaders(extra) {
  const elements = {};
  const sandbox = {
    console,
    TX: [],
    PROJECTS: [],
    TRK_PROJECTS: [],
    TRK_SEL: null,
    window: {},
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: () => ({}),
      head: { appendChild() {} },
    },
    trkToday: () => "2026-12-07",
    trkFmtDate: (d) => d,
    trkEsc: (s) => String(s),
    ...extra,
  };
  vm.createContext(sandbox);
  for (const f of ["parse.js", "poread.js"]) {
    const file = path.join(JS_DIR, f);
    vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }
  sandbox.__elements = elements;
  return sandbox;
}

/* Build what poReadCells() returns from a simple layout.
   rows: each row is a string (one cell at x=40), an array of
   [x, text] cells (optionally ending with { dy } to shift the row), or
   null for an empty line. Rows are 14pt apart, text 10pt high. */
function fakeCells(rows) {
  const H = 10, GAP = 14;
  const out = { rows: [], chars: 0 };
  let page = 1, extra = 0;
  rows.forEach((row, ri) => {
    if (row === null) return; /* null = an empty line (a gap) */
    /* "\f" = a new page: the next rows go on page 2, well below the last one */
    if (row === "\f") { page++; extra += 120; return; }
    let list = typeof row === "string" ? [[40, row]] : row;
    let y = 40 + ri * GAP + extra;
    /* a last element { dy } moves the row up or down, for lines closer than usual */
    const last = list[list.length - 1];
    if (last && !Array.isArray(last) && typeof last === "object") { y += last.dy; list = list.slice(0, -1); }
    const cells = list.map(([x, text]) => {
      out.chars += text.trim().length;
      const x1 = x + text.length * H * 0.5;
      return { x0: x, x1, text, h: H, y, row: out.rows.length, parts: [{ x0: x, x1, s: text }] };
    });
    out.rows.push({ y, h: H, page, cells, text: cells.map((c) => c.text).join("  ") });
  });
  return out;
}

/* Run poReadPdf() on a fake layout. */
async function readPo(sb, rows, fileName) {
  const R = fakeCells(rows);
  sb.poReadCells = async () => R;
  return sb.poReadPdf({ name: fileName || "document.pdf" });
}

/* Plain-object copy so deepStrictEqual works across vm realms. */
function plain(v) {
  return JSON.parse(JSON.stringify(v));
}

/* parse.js + poread.js plus render.js and tracker.js, for trkLines (how
   update details are shown). render.js stops part way at its DOM setup,
   but its functions are already defined by then. */
function loadWithTracker() {
  const sb = loadReaders({
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}), head: { appendChild() {} } },
    localStorage: { getItem: () => null },
  });
  for (const f of ["render.js", "tracker.js"]) {
    const file = path.join(JS_DIR, f);
    try { vm.runInContext(fs.readFileSync(file, "utf8"), sb, { filename: file }); } catch (e) { /* DOM-only start-up code */ }
  }
  if (typeof sb.trkLines !== "function") throw new Error("trkLines did not load");
  return sb;
}

module.exports = { loadReaders, loadWithTracker, fakeCells, readPo, plain };
