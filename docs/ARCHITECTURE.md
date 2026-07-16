# Reference architecture — Mand Restoration Photograph Database

Live site: https://mand-photo-db.jeremy-mand.workers.dev

```mermaid
flowchart TB
    subgraph Users
        O["Owner<br/>master password · any job · edits"]
        C["Client<br/>job passcode · own job · view only"]
    end

    O -- "HTTPS · owner cookie (vko)" --> W
    C -- "HTTPS · job cookie (vk_job)" --> W

    subgraph Cloudflare
        W["Worker: mand-photo-db<br/>entry gates (/owner + per-job passcode)<br/>server-side role filtering — no costs/change orders to clients<br/>app page · photo serving · upload + day-log APIs<br/>Word report export (docx) · UPLOAD_KEY secret"]
        D1[("D1 database<br/>mand-restoration-photos<br/>jobs · days · photos")]
        R2[("R2 bucket<br/>mand-restoration-photos<br/>photo files: seed/ + up/")]
        W -- SQL --> D1
        W -- objects --> R2
    end

    subgraph Build_and_backup["Build & backup"]
        M["Jeremy's Mac<br/>~/Claude/mand-photo-app<br/>frontend template + build scripts"]
        GH["GitHub (private)<br/>jmand1031/mand-photo-db<br/>code + photo/database backups"]
        M -- "wrangler deploy" --> W
        M -- "git push" --> GH
        D1 -. "backup-photos.sh" .-> M
        R2 -. "backup-photos.sh" .-> M
    end
```

## Components

| Component | What it is | What it does |
|---|---|---|
| **Cloudflare Worker** `mand-photo-db` | The whole application server (`src/worker.js`, `src/report.js`) | Auth gates, role-based data filtering, page rendering, photo serving, upload/day-log/notes APIs, Word (.docx) report export |
| **D1 database** `mand-restoration-photos` | Serverless SQLite | `jobs` (name, address, per-job view passcode), `days` (weather, hours, cost, crew, notes, next steps, materials, field report, % complete), `photos` (caption, description, tags, R2 key) |
| **R2 bucket** `mand-restoration-photos` | Object storage | The actual photo files: `seed/` (sample set) and `up/` (owner uploads) |
| **Worker secret** `UPLOAD_KEY` | Encrypted env var | The owner master password: authorizes edits/uploads and the owner sign-in |
| **Front end** | `frontend/mand-photo-db.template.html` → built by `frontend/build_remote.py` → `public/template.html` | Calendar, day logs, chatbot, photo viewer, upload form with EXIF auto-sorting; Worker injects live data + role at request time |
| **GitHub repo** | `jmand1031/mand-photo-db` (private) | All source, plus `photos-backup/` — every uploaded photo and a full D1 SQL dump, refreshed by `./backup-photos.sh` |

## Access model

| | Owner | Client |
|---|---|---|
| Entry | `/owner` (or any gate) with master password | Job gate with per-job passcode |
| Jobs visible | All | Their own (+ public sample) |
| Costs / spend | Yes | Never sent to browser |
| Change orders & opportunities | Yes | Never sent to browser |
| Hours, crew, weather, materials, photos, notes, % complete | Yes | Yes |
| Word report export | Full | Filtered (no costs/change orders/opportunities) |
| Upload photos, edit day logs / site notes / descriptions | Yes | No (buttons not rendered; APIs reject) |

## Request flow (typical day)

1. Owner uploads photos from a phone → EXIF dates group them by day → day-log form (crew, hours, weather, materials, work done, next steps, issues/change order/successes/failures/risks/opportunities, % complete) → `POST /api/day` + `POST /api/photos` → D1 rows + R2 objects.
2. Client opens the link, enters their passcode once → calendar with day logs and photos, chatbot reports, `GET /export` for a Word status update — all filtered server-side.
3. Periodically: `./backup-photos.sh` pulls new photos + a database dump into the repo; `git push` stores them on GitHub.
