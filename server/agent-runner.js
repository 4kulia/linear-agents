const { spawn } = require("child_process");
const { readFile } = require("fs/promises");
const path = require("path");
const fs = require("fs");
const { addComment, getRootIssueId } = require("./linear-client.js");
const { getClaudeSessionId, saveClaudeSessionId, acquireSessionLock, releaseSessionLock } = require("./session-store.js");
const { getAgentToken } = require("./oauth.js");
const { AGENTS } = require("./agents.js");
const { buildRegistry, getInjectionForAgent } = require("./agent-registry.js");

const AGENTS_DIR = path.join(__dirname, "..", "agents");
const LOGS_DIR = path.join(__dirname, "..", "logs");
const SCRIPTS_DIR = path.join(__dirname, "..", "scripts");

// Track running processes: key = "agent:issueId" → child process
const runningProcesses = new Map();

function stopAgent(agentKey, issueId, logger) {
  const key = `${agentKey}:${issueId}`;
  const proc = runningProcesses.get(key);
  if (proc) {
    logger.info({ agent: agentKey, issueId, pid: proc.pid }, "Killing agent process");
    proc.kill("SIGTERM");
    runningProcesses.delete(key);
  } else {
    logger.info({ agent: agentKey, issueId }, "No running process found to stop");
  }
}

function loadAgentConfig(agentDir) {
  const configPath = path.join(agentDir, "agent.json");
  try {
    return JSON.parse(fs.readFileSync(configPath, "utf-8"));
  } catch {
    return { tools: ["Read", "Write", "Bash"], maxTurns: 25 };
  }
}

// Write per-agent MCP config with the agent's own OAuth token + custom MCP servers
function setupAgentMcp(agentDir, config, agentToken) {
  const tools = config.tools || [];
  const hasLinearMcp = tools.some((t) => t.includes("linear-agent"));

  const mcpServers = {};

  // Linear MCP with agent's own token
  if (hasLinearMcp && agentToken) {
    mcpServers["linear-agent"] = {
      command: "npx",
      args: ["-y", "@hatcloud/linear-mcp"],
      env: { LINEAR_API_KEY: agentToken },
    };
  }

  // Additional MCP servers from agent.json "mcp" field
  if (config.mcp) {
    for (const [name, serverConfig] of Object.entries(config.mcp)) {
      mcpServers[name] = {
        command: serverConfig.command,
        args: serverConfig.args || [],
        env: {
          ...serverConfig.env,
          // Inject secrets from process.env (e.g., GITLAB_PERSONAL_ACCESS_TOKEN)
          ...Object.fromEntries(
            Object.keys(serverConfig.env || {})
              .filter((k) => !serverConfig.env[k] || serverConfig.env[k] === "")
              .map((k) => [k, process.env[k]])
              .filter(([, v]) => v)
          ),
          // Always pass secrets that exist in process.env for known MCP servers
          ...(name === "gitlab" && process.env.GITLAB_PERSONAL_ACCESS_TOKEN
            ? { GITLAB_PERSONAL_ACCESS_TOKEN: process.env.GITLAB_PERSONAL_ACCESS_TOKEN, GITLAB_API_URL: process.env.GITLAB_API_URL || "https://gitlab.com/api/v4" }
            : {}),
          ...(name === "github" && process.env.GITHUB_PAT
            ? { GITHUB_PERSONAL_ACCESS_TOKEN: process.env.GITHUB_PAT }
            : {}),
        },
      };
    }
  }

  const projectConfig = { mcpServers };
  fs.writeFileSync(path.join(agentDir, ".mcp.json"), JSON.stringify(projectConfig, null, 2));

  // Write .claude/settings.json with permissions
  const claudeDir = path.join(agentDir, ".claude");
  if (!fs.existsSync(claudeDir)) {
    fs.mkdirSync(claudeDir, { recursive: true });
  }

  const mcpTools = tools.filter((t) => t.startsWith("mcp__"));
  const baseTools = tools.filter((t) => !t.startsWith("mcp__"));
  const settings = {
    permissions: {
      allow: [...baseTools, ...mcpTools],
    },
  };

  fs.writeFileSync(path.join(claudeDir, "settings.json"), JSON.stringify(settings, null, 2));
}

