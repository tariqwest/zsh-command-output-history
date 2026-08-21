# AGENTS.md — Developer & AI Agent Context

This repository implements `zsh-command-output-history`, a Zsh plugin, CLI tool, and Model Context Protocol (MCP) server for capturing terminal command execution history and outputs using OSC 133 prompt markers.

---

## 1. Project Overview & Architecture

- **OSC 133 State Machine** (`src/osc133.ts`): Parses terminal stream bytes for `OSC 133;A` (PromptStart), `OSC 133;B` (CommandStart), `OSC 133;C` (CommandExecuted), and `OSC 133;D` (CommandFinished) sequence markers.
- **Command Capture Tracker** (`src/capture.ts`): Accumulates command output buffers per session, calculates execution duration, handles byte truncation limits, and cleans ANSI formatting.
- **Universal SQLite Database** (`src/db.ts`): Adapts dynamically to `bun:sqlite` when running under Bun, or native `node:sqlite` (`DatabaseSync`) when running under Node.js >= 22.5.
- **PTY Proxy & Shell Integration** (`src/proxy.ts`, `src/shell.ts`): Wraps interactive Zsh sessions with terminal PTY streams and generates shell hooks for `preexec` and `precmd`.
- **MCP Server** (`src/mcp.ts`): Exposes standard MCP tools (`get_last_command_output`, `search_command_output`, etc.) and resources (`history://recent`, `history://last-failed`) over stdio transport.
- **CLI & Entrypoints** (`src/cli.ts`, `bin/zsh-cmd-history.js`): Provides binary CLI capabilities (`status`, `last-output`, `search`, `list`, `init`, `mcp`, `proxy`).

---

## 2. Verification Commands

Before concluding any work or committing changes, run both test suites:

- **Bun Test Suite**:
  ```bash
  bun test
  ```

- **Node.js Test Suite**:
  ```bash
  npm run test:node
  ```

All tests must pass in both Bun and Node.js environments.

---

## 3. Code Style & Development Rules

- **Dual-Runtime Compatibility**: Never introduce dependencies requiring C++ native compilation or single-runtime primitives. Keep `src/db.ts` and `src/proxy.ts` compatible with both Bun and Node.js.
- **TypeScript**: Use strict TypeScript without code comments unless explicitly requested.
- **Conciseness**: Keep commits granular and adhere to Conventional Commits guidelines (`feat(...)`, `fix(...)`, `docs(...)`, `chore(...)`).
