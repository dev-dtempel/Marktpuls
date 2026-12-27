#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Installiere Node.js ab 22.12 mit npm." >&2
  exit 1
fi
if ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)'; then
  echo "Marktpuls benötigt Node.js ab 22.12." >&2
  exit 1
fi

echo "Installiere die Abhängigkeiten aus package-lock.json …"
npm ci
echo "Prüfe Marktpuls mit lokalen Testdaten …"
npm test
echo "Bereit. Starte Marktpuls im Projektordner mit npm start."
