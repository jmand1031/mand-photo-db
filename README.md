# Mand Restoration Photograph Database — Cloud App

The shared, online version of the photo database: a Cloudflare Worker serves the app,
**D1** (database) holds the daily log and photo records, and **R2** (file storage)
holds the photographs. Photos uploaded from any device are visible to everyone with
the link. Uploading and deleting require the owner key; viewing does not.

## Status

- [x] D1 database `mand-restoration-photos` created and seeded (77 days, 102 photo records)
- [x] Worker code, front end, and upload API written and tested locally
- [ ] R2 enabled on the account  ← *you, in the Cloudflare dashboard*
- [ ] `npx wrangler login`        ← *you, one time in Terminal*
- [ ] `./deploy.sh`               ← then this finishes everything

## To finish setup (once)

1. **Enable R2**: https://dash.cloudflare.com → R2 → follow the enable prompt
   (free tier: 10 GB storage — thousands of job-site photos).
2. **Log in wrangler**: in Terminal:  `cd ~/Claude/mand-photo-app && npx wrangler login`
   (a browser tab opens — click Allow).
3. **Deploy**:  `./deploy.sh`
   It creates the bucket, deploys the app, asks you to choose an **owner upload key**
   (the password for uploading), and loads the 30 sample photos. Your public URL is
   printed on the "Deployed" line (something like `https://mand-photo-db.<you>.workers.dev`).

## Day-to-day use

- Anyone with the URL can browse the calendar, photos, and chatbot reports — including on iPhones.
- Click **+ Upload photos**, enter the owner key (asked once per device), pick photos;
  they're auto-sorted onto the calendar by the date each photo was taken.
- To remove an uploaded photo: click it, then "Remove this uploaded photo".
- Sample photos can't be deleted through the app.

## Updating job data

The daily log (weather, hours, cost, crew, notes, % complete) lives in the D1 `days`
table. Edit it with SQL, e.g.:

    npx wrangler d1 execute mand-restoration-photos --remote \
      --command "UPDATE days SET cost=2500, notes='Trusses set.' WHERE d='2026-06-27'"

Or ask Claude — the database is connected to your Claude session via the Cloudflare
integration.

## Files

    wrangler.toml        Cloudflare config (bindings for D1, R2, assets)
    src/worker.js        The backend: page rendering, /img/*, upload/delete API
    public/template.html The front end (Worker injects live data at request time)
    seed-photos/         The 30 sample construction photos
    sql/                 Schema + seed data (already applied to the cloud database)
    deploy.sh            One-command deploy (see "To finish setup")
    .dev.vars            Local-testing upload key (never used in production)

## Local development

    npx wrangler dev --local --port 8788

Local D1/R2 simulators are already seeded. The local owner key is `local-test-key`.

## Front-end source (frontend/)

`frontend/mand-photo-db.template.html` is the single source of truth for the UI.
Two build scripts transform it:

- `frontend/build_remote.py` — produces `public/template.html`, the version the
  Cloudflare Worker serves (placeholders filled with live data at request time).
  Run it from the `frontend/` directory after editing the template, then `npx wrangler deploy`.
- `frontend/build_standalone.py` — produced the self-contained demo file with the
  sample dataset embedded (kept for reference; expects the sample photo set from
  the original build session).
