const { runAgent, stopAgent } = require("./agent-runner.js");
const { getIssueDetails, hasLabel } = require("./linear-client.js");
const { getAgentByClientId, getAgentByName, AGENTS } = require("./agents.js");
const { sendThought, sendResponse, sendError, createSessionOnIssue } = require("./linear-activity.js");
const { getAgentToken } = require("./oauth.js");

// Map profile URL slugs to agent directory names
const PROFILE_TO_AGENT = {
  productowner: "product-owner",
  writer: "draft-writer",
  marketresearcher: "market-researcher",
  releasemanager: "release-manager",
  research: "research",
  productanalyst: "product-analyst",
};

// Build appUserId → agentKey lookup from tokens.json
// (populated lazily on first delegate change)
let APP_USER_TO_AGENT = null;
function getAppUserToAgent() {
  if (APP_USER_TO_AGENT) return APP_USER_TO_AGENT;
  try {
    const fs = require("fs");
    const path = require("path");
    const tokens = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "tokens.json"), "utf-8"));
    APP_USER_TO_AGENT = {};
    // We need appUserId which isn't in tokens.json directly
    // So we'll match by checking webhook data dynamically
    return APP_USER_TO_AGENT;
  } catch {
    APP_USER_TO_AGENT = {};
    return APP_USER_TO_AGENT;
  }
}

// Track recent AgentSessionEvents to avoid duplicate triggers
// Key: "agentKey:issueId", Value: timestamp
const recentSessions = new Map();
const SESSION_DEDUP_MS = 10000; // 10 seconds

function markSessionTriggered(agentKey, issueId) {
  recentSessions.set(`${agentKey}:${issueId}`, Date.now());
}

function wasRecentlyTriggered(agentKey, issueId) {
  const key = `${agentKey}:${issueId}`;
  const ts = recentSessions.get(key);
  if (!ts) return false;
  if (Date.now() - ts > SESSION_DEDUP_MS) {
    recentSessions.delete(key);
    return false;
  }
  return true;
}

// Track last known delegateId per issue to detect real changes
const lastDelegateByIssue = new Map();

function isDelegateChanged(issueId, newDelegateId) {
  const prev = lastDelegateByIssue.get(issueId);
  lastDelegateByIssue.set(issueId, newDelegateId);
  return prev !== undefined && prev !== newDelegateId;
}

// State machine: label/status → agent (for pipeline mode)
const ROUTES = [
  {
    match: (issue) => hasLabel(issue, "product-input") && issue.state?.name === "Triage",
    agent: "research",
    description: "Research Agent — market research and competitive analysis",
  },
];

async function routeWebhook({ action, type, data, logger }) {
  // Handle AgentSessionEvent — triggered by @mention or delegation
  if (type === "AgentSessionEvent") {
    return handleAgentSession({ action, data, logger });
  }

  // Handle Comment events — agent mentions in comments
  if (type === "Comment" && action === "create") {
    return handleCommentMention({ data, logger });
  }

  // Handle Issue events — delegate changes + pipeline mode
  if (type === "Issue") {
    return handleIssueEvent({ action, data, logger });
  }

  logger.info({ type }, "Skipping event type");
}

async function handleAgentSession({ action, data, logger }) {
  const body = data;

  if (action !== "created" && action !== "prompted") {
    logger.info({ action }, "Skipping agent session action");
    return;
  }

  // Handle stop signal
  const signal = body.agentActivity?.signal;
  if (signal === "stop") {
    const agentKey = getAgentByClientId(body.oauthClientId)?.key;
    const sessionId = body.agentSession?.id;
    logger.info({ agent: agentKey, sessionId }, "Stop signal received — killing agent");
    stopAgent(agentKey, body.agentSession?.issueId, logger);
    if (agentKey && sessionId) {
      try { await sendResponse(agentKey, sessionId, "Stopped by user request."); } catch (e) { /* ignore */ }
    }
    return;
  }

  const clientId = body.oauthClientId;
  const session = body.agentSession;
  const promptContext = body.promptContext || "";

  if (!session) {
    logger.error("No agentSession in webhook body");
    return;
  }

  const agent = getAgentByClientId(clientId);
  if (!agent) {
    logger.warn({ clientId }, "Unknown agent client ID");
    return;
  }

  const issue = session.issue;
  const sessionId = session.id;

  // Dedup: skip if already triggered by delegate change fallback
  if (wasRecentlyTriggered(agent.key, session.issueId)) {
    logger.info({ agent: agent.key, issue: issue?.identifier }, "Agent session — already running from delegate fallback, skipping");
    return;
  }

  markSessionTriggered(agent.key, session.issueId);
  // Update delegate cache so fallback knows the current state
  lastDelegateByIssue.set(session.issueId, body.appUserId);
  logger.info({ agent: agent.key, issue: issue?.identifier, sessionId }, "Agent session triggered");

  try {
    await sendThought(agent.key, sessionId, "Processing your request...");
    logger.info({ agent: agent.key, sessionId }, "Session acknowledged");
  } catch (err) {
    logger.error(err, "Failed to acknowledge session");
  }

  try {
    await runAgent({
      agent: agent.key,
      issueId: session.issueId,
      issueIdentifier: issue?.identifier || "unknown",
      issueTitle: issue?.title || "",
      issueDescription: issue?.description || "",
      promptContext,
      sessionId,
      logger,
    });
    await sendResponse(agent.key, sessionId, "Done");
    logger.info({ agent: agent.key, sessionId }, "Session completed");
  } catch (err) {
    try { await sendError(agent.key, sessionId, err.message || "Agent failed"); } catch (e) { /* ignore */ }
  }
}

