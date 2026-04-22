const fs = require("fs");
const path = require("path");

const SESSIONS_FILE = path.join(__dirname, "..", "sessions.json");

function loadSessions() {
  try {
    return JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf-8"));
  } catch {
    return {};
  }
}

function saveSessions(sessions) {
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
}

// Key: agentName + issueId
function getSessionKey(agentName, issueId) {
  return `${agentName}:${issueId}`;
}

function getClaudeSessionId(agentName, issueId) {
  const sessions = loadSessions();
  return sessions[getSessionKey(agentName, issueId)]?.claudeSessionId || null;
}

function saveClaudeSessionId(agentName, issueId, claudeSessionId) {
  const sessions = loadSessions();
  sessions[getSessionKey(agentName, issueId)] = {
    claudeSessionId,
    updatedAt: new Date().toISOString(),
  };
  saveSessions(sessions);
}

// Async mutex per session key — prevents concurrent access to the same Claude Code session
const SESSION_LOCK_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const locks = new Map(); // sessionKey → { locked, waiters: [{ resolve, timer }] }

async function acquireSessionLock(sessionKey, logger) {
  if (!locks.has(sessionKey)) {
    locks.set(sessionKey, { locked: false, waiters: [] });
  }
  const lock = locks.get(sessionKey);
  if (!lock.locked) {
    lock.locked = true;
    if (logger) logger.info({ sessionKey }, "Session lock acquired");
    return;
  }
  if (logger) logger.info({ sessionKey, queueSize: lock.waiters.length }, "Session locked, queuing...");
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      // Remove from waiters on timeout
      const idx = lock.waiters.findIndex((w) => w.resolve === resolve);
      if (idx !== -1) lock.waiters.splice(idx, 1);
      reject(new Error(`Session lock timeout after ${SESSION_LOCK_TIMEOUT_MS / 60000}min for ${sessionKey}`));
    }, SESSION_LOCK_TIMEOUT_MS);
    lock.waiters.push({ resolve, timer });
  });
  if (logger) logger.info({ sessionKey }, "Session lock acquired (from queue)");
}

function releaseSessionLock(sessionKey, logger) {
  const lock = locks.get(sessionKey);
  if (!lock) return;
  if (lock.waiters.length > 0) {
    const next = lock.waiters.shift();
    clearTimeout(next.timer);
    next.resolve();
    if (logger) logger.info({ sessionKey, remaining: lock.waiters.length }, "Session lock passed to next in queue");
  } else {
    locks.delete(sessionKey);
    if (logger) logger.info({ sessionKey }, "Session lock released");
  }
}

module.exports = { getClaudeSessionId, saveClaudeSessionId, acquireSessionLock, releaseSessionLock };