async function runAgent({ agent, issueId, issueIdentifier, issueTitle, issueDescription, promptContext, sessionId, logger }) {
  const agentDir = path.join(AGENTS_DIR, agent);
  const config = loadAgentConfig(agentDir);
  const claudeMd = await readFile(path.join(agentDir, "CLAUDE.md"), "utf-8");

  // Inject the shared Agent Communication Protocol into every new session.
  // This is the canonical ruleset all agents must follow (Linear tools,
  // statuses, mentions, delegation, knowledge management). Individual
  // CLAUDE.md files extend this with role-specific behavior only.
  let sharedProtocol = "";
  try {
    sharedProtocol = await readFile(path.join(AGENTS_DIR, "shared", "COMMUNICATION.md"), "utf-8");
  } catch (err) {
    logger.warn({ err: err.message }, "Failed to read shared/COMMUNICATION.md");
  }

  // Build agent registry injection (uses cached UUIDs, fast)
  let registryInjection = "";
  try {
    const registry = await buildRegistry(logger);
    registryInjection = getInjectionForAgent(registry, agent);
  } catch (err) {
    logger.warn({ err: err.message }, "Failed to build agent registry injection");
  }

  // Get agent's OAuth token for Linear MCP
  const agentConfig = AGENTS[agent];
  const agentToken = agentConfig ? getAgentToken(agentConfig.clientId) : null;

  // Setup MCP servers (Linear with agent token + any custom servers from agent.json)
  const hasMcpTools = config.tools.some((t) => t.startsWith("mcp__"));
  if (hasMcpTools) {
    setupAgentMcp(agentDir, config, agentToken);
    logger.info({ agent }, "MCP configured");
  }

  // Resolve root issue — always lock on root to prevent race conditions
  // between coordinator and worker modes on the same hierarchy
  let rootIssueId = issueId;
  try {
    rootIssueId = await getRootIssueId(issueId, agent);
  } catch (err) {
    logger.warn({ agent, issue: issueIdentifier, err: err.message }, "Failed to resolve root issue, using current issue ID");
  }

  // Always lock on root issue — serializes all work within a parent-child hierarchy
  const sessionLockKey = `${agent}:${rootIssueId}`;
  let lockAcquired = false;
  try {
    await acquireSessionLock(sessionLockKey, logger);
    lockAcquired = true;

    // Decide coordinator vs worker INSIDE the lock to avoid TOCTOU race
    let sessionIssueId = issueId;
    if (rootIssueId !== issueId && getClaudeSessionId(agent, rootIssueId)) {
      sessionIssueId = rootIssueId;
      logger.info({ agent, issue: issueIdentifier, rootIssueId }, "Coordinator mode: resuming root issue session");
    } else if (rootIssueId !== issueId) {
      logger.info({ agent, issue: issueIdentifier, rootIssueId }, "Worker mode: using own session (no existing root session)");
    }

    return await _runAgentInner({ agent, issueId, sessionIssueId, issueIdentifier, issueTitle, issueDescription, promptContext, sessionId, logger, agentDir, config, claudeMd, agentToken, registryInjection, sharedProtocol });
  } finally {
    if (lockAcquired) releaseSessionLock(sessionLockKey, logger);
  }
}

