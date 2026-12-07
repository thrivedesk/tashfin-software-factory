# An agent image for Tashfin's sandbox (docs/sandbox.md): the agent CLI, bun (the gate runs on it) and git.
# Add your project's toolchain below (a Rust toolchain, Python, browsers for end-to-end tests).
FROM node:24-bookworm-slim
RUN apt-get update -qq \
 && apt-get install -y -qq --no-install-recommends git ca-certificates procps \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g --no-fund --no-audit @anthropic-ai/claude-code bun
# Tashfin runs the container as your user id; give that user a writable home (the launcher sets HOME per run).
ENV HOME=/tmp
