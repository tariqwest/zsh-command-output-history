# zsh-terminal-context

> General Zsh plugin, CLI tool, and Model Context Protocol (MCP) server for capturing terminal command outputs via OSC 133 PTY proxy with zero-dependency dual runtime support for **Bun** and **Node.js**.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## Overview

`zsh-terminal-context` transparently captures command text, standard output, standard error, exit codes, execution duration, and directory context from interactive Zsh sessions using standard [OSC 133 semantic prompt escapes](https://iterm2.com/documentation-escape-codes.html).

All terminal output is indexed into a local SQLite database (`~/.local/share/zsh-terminal-context/history.db`), making command history and raw output instantly accessible via CLI commands or via an integrated **MCP Server** for AI coding assistants (e.g. Claude Desktop, Opencode, Cursor).

---

## Features

- **OSC 133 Semantic Prompt Integration**: Uses standard terminal prompt boundaries (`PromptStart`, `CommandStart`, `CommandExecuted`, `CommandFinished`) to isolate exact command outputs.
- **Dual Runtime Support**: Runs out of the box with **Bun** (using native `bun:sqlite` & `Bun.Terminal`) or **Node.js >= 22.5** (using native `node:sqlite` & `tsx` fallback).
- **Instant Search & Retrieval**: Query recent output, search command history by keywords or regex patterns, or fetch output of failed commands.
- **MCP Server Built-in**: Full Model Context Protocol server exposing tools (`get_last_command_output`, `get_command_output`, `search_command_output`, `get_history_stats`) and resources (`history://recent`, `history://last-failed`) for AI agents.

---

## Installation & Setup

### Prerequisites

- **Zsh** terminal shell.
- **Bun** (recommended) OR **Node.js >= 22.5**.

### 1. Install

```bash
# Clone the repository
git clone https://github.com/tariqwest/zsh-terminal-context.git
cd zsh-terminal-context

# Install dependencies
bun install   # or npm install
```

### 2. Enable Zsh Integration

Add the initialization script to your `~/.zshrc`:

```zsh
eval "$(bun run /path/to/zsh-terminal-context/bin/zsh-terminal-context.js init zsh)"
```

Or run `zsh-terminal-context init zsh` and append the printed script directly into your `~/.zshrc`.

---

## User Guide

### CLI Commands

#### Check History Status
```bash
zsh-terminal-context status
```

#### Get Output of the Last Command
```bash
zsh-terminal-context last-output
```
Use `-i -1` for the most recent command, `-i -2` for the second to last command, or `-n 50` to restrict output length.

#### Get Last Failed Command Output
```bash
zsh-terminal-context last-output --failed
```

#### Search History & Outputs
```bash
zsh-terminal-context search "git commit"
```

#### List Recent Commands
```bash
zsh-terminal-context list -n 20 --failed
```

---

## MCP Server Setup

Integrate with your AI assistant (e.g., Claude Desktop, Opencode, Cursor) by adding `zsh-terminal-context mcp` to your MCP client configuration:

### `opencode.json` / Claude Desktop Config
```json
{
  "mcpServers": {
    "zsh-terminal-context": {
      "command": "node",
      "args": ["/path/to/zsh-terminal-context/bin/zsh-terminal-context.js", "mcp"]
    }
  }
}
```

### Provided MCP Tools
- `get_last_command_output`: Retrieve the output of the most recent terminal command.
- `get_command_output`: Retrieve output of a command by relative index (e.g. `-1`, `-2`) or UUID.
- `search_command_output`: Search command strings and output logs by keyword.
- `get_history_stats`: Summary statistics of captured commands and database size.

### Provided MCP Resources
- `history://recent`: Latest 10 captured commands with metadata.
- `history://last-failed`: Detailed output of the last command that returned a non-zero exit code.

---

## Contributor Guide

### Architecture Overview

```
 +------------------+     OSC 133 Stream      +------------------------+
 | Zsh Interactive  | ---------------------> |  Osc133Parser          |
 | Terminal Session |                        |  (State Machine)       |
 +------------------+                        +------------------------+
          |                                               |
          v                                               v
 +------------------+                        +------------------------+
 | PTY Proxy Runner |                        | CommandCaptureTracker  |
 | (Bun / Node)     |                        | (Buffer Truncation)    |
 +------------------+                        +------------------------+
          |                                               |
          +-------------------+   +-----------------------+
                              |   |
                              v   v
                   +---------------------+
                   | HistoryDatabase     |
                   | (bun:sqlite /       |
                   |  node:sqlite)       |
                   +---------------------+
                              |
               +--------------+--------------+
               |                             |
               v                             v
     +-------------------+         +-------------------+
     | CLI Interface     |         | MCP Server        |
     | (Commander)       |         | (@modelcontext-   |
     +-------------------+         |  protocol/sdk)    |
                                   +-------------------+
```

### Running Tests

Run the test suite under **Bun**:
```bash
bun test
```

Run the test suite under **Node.js**:
```bash
npm run test:node
```

### Project Structure

```
├── bin/
│   ├── zsh-terminal-context.js     # Universal executable binary launcher (Node / Bun)
│   └── zsh-terminal-context.ts     # Main CLI entrypoint
├── src/
│   ├── ansi.ts                     # ANSI strip & text formatting utilities
│   ├── capture.ts                  # Command lifecycle capture tracker
│   ├── cli.ts                      # Commander CLI definitions
│   ├── db.ts                       # Universal SQLite database adapter (node:sqlite / bun:sqlite)
│   ├── index.ts                    # Module exports
│   ├── mcp.ts                      # MCP Server (stdio transport)
│   ├── osc133.ts                   # OSC 133 parser state machine
│   ├── proxy.ts                    # Interactive PTY terminal proxy
│   └── shell.ts                    # Zsh OSC 133 hook generator
└── tests/                          # Unit and integration test suites
```

---

## License

[MIT](LICENSE) © Tariq West
