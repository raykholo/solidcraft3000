#!/usr/bin/env bash
# Turns a built web app into this site. Run it from the root of the SolidCraft checkout that built it:
#   bash site-repo/site/finish.sh dist/web v1.2.3
# The order matters. Trunk already ran `cargo xtask web-offline` once, before the page had its own name, so
# build.json then lists the old page's checksum. Every change to a listed file comes first, then that command
# again. What comes after it is not listed, and the service worker leaves it to the network.
set -euo pipefail
site="${1:?usage: finish.sh <built site> <SolidCraft release>}"
release="${2:?usage: finish.sh <built site> <SolidCraft release>}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

python3 "$here/page.py" before "$site"
bash packaging/sc3000-note.sh "$site/index.html"
python3 "$here/page.py" preview "$site"
cargo xtask web-offline "$site"
python3 "$here/page.py" offline "$site"

cp "$here/og.png" "$site/og.png"
printf '%s' "$release" > "$site/sc3000-release.txt"

# SolidCraft's own licenses and the notices of what it is built from. The fonts' licenses (OFL.txt) are
# already next to the fonts: the web app's index.html copies them.
mkdir -p "$site/licenses"
for file in LICENSE-MIT LICENSE-APACHE LICENSE-BRAND NOTICE ATTRIBUTION.md THIRD-PARTY-LICENSES.txt; do
  if [ ! -s "$file" ]; then
    echo "::error title=A license file is missing::SolidCraft $release has no $file; find its new name and change site/finish.sh"
    exit 1
  fi
  cp "$file" "$site/licenses/$file"
done
