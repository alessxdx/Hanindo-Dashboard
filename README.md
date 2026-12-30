# Hanindo Dashboard

Internal sales and operations dashboard for CUSTOM printer distribution across the Hanindo group (Hanindo Citra, Citra Fire Fighting, Automotive, Posiva, Gralessando Singapore).

Live site: https://alessxdx.github.io/Hanindo-Dashboard/ (sign-in required)

## What it does

| Page | What it's for |
| --- | --- |
| Today | What needs attention today: follow-ups due, quiet projects, and the backup reminder |
| Project Tracker | Sales pipeline per project (Enquiry → Quoted → Won/Lost), with a timeline of meetings, quotations and calls. Can read quotation/PO PDFs to fill in entries. Add Project fills in country, office and solution from the customer (js/autofill.js). A project with two or more POs that have a value lists each one with what was received and its payment status. The By country button groups each company's projects by country, latest update first |
| Customer Base | Customers and the printers/projects sold to each |
| Purchase Orders | POs to CUSTOM and other suppliers per office (Indonesia, Shanghai, Singapore), plus the Fire Fighting and Automotive sections. POs are imported from PDF |
| Pricing Calculator | Selling prices from buying prices, using editable markup rules |
| Model Comparison | What each customer paid or was quoted for a model: one line per price, highest in USD first, with terms, status and margin. USD equivalents use the exchange rate of the price's own date (`js/fx.js`) |
| Prices | Buying prices and spare parts, CUSTOM or Automotive |
| Notes | Free notes with categories, follow-up dates and files, plus the Expenses tab. The POSIVA updates category opens with a Summary (js/ntsum.js) of the money lines and what has been done, rebuilt from its notes so it is always current. Posiva notes and expenses live only in the sidebar's Posiva section; a Posiva update with an amount has an Add to expenses button |

The site also installs as a phone app (it has a web manifest and icons).

## How it's built

- **Plain HTML, CSS and JavaScript.** No framework, no build step, no package manager. `index.html` loads `styles.css` and the files in `js/` in a fixed order (see the list near the bottom of `index.html`).
- **Supabase** holds the data, the sign-in accounts and the uploaded PDFs. The site talks to it over its REST API with `fetch` (no Supabase SDK). The project URL and the public anon key are in `js/supabase.js`.
- **Sign-in** is email and password through Supabase Auth (`js/auth.js`). Requests use the signed-in person's token, and the database only answers signed-in users (see section 7 of `supabase/setup.sql`).
- **Libraries loaded on demand from cdnjs**: pdf.js (reading PDFs), SheetJS and ExcelJS (Excel export). Flags come from flagcdn.com.
- **Hosting** is GitHub Pages, served straight from the `main` branch.

```
index.html               page markup, cache-busting version, script list
styles.css               all styling (light and dark)
js/                      one file per area: tracker.js, po.js, pricing.js, backup.js, ...
icons/                   app icons and logos
manifest.webmanifest     phone "install as app" settings
supabase/setup.sql       the whole database setup, run by hand in Supabase (below)
tests/                   tests for the PDF readers (npm test)
package.json             only holds the test command; nothing to install
```

## Supabase tables

All tables live in the `public` schema and have row level security on, with one policy (`signed_in_all`) that lets any signed-in user read and write.

| Table | Used by | Created by |
| --- | --- | --- |
| `tracker_projects`, `tracker_entries` | Project Tracker | `supabase/setup.sql` section 1 |
| `customer_defaults` | Add Project: full company names to suggest, the short name older records use, and the country, office and solution to fill in (blank = leave blank) | section 9 |
| `purchase_orders`, `po_lines` | Purchase Orders (also Fire Fighting expense sheets, via `section`) | section 2 |
| `pricing_profiles` | Pricing Calculator markup rules (the app seeds three defaults when empty) | section 3 |
| `expenses` | Notes → Expenses | section 4 |
| `others` | Notes | created by hand; section 5 only adds its later columns |
| `projects`, `line_items` | Customer Base projects and what was sold | created by hand, no SQL file |
| `transactions`, `buying_prices`, `spares`, `models` | Customer Base, Prices, Model Comparison | created by hand, no SQL file |

