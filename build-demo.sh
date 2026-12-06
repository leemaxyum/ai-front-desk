#!/usr/bin/env bash
# Rebuild the private server's optional Worker bundle and the public Pages demo.
set -euo pipefail
cd "$(dirname "$0")"

BUN="${FREEBUFF_BUN:-bun}"
mkdir -p docs/lib docs/vendor-login docs/vendor
if command -v "$BUN" >/dev/null 2>&1; then
  mkdir -p dist
  "$BUN" build worker.mjs --outfile dist/worker.js --format=esm --target=browser
fi

cp public/customer.css public/customer.js public/okghumo-logo.png public/rishikesh-rafting-hero.jpg docs/
mkdir -p docs/images && cp public/images/*.jpg docs/images/
cp public/styles.css public/app.js docs/
cp worker.mjs docs/worker.mjs
cp lib/store.mjs lib/vendor-auth.mjs lib/chat-provider.mjs lib/chat-service.mjs lib/ai-settings.mjs lib/callbot.mjs docs/lib/
rm -f docs/lib/assistant.mjs

python3 - <<'PY'
from pathlib import Path

BOOT = '<script src="{prefix}demo-boot.js" type="module"></script>'

def inject_boot(html, prefix):
    # The demo backend must be installed before the page's own module scripts
    # run, so it goes first in <body>.
    start = html.index('<body')
    end = html.index('>', start) + 1
    return html[:end] + BOOT.format(prefix=prefix) + html[end:]

# --- Customer page ---------------------------------------------------------
s = Path('public/index.html').read_text()
s = s.replace('href="/customer.css"', 'href="./customer.css"')
s = s.replace('src="/customer.js"', 'src="./customer.js"')
s = s.replace('src="/okghumo-logo.png"', 'src="./okghumo-logo.png"')
s = s.replace('src="/images/', 'src="./images/')
s = s.replace('href="/"', 'href="./"')
s = s.replace('href="/vendor"', 'href="./vendor-login/"')
s = inject_boot(s, './')
Path('docs/index.html').write_text(s)

# --- Vendor sign-in -------------------------------------------------------
login = Path('public/vendor-login.html').read_text()
login = login.replace('href="/customer.css"', 'href="../customer.css"')
login = login.replace('src="/okghumo-logo.png"', 'src="../okghumo-logo.png"')
login = login.replace('href="/"', 'href="../"')
login = login.replace('src="/vendor-login.js"', 'src="../vendor-login.js"')
login = login.replace(
    '<input id="vendor-password" type="password"',
    '<input id="vendor-password" type="password" value="okghumo-demo"',
)
login = login.replace(
    '<small>Demo workspace for Ganga Rush Adventures. Customer chats remain on the public page.</small>',
    '<small>GitHub Pages demo for Ganga Rush Adventures. The desk runs inside this tab with demo data, '
    'so it resets on reload. Demo password: <code>okghumo-demo</code>. Customer chats stay on the public page.</small>',
)
login = inject_boot(login, '../')
Path('docs/vendor-login/index.html').write_text(login)

# --- Vendor workspace -----------------------------------------------------
vendor = Path('public/vendor.html').read_text()
vendor = vendor.replace('href="/styles.css"', 'href="../styles.css"')
vendor = vendor.replace('src="./okghumo-logo.png"', 'src="../okghumo-logo.png"')
vendor = vendor.replace('src="/app.js"', 'src="../app.js"')
vendor = vendor.replace(
    '</body>',
    '<script>if(!sessionStorage.getItem("okghumo-demo-vendor"))location.replace("../vendor-login/");</script></body>',
)
vendor = inject_boot(vendor, '../')
Path('docs/vendor/index.html').write_text(vendor)

# --- Scripts: keep the demo inside docs/ ----------------------------------
app = Path('docs/app.js').read_text()
app = app.replace("location.assign('/vendor-login')", "location.assign('../vendor-login/')")
Path('docs/app.js').write_text(app)

loginjs = Path('public/vendor-login.js').read_text()
loginjs = loginjs.replace("location.assign('/vendor')", "location.assign('../vendor/')")
Path('docs/vendor-login.js').write_text(loginjs)

css = Path('docs/customer.css').read_text().replace("url('/rishikesh-rafting-hero.jpg')", "url('./rishikesh-rafting-hero.jpg')")
Path('docs/customer.css').write_text(css)
PY

touch docs/.nojekyll

echo "built public demo (customer + vendor) in docs/"
