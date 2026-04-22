const fs = require("fs");
const path = require("path");

const AGENTS_DIR = path.join(__dirname, "..", "agents");

// Auto-discover agents from agents/*/agent.json
function discoverAgents() {
  const agents = {};
  const dirs = fs.readdirSync(AGENTS_DIR, { withFileTypes: true });

  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;

    const configPath = path.join(AGENTS_DIR, dir.name, "agent.json");
    if (!fs.existsSync(configPath)) continue;

    try {
      const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      if (!config.linear?.clientId) continue;

      agents[dir.name] = {
        name: config.name || dir.name,
        clientId: config.linear.clientId,
      };
    } catch {
      // skip invalid configs
    }
  }

  return agents;
}

const AGENTS = discoverAgents();

// Reverse lookup: clientId → agent key
const CLIENT_TO_AGENT = {};
for (const [key, config] of Object.entries(AGENTS)) {
  CLIENT_TO_AGENT[config.clientId] = key;
}

function getAgentByClientId(clientId) {
  const key = CLIENT_TO_AGENT[clientId];
  return key ? { key, ...AGENTS[key] } : null;
}

function getAgentByName(key) {
  return AGENTS[key] ? { key, ...AGENTS[key] } : null;
}

function listAgents() {
  return Object.entries(AGENTS).map(([key, config]) => ({
    key,
    displayName: config.name,
  }));
}

module.exports = { AGENTS, getAgentByClientId, getAgentByName, listAgents };
