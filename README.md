# Hanindo Dashboard

Internal sales and operations dashboard for CUSTOM printer distribution across the Hanindo group (Hanindo Citra, Citra Fire Fighting, Automotive, Posiva, Gralessando Singapore).

Live site: https://alessxdx.github.io/Hanindo-Dashboard/ (sign-in required)

## What it does

| Page | What it's for |
| --- | --- |
| Today | What needs attention today: follow-ups due, quiet projects, and the backup reminder |
| Project Tracker | Sales pipeline per project (Enquiry → Quoted → Won/Lost), with a timeline of meetings, quotations and calls. Can read quotation/PO PDFs to fill in entries |
| Customer Base | Customers and the printers/projects sold to each |
| Purchase Orders | POs to CUSTOM and other suppliers per office (Indonesia, Shanghai, Singapore), plus the Fire Fighting and Automotive sections. POs are imported from PDF |
| Pricing Calculator | Selling prices from buying prices, using editable markup rules |
| Model Comparison | Side-by-side printer specs |
| Prices | Buying prices and spare parts, CUSTOM or Automotive |
| Notes | Free notes with categories, follow-up dates and files, plus the Expenses tab |

The site also installs as a phone app (it has a web manifest and icons).

## How it's built

- **Plain HTML, CSS and JavaScript.** No framework, no build step, no package manager. `index.html` loads `styles.css` and the files in `js/` in a fixed order (see the list near the bottom of `index.html`).
- **Supabase** holds the data, the sign-in accounts and the uploaded PDFs. The site talks to it over its REST API with `fetch` (no Supabase SDK). The project URL and the public anon key are in `js/supabase.js`.
- **Sign-in** is email and password through Supabase Auth (`js/auth.js`). Requests use the signed-in person's token, and the database only answers signed-in users (see `lockdown.sql`).
- **Libraries loaded on demand from cdnjs**: pdf.js (reading PDFs), SheetJS and ExcelJS (Excel export). Flags come from flagcdn.com.
- **Hosting** is GitHub Pages, served straight from the `main` branch.

```
index.html               page markup, cache-busting version, script list
styles.css               all styling (light and dark)
js/                      one file per area: tracker.js, po.js, pricing.js, backup.js, ...
icons/                   app icons and logos
manifest.webmanifest     phone "install as app" settings
*.sql                    database setup, run by hand in Supabase (below)
```

## Supabase tables

All tables live in the `public` schema and have row level security on, with one policy (`signed_in_all`) that lets any signed-in user read and write.

| Table | Used by | Created by |
| --- | --- | --- |
| `tracker_projects`, `tracker_entries` | Project Tracker | `tracker-setup.sql` |
| `purchase_orders`, `po_lines` | Purchase Orders (also Fire Fighting expense sheets, via `section`) | `tracker-setup.sql` |
| `pricing_profiles` | Pricing Calculator markup rules (the app seeds three defaults when empty) | `pricing-setup.sql` |
| `expenses` | Notes → Expenses | `expenses-setup.sql` |
| `others` | Notes | created by hand before the SQL files existed; columns added by the `notes-*.sql` files |
| `projects`, `line_items` | Customer Base projects and what was sold | created by hand, no SQL file |
| `transactions`, `buying_prices`, `spares`, `models` | Customer Base, Prices, Model Comparison | created by hand, no SQL file |

**Storage:** PDFs and other files go to the private `documents` bucket (tracker files under `tracker/`). Only signed-in users can read, upload, replace or delete them.

The tables marked "created by hand" have no setup script in this repo. To rebuild the database from scratch you'd need their schema from the Supabase dashboard (Table Editor, or Database → Tables) or from a JSON backup.

## Running the SQL files

Each `.sql` file is run by hand: open the Supabase dashboard, go to **SQL Editor**, paste the file, and click **Run**. They are written to be safe to run again (`if not exists`), except where noted.

All of these have **already been run on the live database**. You only need them when setting up a fresh Supabase project, or when a new file is added.

Order for a fresh project:

1. Create the hand-made tables first (`others`, `projects`, `line_items`, `transactions`, `buying_prices`, `spares`, `models`) and the `documents` storage bucket.
2. `tracker-setup.sql` — tracker and purchase order tables, plus every column added since. Its `create policy` lines fail if the policies already exist; that's harmless, and `lockdown.sql` replaces them anyway.
3. `pricing-setup.sql`
4. `expenses-setup.sql`
5. `notes-category-setup.sql`, `notes-followup-setup.sql`, `notes-attachments-setup.sql` — one column each on `others`.
6. `lockdown.sql` — **run last.** It replaces every table's policies with "signed-in users only" and locks uploads. Before running it, make sure an account exists, signing in works, and **Allow new users to sign up** is off (Authentication → Sign In / Providers), or anyone could make an account with the public key. Then do the commented "Step 2" at the bottom to make the `documents` bucket private. An emergency undo is at the bottom of the file.

**Adding a table later:** `lockdown.sql` only covered the tables that existed when it ran. A new table needs its own `enable row level security` and `signed_in_all` policy, as `expenses-setup.sql` does. Add it to `BK_TABLES` in `js/backup.js` too, so backups include it.

After adding columns, end the script with `notify pgrst, 'reload schema';` so the REST API sees them right away.

## Running it locally

Serve the folder with any static server, for example:

```
python -m http.server 5174
```

then open http://localhost:5174. On `localhost` the cache-busting version is the current time, so every reload picks up your edits. It uses the live Supabase database, so changes you make while testing are real.

## Deploying

Pushing to `main` deploys: GitHub Pages rebuilds the site within a minute or two.

**Bump the cache version on every deploy that changes JS or CSS.** Near the top of `index.html`:

```js
var APP_VERSION = "2026-12-04.1";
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
