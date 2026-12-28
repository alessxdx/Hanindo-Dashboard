"use strict";
/* Add Project: country, office and solution from the customer. Made-up names. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(tracker, sales, defaults) {
  const sb = {
    console, TRK_PROJECTS: tracker || [], TRK_CUST_DEFAULTS: defaults || [], TX: sales || [], PROJECTS: [],
    TRK_OFFICES: ["China", "Indonesia", "Singapore"],
    trkAlpha: (a, b) => a.localeCompare(b),
    trkComboValues: (f) => (tracker || []).map((p) => p[f]),
    document: { getElementById: () => null, addEventListener() {} },
    localStorage: { getItem: () => null }, window: {},
  };
  vm.createContext(sb);
  for (const f of ["config.js", "custbase.js", "autofill.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8"), sb, { filename: f });
  }
  sb.cbSetShortNames(defaults || []);
  sb.guess = (customer, info) => {
    const country = sb.trkAfCountry(customer, info || "").value;
    const d = sb.trkAfDefaults(customer, country);
    return [country, d.office, d.solution];
  };
  return sb;
}
const P = (customer, country, office, solution) => ({ customer, country, office, solution, status: "Enquiry" });

test("a clearly Singaporean customer gets Singapore, Singapore, Custom", () => {
  const sb = load();
  const all = ["Singapore", "Singapore", "Custom"];
  for (const n of ["Acme Pte Ltd", "Acme (S) Pte. Ltd.", "Acme Singapore", "ACME SG"]) assert.deepEqual(sb.guess(n), all, n);
  assert.deepEqual(sb.guess("Acme", "jo@acme.com.sg"), all);
  assert.deepEqual(sb.guess("Acme", "jo@acme.com, +65 6123 4567"), all);
  assert.deepEqual(sb.guess("Acme", "+6561234567"), all);
});

test("unclear customers stay blank", () => {
  const sb = load();
  for (const n of ["", "Acme", "Optima Ltd", "Jordan Trading", "Acme Indonesia Pte Ltd", "Singapore Malaysia Lines"])
    assert.deepEqual(sb.guess(n), ["", "", ""], n);
  assert.deepEqual(sb.guess("Acme", "jo@sg.acme.com, 65 people"), ["", "", ""]);
});

test("other countries: name, own office, and no solution guess", () => {
  const sb = load();
  assert.deepEqual(sb.guess("PT. Contoh Jaya"), ["Indonesia", "Indonesia", ""]);
  assert.deepEqual(sb.guess("Contoh Sdn Bhd"), ["Malaysia", "", ""]);
  assert.deepEqual(sb.guess("Acme South Korea"), ["South Korea", "", ""]);
});

test("past projects with the customer win over the defaults", () => {
  const sb = load([P("Acme Pte Ltd", "Singapore", "China", "Posiva")]);
  assert.deepEqual(sb.guess("acme pte. ltd."), ["Singapore", "China", "Posiva"]);
});

test("a customer in two countries waits for the country", () => {
  const sb = load([P("Globex", "Indonesia", "Indonesia", "Custom"), P("Globex", "Philippines", "Singapore", "Custom")]);
  assert.deepEqual(sb.guess("Globex"), ["", "", ""]);
  assert.equal(sb.trkAfDefaults("Globex", "Philippines").office, "Singapore");
});

test("a sales-only customer is Custom; a country follows its usual office", () => {
  const ph = [1, 2, 3].map((n) => P("Cust " + n, "Philippines", "Singapore", "Custom"));
  assert.deepEqual(load([], [{ customer: "Acme", country: "Thailand" }]).guess("Acme"), ["Thailand", "", "Custom"]);
  assert.deepEqual(load(ph).guess("Newco Philippines"), ["Philippines", "Singapore", "Custom"]);
  assert.deepEqual(load(ph.slice(1)).guess("Newco Philippines"), ["Philippines", "", ""]);
});

test("saved customer defaults win, and their blanks stay blank", () => {
  const past = [P("Globex", "Indonesia", "Indonesia", "Others"), P("Initech", "Indonesia", "Indonesia", "Posiva")];
  const sb = load(past, [], [
    { customer: "Globex", country: null, office: null, solution: "Custom" },
    { customer: "PT Initech", country: "Indonesia", office: "Indonesia", solution: null },
  ]);
  assert.deepEqual(sb.guess("globex", "+65 6123 4567"), ["", "", "Custom"]);
  assert.deepEqual(sb.guess("PT. Initech"), ["Indonesia", "Indonesia", ""]);
  /* another country picked by hand: that country's office */
  assert.equal(sb.trkAfDefaults("Initech", "Singapore").office, "Singapore");
});

test("full company names are suggested and stay one customer with the short name", () => {
  const row = (customer, short_name, country) => ({ customer, short_name, country, office: "Singapore", solution: "Custom" });
  const sb = load([P("Globex", "Malaysia", "Singapore", "Custom"), P("Hooli", "Singapore", "Singapore", "Custom")], [], [
    row("Globex Technology Sdn Bhd", "Globex", "Malaysia"), row("Globex New Zealand Limited", "Globex", "New Zealand"), row("Acme Pte Ltd", null, "Singapore"),
  ]);
  assert.deepEqual([...sb.trkCustomerNames()], ["Acme Pte Ltd", "Globex New Zealand Limited", "Globex Technology Sdn Bhd", "Hooli"]);
  assert.equal(sb.cbKey("GLOBEX TECHNOLOGY SDN. BHD."), "globex");
  assert.deepEqual(sb.guess("Globex New Zealand Limited"), ["New Zealand", "Singapore", "Custom"]);
  assert.deepEqual(sb.guess("Globex"), ["Malaysia", "Singapore", "Custom"]);
  assert.equal(sb.trkCustomerAlso("Globex New Zealand Limited"), "Globex");
});