**Storage:** PDFs and other files go to the private `documents` bucket (tracker files under `tracker/`). Only signed-in users can read, upload, replace or delete them.

The tables marked "created by hand" have no definition in `supabase/setup.sql` (it has a TODO for this). To rebuild the database from scratch you'd need their schema from the Supabase dashboard (Table Editor, or Database → Tables) or from a JSON backup.

## Setting up the database

The whole schema is in one file, `supabase/setup.sql`. Open the Supabase dashboard, go to **SQL Editor**, paste the file, and click **Run**. Every part of it is safe to run again: on the live database it only adds what's missing, and on a new project it builds the tables it knows about.

Before running it on a **new** project:

1. Create an account and check that signing in works.
2. Turn **Allow new users to sign up** off (Authentication → Sign In / Providers). Otherwise anyone could make an account with the public key and get in.
3. Create the hand-made tables (`others`, `projects`, `line_items`, `transactions`, `buying_prices`, `spares`, `models`) from a schema export of the live project, since the file can't create them yet.

What the file does, in order: creates the tracker, purchase order, pricing and expenses tables (sections 1 to 4), adds the later columns to `others` (5), creates the private `documents` bucket (6), locks every table and the bucket to signed-in users (7), tells the REST API to pick up new columns (8), and creates `customer_defaults` (9). An emergency undo that reopens the tables is commented out at the bottom.

**Changing the schema:** add a new numbered section at the end, written so it can run again (`create table if not exists`, `add column if not exists`, `drop policy if exists`), then run the whole file. Section 7 locks any new table automatically. Add a new table to `BK_TABLES` in `js/backup.js` too, so backups include it.

## Running it locally

Serve the folder with any static server, for example:

```
python -m http.server 5174
```

then open http://localhost:5174. On `localhost` the cache-busting version is the current time, so every reload picks up your edits. It uses the live Supabase database, so changes you make while testing are real.

## Tests

The PDF readers (`js/parse.js` for quotations, `js/poread.js` for POs, invoices and quotations on tracker updates) and pasted tables have tests, and so do the database saves (`tests/saves.test.js`: paging past 1,000 rows, failed edits reported, PO lines swapped safely). They run with plain Node 18+ and no packages to install:

```
npm test
```

The tests load the scripts as-is and fake the pdf.js text layout, so no real PDFs are needed. They also run on GitHub for every push and pull request.

## Deploying

Pushing to `main` deploys: GitHub Pages rebuilds the site within a minute or two.

**Bump the cache version on every deploy that changes JS or CSS.** Near the top of `index.html`:

```js
var APP_VERSION = "2026-12-07.6";
```

Set it to today's date, adding `.2`, `.3` for a second or third deploy on the same day. Every CSS and JS URL carries this version, so without a bump returning visitors keep running the old files from their browser cache.

Commit messages follow the style `Area: plain-English change people will notice`, for example `Purchase orders: years are always-visible buttons instead of a drop-down`.

## Backups

The Supabase free plan has no backup you can restore yourself, so the dashboard makes its own:

- On the **Today** page, click **Download Excel backup** (one sheet per table, easy to read) or **JSON** (the exact data, for restoring).
- Today reminds you when the last backup **on that device** is more than 7 days old.
- Files in storage (PDFs, images) are not inside the backup; it keeps their addresses only.

There is no restore button. To restore a table, save its sheet from the Excel backup as CSV and import it in Supabase (Table Editor → Insert → Import data from CSV), or turn the rows in the JSON file into an `insert` in the SQL Editor. The JSON is the safer source, since Excel can change dates and long numbers.

Keep backup files somewhere safe outside your Downloads folder, such as a shared drive.
