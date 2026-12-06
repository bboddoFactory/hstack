#!/bin/sh
# codex-model.sh <family> prints the slug with the highest version among gpt-<version>-<family> models
# in the Codex model list (models_cache.json). If no match exists or the list cannot be read,
# it exits with an error and leaves stdout empty.
exec python3 -I - "$1" <<'EOF'
import json, os, re, sys

family = (sys.argv[1] if len(sys.argv) > 1 else "").lower()
path = os.path.join(os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex"), "models_cache.json")

def fail(msg):
    print(msg, file=sys.stderr)
    sys.exit(1)

if not family:
    fail("usage: codex-model.sh <family>")
try:
    with open(path) as f:
        slugs = [m["slug"] for m in json.load(f)["models"]]
except (OSError, ValueError, KeyError, TypeError) as e:
    fail("Could not read the model list: %s (%s)" % (path, e))

pattern = re.compile(r"gpt-(\d+(?:\.\d+)*)-" + re.escape(family), re.IGNORECASE)
found = []
for s in slugs:
    m = isinstance(s, str) and pattern.fullmatch(s)
    if m:
        found.append((tuple(int(n) for n in m.group(1).split(".")), s))
if not found:
    fail("No matching model for family '%s': %s" % (family, path))
print(max(found)[1])
EOF
