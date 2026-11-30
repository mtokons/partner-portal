#!/usr/bin/env bash
# macOS/Linux equivalent of deploy_fast.ps1 — builds the standalone bundle, uploads it to the
# Oracle VPS and recreates the portal container.
#   ./deploy_fast.sh              # build + deploy
#   ./deploy_fast.sh --skip-build # deploy the existing .next/standalone build
set -euo pipefail

SSH_KEY="${SSH_KEY:-./ssh-key-2026-05-02.key}"
VPS_HOST="${VPS_HOST:-ubuntu@158.180.45.36}"
ARCHIVE="$(mktemp -t sccg-patch).tar.gz"
START=$(date +%s)

echo "🚀 SCCG fast incremental deployer"

if [[ "${1:-}" != "--skip-build" ]]; then
  echo "🔨 [1/4] Building Next.js production bundle..."
  npm run build
else
  echo "⏩ [1/4] Skipping build (using existing build)"
fi

[[ -f "$SSH_KEY" ]] || { echo "SSH key not found at $SSH_KEY (set SSH_KEY=...)"; exit 1; }
chmod 600 "$SSH_KEY"

echo "📦 [2/4] Packaging standalone server + static chunks..."
mkdir -p .next/standalone/.next/static .next/standalone/public
rsync -a .next/static/ .next/standalone/.next/static/
rsync -a public/ .next/standalone/public/
tar -C .next/standalone -czf "$ARCHIVE" .next public server.js package.json
echo "   Archive size: $(du -h "$ARCHIVE" | cut -f1)"

echo "⚡ [3/4] Uploading patch to VPS..."
scp -i "$SSH_KEY" -o StrictHostKeyChecking=no "$ARCHIVE" "$VPS_HOST:/tmp/sccg-patch.tar.gz"
scp -i "$SSH_KEY" -o StrictHostKeyChecking=no ./docker-compose.yml "$VPS_HOST:~/partner-portal/docker-compose.yml"
rm -f "$ARCHIVE"

echo "🔄 [4/4] Applying update and restarting portal container..."
ssh -i "$SSH_KEY" -o StrictHostKeyChecking=no "$VPS_HOST" '
  set -e
  mkdir -p ~/partner-portal/.next/standalone ~/partner-portal/.next/static ~/partner-portal/public
  tar xzf /tmp/sccg-patch.tar.gz -C ~/partner-portal/.next/standalone
  cp -r ~/partner-portal/.next/standalone/.next/static/. ~/partner-portal/.next/static/ 2>/dev/null || true
  cp -r ~/partner-portal/.next/standalone/public/. ~/partner-portal/public/ 2>/dev/null || true
  chmod -R a+rX ~/partner-portal/.next/standalone
  rm -f /tmp/sccg-patch.tar.gz
  cd ~/partner-portal
  export COMPOSE_PROJECT_NAME=partner-portal-main
  sudo docker compose -p partner-portal-main build portal
  sudo docker compose -p partner-portal-main up -d --no-deps --force-recreate portal
'

echo "✅ Deploy completed in $(( $(date +%s) - START ))s — https://portal.mysccg.de"
