#!/bin/bash
set -euo pipefail

# Usage: ./scripts/setup-agent.sh <agent-name> <client-id> <client-secret> <webhook-secret>
#
# Requires AGENTS_DOMAIN and SERVICE_NAME env vars (loaded from .env if present).
# Run from the linear-agents root directory.

AGENT_NAME="${1:?Usage: setup-agent.sh <agent-name> <client-id> <client-secret> <webhook-secret>}"
CLIENT_ID="${2:?Missing client-id}"
CLIENT_SECRET="${3:?Missing client-secret}"
WEBHOOK_SECRET="${4:?Missing webhook-secret}"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AGENTS_DIR="$ROOT_DIR/agents"
AGENT_DIR="$AGENTS_DIR/$AGENT_NAME"
ENV_FILE="$ROOT_DIR/.env"

# Load AGENTS_DOMAIN from .env if set there
if [ -f "$ENV_FILE" ]; then
  set -a; . "$ENV_FILE"; set +a
fi

AGENTS_DOMAIN="${AGENTS_DOMAIN:?AGENTS_DOMAIN must be set in .env or environment}"
SERVICE_NAME="${SERVICE_NAME:-linear-agents}"

echo "=== Setting up agent: $AGENT_NAME ==="

# 1. Create agent directory from template
if [ -d "$AGENT_DIR" ]; then
  echo "WARNING: $AGENT_DIR already exists. Skipping directory creation."
else
  echo "Creating agent directory..."
  cp -r "$AGENTS_DIR/template" "$AGENT_DIR"
  # Replace placeholders in agent.json and CLAUDE.md
  sed -i.bak "s/{{AGENT_NAME}}/$AGENT_NAME/g" "$AGENT_DIR/agent.json" && rm "$AGENT_DIR/agent.json.bak"
  sed -i.bak "s/{{CLIENT_ID}}/$CLIENT_ID/g" "$AGENT_DIR/agent.json" && rm "$AGENT_DIR/agent.json.bak"
  sed -i.bak "s/{{AGENT_NAME}}/$AGENT_NAME/g" "$AGENT_DIR/CLAUDE.md" && rm "$AGENT_DIR/CLAUDE.md.bak"
  echo "  Created: $AGENT_DIR"
fi

# 2. Add secrets to .env
ENV_KEY=$(echo "$AGENT_NAME" | tr '[:lower:]' '[:upper:]' | tr '-' '_')

if grep -q "${ENV_KEY}_AGENT_SECRET" "$ENV_FILE" 2>/dev/null; then
  echo "  ${ENV_KEY}_AGENT_SECRET already in .env"
else
  echo "${ENV_KEY}_AGENT_SECRET=$CLIENT_SECRET" >> "$ENV_FILE"
  echo "  Added ${ENV_KEY}_AGENT_SECRET to .env"
fi

# Append webhook secret to the comma-separated list
CURRENT_SECRETS=$(grep "^LINEAR_WEBHOOK_SECRETS=" "$ENV_FILE" | cut -d= -f2- || true)
if echo "$CURRENT_SECRETS" | grep -q "$WEBHOOK_SECRET"; then
  echo "  Webhook secret already in .env"
else
  # Strip leading comma if list was empty
  NEW_SECRETS=$(echo "${CURRENT_SECRETS},${WEBHOOK_SECRET}" | sed 's/^,//')
  if grep -q "^LINEAR_WEBHOOK_SECRETS=" "$ENV_FILE"; then
    sed -i.bak "s|^LINEAR_WEBHOOK_SECRETS=.*|LINEAR_WEBHOOK_SECRETS=${NEW_SECRETS}|" "$ENV_FILE" && rm "$ENV_FILE.bak"
  else
    echo "LINEAR_WEBHOOK_SECRETS=${WEBHOOK_SECRET}" >> "$ENV_FILE"
  fi
  echo "  Added webhook secret to .env"
fi

# 3. OAuth install
CALLBACK_URL_ENCODED=$(python3 -c "import urllib.parse;print(urllib.parse.quote('${AGENTS_DOMAIN}/oauth/callback', safe=''))")
OAUTH_URL="https://linear.app/oauth/authorize?client_id=${CLIENT_ID}&redirect_uri=${CALLBACK_URL_ENCODED}&response_type=code&scope=read%20write%20issues%3Acreate%20comments%3Acreate%20app%3Amentionable%20app%3Aassignable&actor=app&prompt=consent"

echo ""
echo "=== OAuth Install ==="
echo "Open this URL in your browser to install the agent:"
echo ""
echo "$OAUTH_URL"
echo ""

# Try to auto-open on macOS / Linux
if command -v open >/dev/null 2>&1; then
  open "$OAUTH_URL" || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$OAUTH_URL" || true
fi

read -p "Press Enter after you see 'installed successfully' in the browser..."

# 4. Get token and setup Linear MCP
echo "Setting up Linear MCP..."
TOKEN=$(python3 -c "import json;print(json.load(open('$ROOT_DIR/tokens.json'))['$CLIENT_ID']['access_token'])")

if [ -z "$TOKEN" ]; then
  echo "ERROR: Token not found. Did OAuth install complete?"
  exit 1
fi

cd "$AGENT_DIR"
claude mcp add linear-agent -s project -e LINEAR_API_KEY="$TOKEN" -- npx -y @hatcloud/linear-mcp
echo "  MCP configured"

# 5. Auto-approve MCP and set permissions
mkdir -p .claude
echo '{"enabledMcpjsonServers":["linear-agent"],"enableAllProjectMcpServers":true}' > .claude/settings.local.json

cat > .claude/settings.json << 'SETTINGSEOF'
{
  "permissions": {
    "allow": [
      "mcp__linear-agent__*"
    ],
    "deny": [
      "mcp__claude_ai_Linear__*"
    ]
  }
}
SETTINGSEOF
echo "  Permissions configured"

# 6. Restart systemd service if configured
cd "$ROOT_DIR"
if systemctl list-unit-files 2>/dev/null | grep -q "^${SERVICE_NAME}.service"; then
  sudo systemctl restart "$SERVICE_NAME"
  sleep 2
  echo "  Service $SERVICE_NAME restarted"
fi

echo ""
echo "=== Agent $AGENT_NAME setup complete ==="
echo ""
echo "Next steps:"
echo "  1. Edit $AGENT_DIR/CLAUDE.md — fill in Role, Workflow, Tools, Rules"
echo "  2. Edit $AGENT_DIR/agent.json — add agent-specific tools if needed"
echo "  3. Test: create a Linear issue and delegate to the agent"
echo ""
echo "Interactive test:"
echo "  cd $AGENT_DIR"
echo "  claude --model opus --allowedTools 'Read,Write,Bash,mcp__linear-agent__*' --max-turns 30"
