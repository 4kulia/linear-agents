#!/usr/bin/env python3
"""Patch @hatcloud/linear-mcp to add parentId to create_issue schema.

The upstream package doesn't declare parentId in the tool inputSchema
for create_issue, so Claude Code silently drops it.

This script is idempotent — safe to run multiple times.
"""
import glob
import os
import sys

# Search common npx cache locations — expand via ~ so it works for any user.
candidates = [
    os.path.expanduser("~/.npm/_npx/*/node_modules/@hatcloud/linear-mcp/dist/server.js"),
    os.path.expanduser("~/.cache/npm/_npx/*/node_modules/@hatcloud/linear-mcp/dist/server.js"),
]
files = [f for pattern in candidates for f in glob.glob(pattern)]
if not files:
    print("No linear-mcp server.js found")
    sys.exit(0)

for filepath in files:
    with open(filepath) as f:
        content = f.read()

    # Split to isolate create_issue schema only
    parts = content.split('name: "create_issue"')
    if len(parts) < 2:
        print(f"create_issue not found in {filepath}")
        continue

    create_section = parts[1].split('name: "create_comment"')[0]

    # Check if BOTH patches are applied
    schema_patched = '"Parent issue UUID to create as sub-issue"' in create_section
    create_func = content.split('async function createIssue')[1].split('const data = await')[0] if 'async function createIssue' in content else ''
    func_patched = 'input.parentId = args.parentId' in create_func and 'input.delegateId = args.delegateId' in create_func

    if schema_patched and func_patched:
        print(f"Already fully patched: {filepath}")
        continue

    # Target: insert parentId after priority in create_issue inputSchema
    target = '''priority: {
            type: "number",
            description: "Priority: 0=None, 1=Urgent, 2=High, 3=Normal, 4=Low"
          }
        },
        required: ["teamId", "title"]'''

    replacement = '''priority: {
            type: "number",
            description: "Priority: 0=None, 1=Urgent, 2=High, 3=Normal, 4=Low"
          },
          parentId: {
            type: "string",
            description: "Parent issue UUID to create as sub-issue"
          },
          delegateId: {
            type: "string",
            description: "Agent/bot user UUID to delegate to (use instead of assignee for bot users)"
          }
        },
        required: ["teamId", "title"]'''

    # Only replace the FIRST occurrence (in create_issue, not update_issue)
    idx = content.find('name: "create_issue"')
    before = content[:idx]
    after = content[idx:]

    if not schema_patched:
        if target not in after:
            print(f"Schema target pattern not found after create_issue in {filepath}")
            continue
        after = after.replace(target, replacement, 1)
        content = before + after

    # PATCH 2: Add parentId handling to createIssue function body
    func_target = '''if (args.priority !== void 0) {
    input.priority = args.priority;
  }
  const data = await graphql2('''

    func_replacement = '''if (args.priority !== void 0) {
    input.priority = args.priority;
  }
  if (args.parentId !== void 0) {
    input.parentId = args.parentId;
  }
  if (args.delegateId !== void 0) {
    input.delegateId = args.delegateId;
  }
  const data = await graphql2('''

    if not func_patched:
        if func_target in content:
            content = content.replace(func_target, func_replacement, 1)
            print(f"Patched: {filepath} (schema={'kept' if schema_patched else 'added'}, function=added)")
        else:
            print(f"Function target not found in {filepath}")
    else:
        print(f"Patched schema only: {filepath}")

    with open(filepath, "w") as f:
        f.write(content)
