<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

<!-- nx configuration end-->

# GitNexus (local code-graph index)

See the `gitnexus-workflow` skill for exact commands. In short: the repo has a
local GitNexus index (`.gitnexus/`, gitignored, machine-specific). Keep it fresh
with `gitnexus analyze --index-only` before relying on it — it's anchored to
whatever commit it last indexed.

- Before touching an unfamiliar area: `gitnexus query "<concept>"` or
  `gitnexus context <symbol>` instead of reading file by file.
- Before changing a widely-used symbol: `gitnexus impact <symbol>` to see what
  depends on it.
- **Standard step before opening any PR**: run
  `gitnexus detect-changes --scope compare --base-ref main` and
  `gitnexus check --cycles`, and summarize what they found in the PR description
  (which symbols/flows the change actually touched, not just the raw diff).
