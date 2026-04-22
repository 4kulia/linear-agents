const { getAgentTokenAsync } = require("./oauth.js");
const { AGENTS } = require("./agents.js");

async function graphql(agentName, query, variables) {
  const agent = AGENTS[agentName];
  if (!agent) throw new Error(`Unknown agent: ${agentName}`);

  const token = await getAgentTokenAsync(agent.clientId);
  if (!token) throw new Error(`No token for agent: ${agentName}`);

  const res = await fetch("https://api.linear.app/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  const json = await res.json();
  if (json.errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

async function sendActivity(agentName, sessionId, type, body) {
  return graphql(agentName, `
    mutation AgentActivityCreate($input: AgentActivityCreateInput!) {
      agentActivityCreate(input: $input) {
        success
      }
    }
  `, {
    input: {
      agentSessionId: sessionId,
      content: { type, body },
    },
  });
}

async function sendThought(agentName, sessionId, body) {
  return sendActivity(agentName, sessionId, "thought", body);
}

async function sendResponse(agentName, sessionId, body) {
  return sendActivity(agentName, sessionId, "response", body);
}

async function sendError(agentName, sessionId, body) {
  return sendActivity(agentName, sessionId, "error", body);
}

async function createSessionOnIssue(agentName, issueId) {
  const data = await graphql(agentName, `
    mutation AgentSessionCreateOnIssue($input: AgentSessionCreateOnIssue!) {
      agentSessionCreateOnIssue(input: $input) {
        success
        agentSession {
          id
        }
      }
    }
  `, {
    input: { issueId },
  });
  return data?.agentSessionCreateOnIssue?.agentSession?.id;
}

module.exports = { sendThought, sendResponse, sendError, createSessionOnIssue };
