#!/bin/bash
# One-time deploy for the Mand Restoration Photograph Database.
# Prereqs: (1) R2 enabled in the Cloudflare dashboard, (2) `npx wrangler login` done.
set -e
cd "$(dirname "$0")"

echo "== 1/4 Creating the photo storage bucket (skips if it exists)..."
npx wrangler r2 bucket create mand-restoration-photos || true

echo "== 2/4 Deploying the app..."
npx wrangler deploy

echo "== 3/4 Set your owner upload key (the password required to upload/delete photos)."
echo "        Pick something you can type on a phone. You'll enter it now:"
npx wrangler secret put UPLOAD_KEY

echo "== 4/4 Uploading the 30 sample photos to storage..."
for f in seed-photos/*.jpg; do
  npx wrangler r2 object put "mand-restoration-photos/seed/$(basename "$f")" --file "$f" --remote
  echo "   uploaded seed/$(basename "$f")"
done

echo
echo "Done! Your app URL is shown in the 'Deployed' line above (ends in .workers.dev)."
echo "Open it, click a day, try the chatbot, and upload a photo with your owner key."
