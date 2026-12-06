#!/bin/sh
set -eu
if [ "${HSTACK_EVAL_WEB:-}" != 1 ]; then
ipset create allow hash:ip
for host in api.anthropic.com platform.claude.com claude.ai statsig.anthropic.com api.openai.com chatgpt.com auth.openai.com ab.chatgpt.com; do
  for ip in $(dig +short A "$host" | grep -E '^[0-9.]+$' || true); do ipset add allow "$ip" -exist; done
done
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -p udp --dport 53 -j ACCEPT
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
iptables -A OUTPUT -m set --match-set allow dst -j ACCEPT
# Refuse the rest at once instead of dropping it: a page that loads a web font must fail fast, not hang until a timeout.
iptables -A OUTPUT -p tcp -j REJECT --reject-with tcp-reset
iptables -A OUTPUT -j REJECT
iptables -P OUTPUT DROP
fi
# setpriv keeps root's HOME; the subject runs as runner with its own home.
export HOME=/home/runner
# A person's hub is always on (hub.mjs install). Start it here so browser-explain's serve.sh finds it and returns
# instead of holding the turn open.
if [ -n "${HSTACK_EVAL_HUB:-}" ]; then
  setpriv --reuid=runner --regid=runner --init-groups node "$HSTACK_EVAL_HUB" >/dev/null 2>&1 &
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    curl -fs -o /dev/null --max-time 1 http://127.0.0.1:27180/api/list && break
    sleep 0.5
  done
fi
exec setpriv --reuid=runner --regid=runner --init-groups "$@"
