# Muslim Student Guide — PolyU (MUSA)

A mobile-first static web guide for Muslim students at **The Hong Kong Polytechnic University (PolyU)**, maintained by **MUSA (PolyU Muslim Association)**.

It covers:
- **Prayer Facilities** — campus prayer rooms (`Z302a`, `PQ502a`), hall prayer rooms, nearby masjid (Discover Islam Hong Kong), and prayer time apps.
- **Muslim-Friendly Washrooms** — interactive 3D floor-by-floor guide for Core C and Core E.
- **Halal Food & Groceries** — campus outlets, hall canteens/vending, nearby supermarkets, grocery delivery, and the IUHK Hong Kong Halal Food List.

Everything on the website is generated from a single plain-text file: **`content.md`**.

---

## 1. How to Edit the Guide (`content.md`)

You do **not** need to touch HTML, CSS, or JavaScript to update listings.

1. Open `content.md` in GitHub (click the pencil icon to edit) or in any text editor on your computer.
2. Follow the format at the top of `content.md`:
   - `#` = main section (e.g. `# Prayer Facilities`)
   - `##` = subsection (e.g. `## Campus`)
   - `###` = place / listing name (e.g. `### Halal by The Forest`)
   - `- key: value` = one fact per line (e.g. `- location: Z Cafe, Z Core`)
3. For food & grocery entries, `status` **must** be one of these four exact values:
   - `certified` — holds halal certification
   - `certified-section` — only part of the shop or menu is certified
   - `check-packaging` — some products are certified; look for the halal logo
   - `unverified` — community-known; MUSA has not confirmed certification
4. **Never guess or invent** halal status, opening hours, addresses, or links. If a detail is unknown, omit the line or add a `TODO:` line.
5. Before committing, validate your edits:
   ```bash
   npm run check
   ```
   Fix any errors it reports (with line numbers).
6. If you changed any map link, regenerate the offline map previews:
   ```bash
   node scripts/make-map-previews.mjs
   ```
7. Optionally update the snapshot and printable booklet:
   ```bash
   npm run snapshot
   npm run pdf
   ```

---

## 2. How to Add a Photo (and the Photo-Permission Rule)

> **Photo-permission rule:** This repository is **public**. Only publish photos that **MUSA took itself** or has **explicit permission** to publish. Never copy photos from Google Maps, Instagram, or websites without permission, and never commit raw photos in `Pictures/` (that folder is gitignored).

Always add photos through the helper script so hidden metadata (GPS coordinates, camera model, editing history) is stripped automatically:

```bash
node scripts/add-photo.mjs path/to/photo.jpg photo-short-name
```

- Use lowercase letters, numbers, and hyphens only (e.g. `photo-z302a` or `logo-shopname`).
- The script saves the cleaned JPEG to `src/photos/photo-short-name.jpg`.
- Then add `- photo: photo-short-name.jpg` (or `- logo: logo-shopname.jpg`) under the entry in `content.md`.
- Keep every image under **300 KB** (enforced by automated tests).

---

## 3. How to Run Locally

You need **Node.js 22+** (see `.nvmrc`).

```bash
# 1. Install dev tools (Playwright & axe-core; the live site has zero runtime dependencies)
npm ci

# 2. Start the local preview server (builds content.json and serves on http://localhost:8080)
npm run dev

# 3. Run all checks and tests before opening a pull request
npm run check
npm run test:unit
npm test

# 4. Build the complete production folder (_site/)
npm run build:site
```

---

## 4. How Deploys Happen

1. **Pull requests & pushes to `main`** automatically run GitHub Actions (`.github/workflows/ci.yml`), which checks `content.md`, runs unit tests, runs Playwright smoke + accessibility tests, and builds `_site/`.
2. **Cloudflare Workers with Static Assets**: configured via `wrangler.jsonc` (`assets.directory: "./_site"`, `not_found_handling: "404-page"`) with security and caching headers in `src/_headers`. Connected to GitHub so every push to `main` builds (`npm ci && npm run build:site`) and deploys (`npx wrangler deploy`) automatically to `https://muslim-student-guide.cloud-hk.workers.dev/`.
3. **Weekly link check** (`.github/workflows/links.yml`): runs every Monday at 09:00 HKT and opens/updates a GitHub Issue if any link in `content.md` stops returning HTTP 200.

### How to Roll Back a Bad Deploy

If a live update ever breaks something, you can revert to any previous version in seconds:

1. Open the [Cloudflare Dashboard](https://dash.cloudflare.com) → **Compute (Workers)** → **Workers & Pages** → **`muslim-student-guide`**.
2. Click the **Deployments** tab.
3. Find the last working deployment, click **`⋮`** (three dots) on the right, and select **Rollback** → confirm.

*(If a future committee ever attaches a custom domain to Cloudflare, keep **Rocket Loader**, **Email Address Obfuscation**, and **Auto Minify** **OFF** — they inject scripts blocked by our strict CSP. If you enable Bot Fight Mode, test WhatsApp and Google link previews afterwards.)*

---

## 5. Maintenance Checklist

- **Weekly**
  - Check the automated **"Broken links in the guide"** GitHub Issue (opened/updated every Monday by `.github/workflows/links.yml`).
  - Read any new submissions in the **"Report outdated info"** Google Form.
- **Monthly**
  - Review and merge Dependabot PRs once GitHub Actions CI passes.
  - Glance at **Cloudflare Web Analytics** to see which sections students use most.
- **Each semester**
  - Re-verify halal certification status, opening hours, campus/hall prayer room access, and photos with venues and MUSA committee members.
  - Update `content.md` (and its `updated:` date in `META`) and run `npm run check`.
- **Yearly**
  - Re-run **PageSpeed Insights** (mobile & desktop) and **securityheaders.com** (target **A+**).
  - If using a custom domain, verify auto-renew is ON and note the renewal date below.
  - Hand over GitHub, Cloudflare, Google Search Console, and Google Form access to the incoming MUSA committee (and remove graduated members).

---

## 6. Accounts & Handover Checklist

Update this table whenever the MUSA committee hands over to the next board:

| Service / Asset | Owner / Account | Notes |
|---|---|---|
| **GitHub repository** | `TODO: GitHub org or committee account` | Transfer admin access to incoming MUSA IT/Web lead |
| **Cloudflare account** | `TODO: Cloudflare account email` | Hosts the Workers Static Assets deployment (`muslim-student-guide`) |
| **Custom domain / DNS** | `TODO: Registrar & domain (if any)` | Update `SITE_URL` in `scripts/site-config.mjs` if changed |
| **Report outdated info form** | `TODO: Google Form owner account` | Update `REPORT_FORM_URL` in `scripts/site-config.mjs` |
| **MUSA email / Instagram / WhatsApp** | `TODO: Official MUSA committee channels` | Also listed in `content.md` `META` section |

---

## Key Files

- `content.md` — single source of truth for all guide data
- `scripts/site-config.mjs` — `SITE_URL` and `REPORT_FORM_URL` (the only place to update those URLs)
- `wrangler.jsonc` & `src/_headers` — Cloudflare deployment, security headers, and caching rules
- `CLAUDE.md` — full technical architecture and engineering rules
