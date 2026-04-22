#!/bin/bash
set -euo pipefail

# One-time VM bootstrap for linear-agents.
#
# Required env:
#   REPO_URL      — URL of your linear-agents fork (e.g. https://github.com/you/linear-agents.git)
# Optional env:
#   SERVICE_USER  — linux user to run the service (default: current $USER)
#   SERVICE_NAME  — systemd unit name (default: linear-agents)
#   INSTALL_DIR   — where to clone (default: $HOME/linear-agents)

SERVICE_USER="${SERVICE_USER:-$USER}"
SERVICE_NAME="${SERVICE_NAME:-linear-agents}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/linear-agents}"
REPO_URL="${REPO_URL:?Set REPO_URL to your linear-agents git remote}"

echo "=== linear-agents VM setup ==="
echo "  user:    $SERVICE_USER"
echo "  dir:     $INSTALL_DIR"
echo "  service: $SERVICE_NAME"

# Node.js 22 LTS
echo "Installing Node.js 22..."
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# Caddy (auto HTTPS reverse proxy — optional, skip if you have your own)
echo "Installing Caddy..."
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update
sudo apt-get install -y caddy

# Claude Code CLI
echo "Installing Claude Code CLI..."
sudo npm install -g @anthropic-ai/claude-code

# Clone repo
if [ ! -d "$INSTALL_DIR" ]; then
  echo "Cloning repo..."
  git clone "$REPO_URL" "$INSTALL_DIR"
fi
cd "$INSTALL_DIR"
npm install

# Create .env if missing
if [ ! -f .env ]; then
  cp .env.example .env
  echo ">>> Edit $INSTALL_DIR/.env with your keys"
fi

# Systemd service
sudo tee "/etc/systemd/system/${SERVICE_NAME}.service" > /dev/null <<EOF
[Unit]
Description=linear-agents webhook server
After=network.target

[Service]
Type=simple
User=${SERVICE_USER}
WorkingDirectory=${INSTALL_DIR}
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
RestartSec=5
EnvironmentFile=${INSTALL_DIR}/.env

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload

echo ""
echo "=== VM setup complete ==="
echo "Next steps:"
echo "  1. Edit ${INSTALL_DIR}/.env — add AGENTS_DOMAIN and keys"
echo "  2. Configure Caddy (/etc/caddy/Caddyfile) with your domain pointing to localhost:3000"
echo "     \$AGENTS_DOMAIN {"
echo "         reverse_proxy localhost:3000"
echo "     }"
echo "  3. sudo systemctl restart caddy"
echo "  4. claude login                                    # authenticate Claude Code"
echo "  5. sudo systemctl enable --now ${SERVICE_NAME}"
echo "  6. ./scripts/setup-agent.sh <name> <client-id> <client-secret> <webhook-secret>"