async function _runAgentInner({ agent, issueId, sessionIssueId, issueIdentifier, issueTitle, issueDescription, promptContext, sessionId, logger, agentDir, config, claudeMd, agentToken, registryInjection, sharedProtocol }) {
  // Check for existing Claude Code session using root issue ID
  const existingSessionId = getClaudeSessionId(agent, sessionIssueId);

  let prompt;
  let args;

  if (existingSessionId) {
    logger.info({ agent, issue: issueIdentifier, claudeSession: existingSessionId }, "Resuming existing session");

    const subIssueContext = sessionIssueId !== issueId
      ? `\n\nNote: You are being triggered from sub-issue ${issueIdentifier} ("${issueTitle}"). Your session is shared across the parent issue and all sub-issues.`
      : "";

    prompt = promptContext
      ? `New request on issue ${issueIdentifier}:${subIssueContext}\n\n${promptContext}\n\nIMPORTANT: Execute your full workflow. Use Linear MCP tools to take actions directly. Return a brief summary when done.`
      : `Continue working on issue ${issueIdentifier}. Check comments for updates.${subIssueContext}\n\nIMPORTANT: Execute your full workflow. Use Linear MCP tools to take actions directly. Return a brief summary when done.`;

    args = [
      "--resume", existingSessionId,
      "-p", prompt,
      "--model", config.model || "opus",
      "--allowedTools", config.tools.join(","),
      "--output-format", "json",
      "--max-turns", String(config.maxTurns || 25),
    ];
  } else {
    logger.info({ agent, issue: issueIdentifier }, "Starting new session");

    prompt = `${claudeMd}

${sharedProtocol ? `---\n\n${sharedProtocol}\n` : ""}
${registryInjection ? `---\n\n${registryInjection}\n` : ""}
---
Issue: ${issueIdentifier}
Title: ${issueTitle}

Description:
${issueDescription || "No description provided."}

${promptContext ? `Context from Linear:\n${promptContext}\n` : ""}

IMPORTANT: Execute your full workflow as described in your instructions above.
Use your Linear MCP tools (create_issue, create_comment, update_issue, etc.) to take actions directly.
Do NOT just return text — actually create issues, post comments, and mention other agents as instructed.
When you are done with all actions, return a brief summary of what you did.
`;

    args = [
      "-p", prompt,
      "--model", config.model || "opus",
      "--allowedTools", config.tools.join(","),
      "--output-format", "json",
      "--max-turns", String(config.maxTurns || 25),
    ];
  }

  const startTime = Date.now();
  logger.info({ agent, issue: issueIdentifier }, "Starting agent");

  // Pass agent's Linear token via env for MCP
  const env = {
    ...process.env,
    HOME: process.env.HOME,
  };
  if (agentToken) {
    env.LINEAR_AGENT_TOKEN = agentToken;
    env.LINEAR_API_KEY = agentToken; // Used by @hatcloud/linear-mcp
  }

  return new Promise((resolve, reject) => {
    const proc = spawn("claude", args, {
      cwd: agentDir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    // Track running process for stop signal support
    const processKey = `${agent}:${issueId}`;
    runningProcesses.set(processKey, proc);

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk) => { stdout += chunk; });
    proc.stderr.on("data", (chunk) => { stderr += chunk; });

    proc.on("close", async (code) => {
      runningProcesses.delete(processKey);
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);

      let resultText = "";
      let claudeSessionId = null;
      let hitMaxTurns = false;
      try {
        const output = JSON.parse(stdout);
        resultText = output.result || output.content || "";
        claudeSessionId = output.session_id || output.sessionId;
        hitMaxTurns = output.subtype === "error_max_turns";
      } catch {
        resultText = stdout;
      }

      if (claudeSessionId) {
        saveClaudeSessionId(agent, sessionIssueId, claudeSessionId);
        logger.info({ agent, issue: issueIdentifier, sessionIssueId, claudeSession: claudeSessionId }, "Session saved for resume");
      }

      const logEntry = {
        timestamp: new Date().toISOString(),
        agent,
        issue: issueIdentifier,
        resumed: !!existingSessionId,
        exitCode: code,
        durationSec: parseFloat(duration),
        resultPreview: String(resultText).slice(0, 500),
        stderr: stderr.slice(0, 2000),
      };

      const logFile = path.join(LOGS_DIR, `${new Date().toISOString().slice(0, 10)}.jsonl`);
      fs.appendFileSync(logFile, JSON.stringify(logEntry) + "\n");

      if (code === 0 && hitMaxTurns) {
        logger.warn({ agent, issue: issueIdentifier, duration: `${duration}s` }, "Agent hit max turns limit");

        try {
          await addComment(issueId, `⚠️ ${agent} hit the turn limit and couldn't finish. The session is saved — re-mention to continue.`, agent);
        } catch (e) {
          // ignore
        }

        resolve(resultText || "max_turns reached");
      } else if (code === 0 && resultText) {
        logger.info({ agent, issue: issueIdentifier, duration: `${duration}s`, resumed: !!existingSessionId }, "Agent completed");

        try {
          await addComment(issueId, String(resultText), agent);
          logger.info({ agent, issue: issueIdentifier }, "Comment posted to Linear");
        } catch (err) {
          logger.error(err, "Failed to post comment to Linear");
        }

        resolve(resultText);
      } else {
        const errorMsg = `Agent ${agent} failed (exit code ${code}): ${stderr.slice(0, 200)}`;
        logger.error({ agent, issue: issueIdentifier, code }, errorMsg);

        try {
          await addComment(issueId, `⚠️ ${agent} encountered an error:\n\`\`\`\n${stderr.slice(0, 500) || "Unknown error"}\n\`\`\``, agent);
        } catch (e) {
          // ignore
        }

        reject(new Error(errorMsg));
      }
    });
  });
}

module.exports = { runAgent, stopAgent };
