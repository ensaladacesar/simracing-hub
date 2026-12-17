---
name: gitnexus-workflow
description: "Use GitNexus's local code-graph index to explore simracing-hub before changing unfamiliar code, check blast radius before editing a widely-used symbol, and summarize impact before opening a PR. USE WHEN: starting work on an issue from docs/ai-engineer/plan.md, about to modify a symbol other code depends on, or about to open/describe a pull request. ALSO USE WHEN a query returns stale results after switching branches or making a lot of changes (index needs a refresh)."
---

# GitNexus workflow

GitNexus keeps a local knowledge graph of this repo (symbols, calls,
dependencies, execution "flows") in `.gitnexus/` (gitignored, machine-specific,
never committed). It answers structural questions faster and more reliably than
reading files one by one or grepping.

Full-text/BM25 search was disabled on this machine (the `fts` extension needs
network access once) — `query`/`context`/`impact`/`trace` still work without it.

## Keep the index fresh

The index is anchored to the commit it last indexed. Before relying on it for
anything that matters (impact analysis, pre-PR summary), refresh it:

```bash
npx gitnexus analyze --index-only
```

`gitnexus status` shows whether the index matches the current commit.

Never run plain `gitnexus analyze` (without `--index-only`) without asking the
user first — it also installs agent skills, registers editor hooks, and rewrites
`AGENTS.md`/`CLAUDE.md`, which should be reviewed, not applied silently.

## Before touching unfamiliar code

```bash
# Find execution flows related to a concept
npx gitnexus query "lap comparison"

# 360-degree view of one symbol: callers, callees, processes
npx gitnexus context <symbolName>

# Shortest path between two symbols (e.g. "how does ingest data reach the API?")
npx gitnexus trace <fromSymbol> <toSymbol>
```

Use this instead of opening files speculatively when the task is "where does X
happen" or "how does this connect to that".

## Before changing a widely-used symbol

```bash
npx gitnexus impact <symbolName> --direction upstream
```

Shows what depends on the symbol (its blast radius) before you change its
signature or behavior. Use `--direction downstream` to see what it depends on
instead. Add `-f <path>` if the name is ambiguous across files.

## Standard step before opening a pull request

Run both, and summarize the output in the PR description instead of only
describing the raw diff:

```bash
npx gitnexus detect-changes --scope compare --base-ref main
npx gitnexus check --cycles
```

`detect-changes` maps the diff to the symbols and execution flows it actually
affects — this is what should go in the PR description's "what this touches"
section. `check --cycles` catches circular imports introduced by the change,
on top of Nx lint/typecheck.

## Viewing the graph visually

```bash
npx gitnexus serve
```

Starts a local web UI (default `http://127.0.0.1:4747`) to browse the graph
interactively instead of through CLI commands.
