#!/bin/bash
# Wrapper for Linear MCP that passes agent's OAuth token
# LINEAR_AGENT_TOKEN is set by agent-runner.js per agent
exec npx -y mcp-remote https://mcp.linear.app/mcp --header "Authorization: Bearer ${LINEAR_AGENT_TOKEN}"
