#!/usr/bin/env bash
# Gom các file web vào www/ để Capacitor đóng gói vào app iOS.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf www
mkdir -p www
cp index.html app.js styles.css www/
cp -R fonts audio www/
echo "www/ sẵn sàng: $(find www -type f | wc -l) file"
