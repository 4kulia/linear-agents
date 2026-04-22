const { LinearClient } = require("@linear/sdk");
const { getAgentTokenAsync } = require("./oauth.js");
const { AGENTS } = require("./agents.js");

// Create a Linear client using the agent's OAuth token (auto-refreshes)
async function getClientForAgent(agentName) {
  const agent = AGENTS[agentName];
  if (!agent) throw new Error(`Unknown agent: ${agentName}`);

  const token = await getAgentTokenAsync(agent.clientId);
  if (!token) throw new Error(`No token for agent: ${agentName}. Install the agent first.`);

  return new LinearClient({ accessToken: token });
}

// Default client — uses first available agent token or API key
async function getDefaultClient() {
  // Try API key first
  if (process.env.LINEAR_API_KEY && !process.env.LINEAR_API_KEY.includes("xxxxx")) {
    return new LinearClient({ apiKey: process.env.LINEAR_API_KEY });
  }

  // Fall back to first available agent token (auto-refreshes if expired)
  for (const [name, config] of Object.entries(AGENTS)) {
    const token = await getAgentTokenAsync(config.clientId);
    if (token) return new LinearClient({ accessToken: token });
  }

  throw new Error("No Linear credentials available");
}

async function getIssueDetails(issueId, agentName) {
  const client = agentName ? await getClientForAgent(agentName) : await getDefaultClient();
  const issue = await client.issue(issueId);
  const state = await issue.state;
  const labels = await issue.labels();

  return {
    id: issue.id,
    identifier: issue.identifier,
    title: issue.title,
    description: issue.description,
    state: state ? { id: state.id, name: state.name } : null,
    labels: labels.nodes.map((l) => ({ id: l.id, name: l.name })),
    teamId: issue._team?.id,
  };
}

function hasLabel(issue, labelName) {
  return issue.labels?.some((l) => l.name === labelName);
}

async function addComment(issueId, body, agentName) {
  const client = agentName ? await getClientForAgent(agentName) : await getDefaultClient();
  return client.createComment({ issueId, body });
}

async function updateIssueState(issueId, stateName, teamId, agentName) {
  const client = agentName ? await getClientForAgent(agentName) : await getDefaultClient();
  const team = await client.team(teamId);
  const states = await team.states();
  const state = states.nodes.find((s) => s.name === stateName);
  if (!state) throw new Error(`State "${stateName}" not found`);
  return client.updateIssue(issueId, { stateId: state.id });
}

async function createSubIssue({ parentId, teamId, title, description, agentName }) {
  const client = agentName ? await getClientForAgent(agentName) : await getDefaultClient();
  return client.createIssue({ parentId, teamId, title, description });
}

// Walk parent chain to find root issue ID (for shared session support)
async function getRootIssueId(issueId, agentName) {
  const client = agentName ? await getClientForAgent(agentName) : await getDefaultClient();
  let currentId = issueId;
  const visited = new Set();
  while (true) {
    if (visited.has(currentId)) return currentId; // cycle guard
    visited.add(currentId);
    const issue = await client.issue(currentId);
    const parent = await issue.parent;
    if (!parent) return currentId;
    currentId = parent.id;
  }
}

module.exports = { getIssueDetails, hasLabel, addComment, updateIssueState, createSubIssue, getClientForAgent, getDefaultClient, getRootIssueId };
