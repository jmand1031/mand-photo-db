#!/bin/bash
# Back up every job photo from Cloudflare R2 into this repo (photos-backup/),
# with a CSV of captions/metadata from D1. Run anytime, then:
#   git add -A && git commit -m "photo backup" && git push
set -e
cd "$(dirname "$0")"
mkdir -p photos-backup

echo "== Listing photos in the database..."
npx wrangler d1 execute mand-restoration-photos --remote --json \
  --command "SELECT id, job, day, caption, r2_key FROM photos WHERE uploaded_by='owner'" \
  > /tmp/photo-list.json

python3 - <<'EOF'
import json, csv
rows = json.load(open('/tmp/photo-list.json'))[0]['results']
with open('photos-backup/index.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['file', 'job', 'day', 'caption', 'r2_key'])
    for r in rows:
        w.writerow([r['r2_key'].split('/')[-1], r['job'], r['day'], r['caption'], r['r2_key']])
open('/tmp/photo-keys.txt', 'w').write('\n'.join(r['r2_key'] for r in rows))
print(f"{len(rows)} uploaded photos in database")
EOF

n=0
while IFS= read -r key; do
  out="photos-backup/$(basename "$key")"
  if [ ! -f "$out" ]; then
    npx wrangler r2 object get "mand-restoration-photos/$key" --file "$out" --remote >/dev/null 2>&1 && n=$((n+1))
  fi
done < /tmp/photo-keys.txt
echo "== Downloaded $n new photos into photos-backup/ (already-backed-up ones skipped)"

echo "== Backing up the database (days, photos, jobs)..."
npx wrangler d1 export mand-restoration-photos --remote --output photos-backup/database-backup.sql >/dev/null 2>&1 \
  && echo "== Database backup written to photos-backup/database-backup.sql" \
  || echo "!! Database export failed — photos still backed up"
