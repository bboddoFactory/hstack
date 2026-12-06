#!/bin/sh
# Checks that the map (skills/change-hstack/references/map.md) and the README match the repository.
# Prints one line per mismatch and exits 1 if any. Run from anywhere; it checks the repository it lives in.
HSTACK="${HSTACK_HOME:-$(cd "$(dirname "$0")/../../.." && pwd)}"
GUIDE="$HSTACK/skills/change-hstack/references/map.md"
bad=0
say() { echo "Mismatch: $1"; bad=1; }

cd "$HSTACK" || { echo "Could not find hstack: $HSTACK"; exit 1; }

for f in *.md; do
  grep -q "\`$f\`" "$GUIDE" || say "$f is missing from the map (map.md)"
done
for d in skills/*/; do
  n=$(basename "$d")
  grep -q "$n" README.md || say "$d is missing from the README skill list"
done
for d in $(git ls-tree -d --name-only HEAD); do
  case "$d" in skills|data) continue ;; esac  # data/: the old records location, removed at the records cutover
  grep -q "\`$d/" "$GUIDE" || say "$d/ is missing from the map (map.md)"
done
grep -o '`[A-Za-z0-9._/-]*\.md`' "$GUIDE" | tr -d '`' | sort -u | while read -r f; do
  case "$f" in */*|SKILL.md|DESIGN.md|CLAUDE.md|product.md|log.md|task.md|history.md|conventions.md) continue ;; esac
  [ -f "$f" ] || echo "Mismatch: The map lists $f, but the file is missing"
done | grep . && bad=1

for f in .claude-plugin/plugin.json .claude-plugin/marketplace.json; do
  python3 -c "import json,sys; json.load(open(sys.argv[1]))" "$f" 2>/dev/null || say "Invalid JSON (empty or malformed): $f"
done
v1=$(grep -o '"version": *"[^"]*"' .claude-plugin/plugin.json | head -1)
v2=$(grep -o '"version": *"[^"]*"' .claude-plugin/marketplace.json | head -1)
[ -n "$v1" ] || say "plugin.json is missing a version"
[ "$v1" = "$v2" ] || say "Versions differ: plugin.json $v1, marketplace.json $v2"
ver=$(echo "$v1" | sed -E 's/.*"([0-9][0-9.]*)".*/\1/')
[ -f skills/migrate/references/migrations.md ] && grep -q "^## $ver " skills/migrate/references/migrations.md || say "skills/migrate/references/migrations.md has no entry for the current version ($ver). If records are unaffected, add one line that says 'No impact on records'."

# SessionStart hooks load the files in always/ one by one. A missing hook or an output limit can silently omit or truncate a file.
for f in always/*.md; do
  grep -q "always/$(basename "$f")" hooks/hooks.json || say "hooks/hooks.json has no hook to load $f"
  n=$(python3 -c "import sys; print(len(open(sys.argv[1], encoding='utf-8').read()))" "$f")
  [ "$n" -lt 9500 ] || say "$f is ${n} characters long. Keep it below the 9,500-character safety threshold to avoid truncation at the 10,000-character hook output limit. Split the file."
done

python3 "$HSTACK/skills/change-hstack/eval/check.py" || bad=1

new=$(git status --porcelain | grep '^??')
[ -z "$new" ] || { echo "New files not included in a commit:"; echo "$new"; bad=1; }

[ "$bad" = 0 ] && echo "OK: The map, README skill list, versions, and new files all passed the checks"
exit "$bad"