async function handleCommentMention({ data, logger }) {
  const body = data.body || "";
  const issueId = data.issueId;
  const issue = data.issue;

  const authorUrl = data.user?.url || "";
  const authorSlug = authorUrl.match(/\/profiles\/([a-z]+)$/)?.[1];

  // Match any Linear workspace profile URL — extracts the agent's profile slug.
  const mentionPattern = /https:\/\/linear\.app\/[a-z0-9-]+\/profiles\/([a-z]+)/g;
  const mentions = [...body.matchAll(mentionPattern)].map((m) => m[1]);
  if (mentions.length === 0) return;

  const agentsToTrigger = mentions
    .filter((slug) => slug !== authorSlug)
    .map((slug) => PROFILE_TO_AGENT[slug])
    .filter(Boolean)
    .filter((key) => AGENTS[key]);

  const unique = [...new Set(agentsToTrigger)];

  for (const agentKey of unique) {
    logger.info({ agent: agentKey, issue: issue?.identifier, commentBy: data.user?.name }, "Comment mention triggered agent");
    try {
      const issueDetails = await getIssueDetails(issueId);
      await runAgent({
        agent: agentKey,
        issueId,
        issueIdentifier: issueDetails.identifier,
        issueTitle: issueDetails.title,
        issueDescription: issueDetails.description,
        promptContext: body,
        logger,
      });
    } catch (err) {
      logger.error(err, `Failed to run agent ${agentKey} from comment mention`);
    }
  }
}

async function handleIssueEvent({ action, data, logger }) {
  if (action !== "create" && action !== "update") {
    logger.info({ action }, "Skipping action");
    return;
  }

  // Check for delegate change — fallback trigger for re-delegation
  if (action === "update" && data.delegateId) {
    const issueId = data.id;
    const newDelegateId = data.delegateId;

    // Only proceed if delegate actually changed (not just other fields updated)
    if (!isDelegateChanged(issueId, newDelegateId)) {
      return; // Delegate didn't change — skip
    }

    const delegateUrl = data.delegate?.url || "";
    const delegateSlug = delegateUrl.match(/\/profiles\/([a-z]+)$/)?.[1];
    const agentKey = delegateSlug ? PROFILE_TO_AGENT[delegateSlug] : null;

    if (agentKey && AGENTS[agentKey]) {
      const identifier = data.identifier;
      const delegateName = data.delegate?.name;

      // Wait for AgentSessionEvent to arrive first — if it does, skip
      setTimeout(async () => {
        if (wasRecentlyTriggered(agentKey, issueId)) {
          return; // Already triggered by AgentSessionEvent or another delegate webhook
        }

        // Mark as triggered to prevent duplicate fallbacks from multiple webhooks
        markSessionTriggered(agentKey, issueId);
        logger.info({ agent: agentKey, issue: identifier, delegateName }, "Delegate change — no AgentSessionEvent, triggering agent directly");

        let sessionId = null;
        try {
          // Create agent session so it appears in Linear UI
          sessionId = await createSessionOnIssue(agentKey, issueId);
          if (sessionId) {
            await sendThought(agentKey, sessionId, "Processing your request...");
            logger.info({ agent: agentKey, sessionId }, "Created fallback session");
          }
        } catch (err) {
          logger.warn(err, "Failed to create fallback session (non-fatal)");
        }

        try {
          const issueDetails = await getIssueDetails(issueId, agentKey);
          await runAgent({
            agent: agentKey,
            issueId,
            issueIdentifier: issueDetails.identifier,
            issueTitle: issueDetails.title,
            issueDescription: issueDetails.description,
            promptContext: `You were delegated this issue. Check comments for context and instructions.`,
            sessionId,
            logger,
          });
          if (sessionId) {
            await sendResponse(agentKey, sessionId, "Done");
          }
        } catch (err) {
          if (sessionId) {
            try { await sendError(agentKey, sessionId, err.message || "Agent failed"); } catch (e) { /* ignore */ }
          }
          logger.error(err, `Failed to run agent ${agentKey} from delegate change`);
        }
      }, 5000);
    }
  }

  // Pipeline mode (label/status matching)
  let issue;
  try {
    issue = await getIssueDetails(data.id);
  } catch (err) {
    logger.error(err, "Failed to get issue details");
    return;
  }

  const route = ROUTES.find((r) => r.match(issue));
  if (!route) {
    return;
  }

  logger.info({ agent: route.agent, issue: issue.identifier }, `Dispatching to ${route.description}`);
  await runAgent({
    agent: route.agent,
    issueId: issue.id,
    issueIdentifier: issue.identifier,
    issueTitle: issue.title,
    issueDescription: issue.description,
    logger,
  });
}

module.exports = { routeWebhook };
