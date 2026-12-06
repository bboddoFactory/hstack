FROM node:22-slim
RUN apt-get update -qq && apt-get install -y -qq git python3 python3-venv python3-pip curl ca-certificates iptables ipset dnsutils util-linux chromium fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
# browser-explain checks and builds boards in Chromium; the subject runs as a non-root user, where Chromium's sandbox cannot start.
RUN echo 'export CHROMIUM_FLAGS="$CHROMIUM_FLAGS --no-sandbox"' > /etc/chromium.d/eval-no-sandbox
RUN npm install -g @anthropic-ai/claude-code@2.1.332 @openai/codex@0.171.0
RUN useradd -m runner
# The subject commits in the code folder; give git a fixed identity instead of the host user's.
RUN git config --system user.name 'hstack eval' && git config --system user.email 'eval@hstack.invalid'
COPY entry.sh /usr/local/bin/eval-entry
ENTRYPOINT ["/usr/local/bin/eval-entry"]
