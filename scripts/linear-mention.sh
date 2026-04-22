#!/bin/bash
# Find a Linear user/agent by name and output the mention URL format.
# Usage: linear-mention.sh <search_name> [workspace]
# Requires: LINEAR_AGENT_TOKEN env var with an agent access token.
#           LINEAR_WORKSPACE env var OR pass workspace as second arg.
#
# Linear converts profile URLs to @mentions automatically.
# Example:
#   LINEAR_WORKSPACE=myco ./linear-mention.sh researcher
#   → URL: https://linear.app/myco/profiles/researcher

SEARCH="$1"
WORKSPACE="${2:-${LINEAR_WORKSPACE:-}}"

if [ -z "$SEARCH" ] || [ -z "$WORKSPACE" ]; then
  echo "Usage: linear-mention.sh <name> [workspace]" >&2
  echo "       workspace can also be set via LINEAR_WORKSPACE env var" >&2
  exit 1
fi

QUERY='{"query":"{ users { nodes { id name displayName email app } } }"}'

RESULT=$(curl -s https://api.linear.app/graphql \
  -H "Authorization: Bearer ${LINEAR_AGENT_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$QUERY")

echo "$RESULT" | python3 -c "
import sys, json
data = json.load(sys.stdin)
search = '${SEARCH}'.lower()
workspace = '${WORKSPACE}'
for user in data.get('data', {}).get('users', {}).get('nodes', []):
    name = (user.get('displayName') or user.get('name') or '').lower()
    if search in name:
        uid = user['id']
        # Output both formats - URL (for comments) and user tag (for descriptions)
        print(f'URL: https://linear.app/{workspace}/profiles/{name}')
        print(f'Tag: <user id=\"{uid}\">{name}</user>')
        print(f'ID: {uid}')
" 2>/dev/null
