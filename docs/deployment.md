# Deployment

Civis is a static site. The build is a folder of plain files: no server, database, account, API
key or environment variable is needed at run time.

- URLs are relative and routes use the hash (`#/play`), so it works at a domain root or in a
  sub-path, and needs no single-page fallback rule.
- The game makes no request to any other host. Fonts and map data are part of the build.
- Players' games stay in their own browser (local storage), per site address. If the address
  changes, saved games do not follow; players can export a game to a file and import it.

## 1. Build and check

Run from the repository root, with Node 20.19 or later. These are PowerShell commands; on macOS
or Linux only the `$env:` line differs (`VITE_SITE_URL=… npm run build`).

```powershell
npm ci
npm run typecheck
npm test
$env:VITE_SITE_URL = 'https://YOUR-NAME.embarko.app/'   # your final address, ending in /
npm run build                                            # writes apps/web/dist
npm run e2e:hosting                                      # checks those files on a plain static host
```

`VITE_SITE_URL` makes the link-preview image address absolute. Without it the site works, but
links posted on social media may show no picture.

The first time, install the test browser with `npx playwright install chromium`.

## 2. Embarko

This follows Embarko's documentation as read on 27 December 2026
([quickstart](https://embarko.ai/docs/quickstart.md),
[static sites](https://embarko.ai/docs/static-sites.md),
[claiming](https://embarko.ai/docs/claim.md)). Nothing has been deployed yet, so check those pages
if a step behaves differently.

Upload the **contents of `apps/web/dist`**, with `index.html` at the top. Embarko publishes a
folder that is only files directly, without a build step. Do not upload the repository itself: it
is a monorepo, with no `index.html` at its top level.

### Option A: command line, no account needed at first

```powershell
tar -czf civis-site.tar.gz -C apps/web/dist .
curl.exe -sS -X POST https://ship.embarko.ai/apps `
  -H "X-App-Name: YOUR-NAME" -H "X-Agent-Name: curl" `
  -F "source=@civis-site.tar.gz"
```

- `X-App-Name` becomes the address, `YOUR-NAME.embarko.app`: 3 to 63 lowercase letters, digits
  and single dashes. A name that is taken returns `409 app_name_taken`. If you end up with a
  different name, rebuild with the matching `VITE_SITE_URL`.
- **Save the whole reply.** Only the first reply contains `links.claim`. Open that link and sign
  in (free) **within 24 hours, or the app is deleted**.
- To update an app you have not claimed, repeat the command with the same name (at most 5 deploys
  in all). After claiming, updates also need `-H "Authorization: Bearer YOUR-TOKEN"`; the claiming
  page explains how to get a token. Keep the token out of the repository.

### Option B: upload page, with an Embarko account

```powershell
tar -a -cf civis-site.zip -C apps/web/dist .
```

Upload the zip at <https://embarko.ai/app>. In Windows PowerShell use this `tar` command rather
than `Compress-Archive`.

### After deploying

1. Open the site in a private window: start a challenge, build something, reload, and continue.
2. Open it on a real phone, on mobile data.
3. Check that the small badge Embarko adds to free sites does not cover the "End turn" button or
   the "© OpenStreetMap contributors" credit. The credit is a licence condition of the map data.
4. Paste the link into a private chat to see the preview picture.

### Challenge dates

The [official rules](https://embarko.ai/challenge/rules) (updated 30 November 2026) close entries
on **31 December 2026, 11:59 p.m. India time (11:29 p.m. in Pakistan)**. They ask for an app at an
`embarko.app` address and a 40-second to 3-minute video posted publicly with
`#DeployWithEmbarko`. The app and posts must stay online until winners are announced, on or about
9 January 2027. Read the rules themselves before entering.

## 3. Any other static host

Upload the contents of `apps/web/dist` to GitHub Pages, Netlify, Cloudflare Pages, nginx or
similar. Useful but optional settings:

- gzip or Brotli for `.js`, `.css` and `.json` (about 3.5 MB becomes about 1.5 MB in all);
- long caching for `assets/` (file names contain a hash), short or none for `index.html`.

Keep `data/lahore/LICENSE.md` with the map data.
