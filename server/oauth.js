const fs = require("fs");
const path = require("path");

const TOKENS_FILE = path.join(__dirname, "..", "tokens.json");
const ENV_FILE = path.join(__dirname, "..", ".env");

// Load saved tokens
function loadTokens() {
  try {
    return JSON.parse(fs.readFileSync(TOKENS_FILE, "utf-8"));
  } catch {
    return {};
  }
}

// Save tokens
function saveTokens(tokens) {
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
}

// Load .env value
function getEnvValue(key) {
  try {
    const lines = fs.readFileSync(ENV_FILE, "utf-8").split("\n");
    for (const line of lines) {
      if (line.startsWith(key + "=")) {
        return line.split("=").slice(1).join("=").trim();
      }
    }
  } catch {}
  return process.env[key];
}

// Get client secret for an agent by name
function getClientSecret(agentName) {
  const envKey = agentName.toUpperCase().replace(/-/g, "_") + "_AGENT_SECRET";
  return getEnvValue(envKey);
}

// Refresh an expired token
async function refreshToken(clientId, refreshTokenStr, clientSecret) {
  const res = await fetch("https://api.linear.app/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshTokenStr,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Token refresh failed: ${err}`);
  }

  return res.json();
}

// Exchange authorization code for access token
async function exchangeCode(code, clientId, clientSecret, redirectUri) {
  const res = await fetch("https://api.linear.app/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OAuth token exchange failed: ${err}`);
  }

  return res.json();
}

// Get token for an agent by client ID — auto-refreshes if expired
async function getAgentTokenAsync(clientId) {
  const tokens = loadTokens();
  const info = tokens[clientId];
  if (!info) return null;

  // Check if token is expired (refresh 5 min before expiry)
  const installedAt = new Date(info.installedAt || 0).getTime();
  const expiresIn = (info.expires_in || 86400) * 1000;
  const expiresAt = installedAt + expiresIn - 300000; // 5 min buffer

  if (Date.now() < expiresAt) {
    return info.access_token;
  }

  // Token expired — refresh it
  const agentName = info.agentName;
  const refreshTokenStr = info.refresh_token;
  if (!refreshTokenStr || !agentName) {
    console.warn(`[oauth] No refresh token for ${agentName || clientId}`);
    return info.access_token; // return stale token, let it fail
  }

  const clientSecret = getClientSecret(agentName);
  if (!clientSecret) {
    console.warn(`[oauth] No client secret for ${agentName}`);
    return info.access_token;
  }

  try {
    console.log(`[oauth] Refreshing token for ${agentName}...`);
    const newToken = await refreshToken(clientId, refreshTokenStr, clientSecret);
    tokens[clientId] = {
      ...newToken,
      agentName,
      installedAt: new Date().toISOString(),
    };
    saveTokens(tokens);
    // Also update .mcp.json for this agent
    updateAgentMcpToken(agentName, newToken.access_token);
    console.log(`[oauth] Token refreshed for ${agentName}`);
    return newToken.access_token;
  } catch (err) {
    console.error(`[oauth] Failed to refresh token for ${agentName}: ${err.message}`);
    return info.access_token; // return stale token
  }
}

// Update .mcp.json with new token for an agent
function updateAgentMcpToken(agentName, newToken) {
  const AGENTS_DIR = path.join(__dirname, "..", "agents");
  const mcpPath = path.join(AGENTS_DIR, agentName, ".mcp.json");
  try {
    if (!fs.existsSync(mcpPath)) return;
    const mcp = JSON.parse(fs.readFileSync(mcpPath, "utf-8"));
    if (mcp.mcpServers?.["linear-agent"]?.env?.LINEAR_API_KEY) {
      mcp.mcpServers["linear-agent"].env.LINEAR_API_KEY = newToken;
      fs.writeFileSync(mcpPath, JSON.stringify(mcp, null, 2));
      console.log(`[oauth] Updated .mcp.json for ${agentName}`);
    }
  } catch (err) {
    console.warn(`[oauth] Failed to update .mcp.json for ${agentName}: ${err.message}`);
  }
}

// Sync version (for backward compat) — does NOT auto-refresh
function getAgentToken(clientId) {
  const tokens = loadTokens();
  return tokens[clientId]?.access_token;
}

module.exports = { exchangeCode, loadTokens, saveTokens, getAgentToken, getAgentTokenAsync };
