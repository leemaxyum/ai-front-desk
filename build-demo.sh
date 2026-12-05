#!/usr/bin/env bash
# Rebuild the private server's optional Worker bundle and the public Pages demo.
set -euo pipefail
cd "$(dirname "$0")"

BUN="${FREEBUFF_BUN:-bun}"
mkdir -p docs/lib
if command -v "$BUN" >/dev/null 2>&1; then
  mkdir -p dist
  "$BUN" build worker.mjs --outfile dist/worker.js --format=esm --target=browser
fi

cp public/customer.css public/customer.js public/okghumo-logo.png public/rishikesh-rafting-hero.jpg docs/
cp worker.mjs docs/worker.mjs
cp lib/store.mjs lib/assistant.mjs lib/vendor-auth.mjs lib/chat-provider.mjs lib/chat-service.mjs lib/ai-settings.mjs docs/lib/
python3 - <<'PY'
from pathlib import Path
s = Path('public/index.html').read_text()
s = s.replace('href="/customer.css"', 'href="./customer.css"')
s = s.replace('src="/customer.js"', 'src="./customer.js"')
s = s.replace('src="/okghumo-logo.png"', 'src="./okghumo-logo.png"')
s = s.replace('href="/"', 'href="./"')
s = s.replace('href="/vendor"', 'href="#vendor-access"')
s = s.replace('<script src="./customer.js" type="module"></script>', '<script src="./demo-boot.js" type="module"></script><script src="./customer.js" type="module"></script>')
s = s.replace('</body>', '<div id="vendor-access" style="padding:18px;text-align:center;background:#f4eae5;color:#89574f;font-size:12px">Vendor workspace access is available only on the private app server.</div></body>')
Path('docs/index.html').write_text(s)
css = Path('docs/customer.css').read_text().replace("url('/rishikesh-rafting-hero.jpg')", "url('./rishikesh-rafting-hero.jpg')")
Path('docs/customer.css').write_text(css)
PY
rm -f docs/app.js docs/styles.css docs/demo-worker.js
touch docs/.nojekyll

echo "built public customer demo in docs/"
