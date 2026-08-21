import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { HistoryDatabase } from './db';

export async function startMcpServer(): Promise<void> {
  const db = new HistoryDatabase();

  const server = new Server(
    {
      name: 'zsh-command-output-history',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // List available tools for AI agents
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: 'get_recent_commands',
          description:
            'Retrieve recently executed terminal commands with working directories, exit codes, and output previews.',
          inputSchema: {
            type: 'object',
            properties: {
              limit: {
                type: 'number',
                description: 'Maximum number of recent commands to fetch (default: 5)',
              },
              sessionId: {
                type: 'string',
                description: 'Filter by specific terminal session ID',
              },
              cwd: {
                type: 'string',
                description: 'Filter by working directory path',
              },
              onlyFailed: {
                type: 'boolean',
                description: 'Only return commands that exited with non-zero status',
              },
            },
          },
        },
        {
          name: 'get_command_output',
          description:
            'Retrieve full untruncated terminal output, exit status, duration, and details for a command by ID or relative index (-1 = last command).',
          inputSchema: {
            type: 'object',
            properties: {
              commandId: {
                type: 'string',
                description: 'Command ID string (e.g. "abc1234") or relative index (e.g. "-1" for last command, "1" for first)',
              },
            },
            required: ['commandId'],
          },
        },
        {
          name: 'search_command_output',
          description:
            'Search across terminal command execution history and stdout/stderr outputs for matching keywords or errors.',
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Text string or error code to search for in command history and outputs',
              },
              limit: {
                type: 'number',
                description: 'Maximum number of results to return (default: 5)',
              },
            },
            required: ['query'],
          },
        },
        {
          name: 'get_last_failed_command',
          description:
            'Retrieve the most recent command that failed with a non-zero exit status code and inspect its error output.',
          inputSchema: {
            type: 'object',
            properties: {
              sessionId: {
                type: 'string',
                description: 'Filter by specific terminal session ID',
              },
            },
          },
        },
        {
          name: 'get_terminal_session_context',
          description:
            'Get full terminal context overview: current session info, last executed command status, and recent command history.',
          inputSchema: {
            type: 'object',
            properties: {},
          },
        },
      ],
    };
  });

  // Handle tool calls from AI agents
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      if (name === 'get_recent_commands') {
        const limit = typeof args?.limit === 'number' ? args.limit : 5;
        const sessionId = typeof args?.sessionId === 'string' ? args.sessionId : undefined;
        const cwd = typeof args?.cwd === 'string' ? args.cwd : undefined;
        const onlyFailed = Boolean(args?.onlyFailed);

        const records = db.getRecentCommands({ limit, sessionId, cwd, onlyFailed });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(records, null, 2),
            },
          ],
        };
      }

      if (name === 'get_command_output') {
        const commandId = String(args?.commandId || '');
        if (!commandId) {
          throw new Error('Missing commandId parameter');
        }

        let record = null;
        const num = parseInt(commandId, 10);
        if (!isNaN(num) && (num < 0 || num > 0)) {
          record = db.getCommandByIndex(num);
        } else {
          record = db.getCommandById(commandId);
        }

        if (!record) {
          return {
            content: [
              {
                type: 'text',
                text: `No command found for identifier: ${commandId}`,
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(record, null, 2),
            },
          ],
        };
      }

      if (name === 'search_command_output') {
        const query = String(args?.query || '');
        const limit = typeof args?.limit === 'number' ? args.limit : 5;

        if (!query) {
          throw new Error('Missing query parameter');
        }

        const results = db.searchCommands(query, limit);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(results, null, 2),
            },
          ],
        };
      }

      if (name === 'get_last_failed_command') {
        const sessionId = typeof args?.sessionId === 'string' ? args.sessionId : undefined;
        const record = db.getLastFailedCommand(sessionId);

        if (!record) {
          return {
            content: [
              {
                type: 'text',
                text: 'No failed command found in history.',
              },
            ],
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(record, null, 2),
            },
          ],
        };
      }

      if (name === 'get_terminal_session_context') {
        const stats = db.getStats();
        const lastCommand = db.getCommandByIndex(-1);
        const recentCommands = db.getRecentCommands({ limit: 5 });

        const context = {
          activeSession: process.env.ZSH_CMD_HISTORY_SESSION || 'none',
          currentCwd: process.cwd(),
          stats,
          lastCommand,
          recentCommandsSummary: recentCommands.map((c) => ({
            id: c.id,
            command: c.command,
            exitCode: c.exitCode,
            cwd: c.cwd,
            durationMs: c.durationMs,
            outputSnippet: c.output ? c.output.substring(0, 100) : '',
          })),
        };

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(context, null, 2),
            },
          ],
        };
      }

      throw new Error(`Unknown tool: ${name}`);
    } catch (err: any) {
      return {
        content: [
          {
            type: 'text',
            text: `Error executing tool ${name}: ${err?.message || String(err)}`,
          },
        ],
        isError: true,
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
