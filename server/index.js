const Fastify = require("fastify");
const crypto = require("crypto");
const { routeWebhook } = require("./router.js");
const { exchangeCode, saveTokens, loadTokens } = require("./oauth.js");
const { getAgentByClientId } = require("./agents.js");
const { setupRegistry } = require("./agent-registry.js");

const app = Fastify({ logger: true });

// OAuth callback — exchanges code for token after app install
app.get("/oauth/callback", async (request, reply) => {
  const { code, state } = request.query;

  if (!code) {
    return reply.code(400).send({ error: "Missing authorization code" });
  }

  // Try each agent's credentials to find which one this callback is for
  const agents = require("./agents.js").AGENTS;
  let installed = false;

  for (const [name, config] of Object.entries(agents)) {
    // Secret from env: RESEARCH_AGENT_SECRET, ANALYST_AGENT_SECRET, etc.
    const secretEnvKey = `${name.toUpperCase().replace(/-/g, '_')}_AGENT_SECRET`;
    const clientSecret = process.env[secretEnvKey];
    if (!clientSecret) continue;

    try {
      const tokenData = await exchangeCode(
        code,
        config.clientId,
        clientSecret,
        `${process.env.AGENTS_DOMAIN}/oauth/callback`
      );

      const tokens = loadTokens();
      tokens[config.clientId] = {
        ...tokenData,
        agentName: name,
        installedAt: new Date().toISOString(),
      };
      saveTokens(tokens);

      app.log.info({ agent: name }, "Agent installed successfully");
      installed = true;
      return reply.code(200).send(`✅ ${config.name} installed successfully!`);
    } catch (err) {
      // This agent's credentials didn't match, try next
      continue;
    }
  }

  if (!installed) {
    return reply.code(400).send("Failed to exchange code for any agent");
  }
});

// Webhook endpoint
app.post("/webhook", async (request, reply) => {
  const signature = request.headers["linear-signature"];
  const body = JSON.stringify(request.body);

  // Each Linear OAuth app has its own webhook signing secret
  // Try all secrets to find a match
  const webhookSecrets = (process.env.LINEAR_WEBHOOK_SECRETS || process.env.LINEAR_WEBHOOK_SECRET || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (webhookSecrets.length > 0) {
    const valid = webhookSecrets.some((secret) => {
      const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
      return signature === expected;
    });

    if (!valid) {
      app.log.warn("Invalid webhook signature");
      return reply.code(401).send({ error: "Invalid signature" });
    }
  }

  const { action, type, data } = request.body;
  app.log.info({ action, type, id: data?.id }, "Webhook received");
  app.log.info({ body: JSON.stringify(request.body).slice(0, 3000) }, "Webhook body");

  // Respond immediately, process async
  reply.code(200).send({ ok: true });

  try {
    // For AgentSessionEvent, pass full body as data (fields are at top level)
    const routeData = type === "AgentSessionEvent" ? request.body : data;
    await routeWebhook({ action, type, data: routeData, logger: app.log });
  } catch (err) {
    app.log.error(err, "Failed to process webhook");
  }
});

app.get("/health", async () => ({ status: "ok" }));

const port = parseInt(process.env.PORT || "3000");
app.listen({ port, host: "0.0.0.0" }, async (err) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
  try {
    await setupRegistry(app.log);
  } catch (e) {
    app.log.warn({ err: e.message }, "Failed to build agent registry on startup");
  }
});
