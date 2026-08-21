import { Command } from 'commander';
import { getShellInitScript, SupportedShell } from './shell';
import { HistoryDatabase, getDefaultDbPath } from './db';

export function createCli(): Command {
  const program = new Command();

  program
    .name('zsh-cmd-history')
    .description('Terminal output capture via PTY proxy, CLI, and MCP server')
    .version('0.1.0');

  // init command
  program
    .command('init')
    .description('Output shell initialization script')
    .argument('[shell]', 'Shell to generate init for (zsh, bash, fish)', 'zsh')
    .action((shellStr: string) => {
      const validShells: SupportedShell[] = ['zsh', 'bash', 'fish'];
      const shell = validShells.includes(shellStr as SupportedShell)
        ? (shellStr as SupportedShell)
        : 'zsh';
      console.log(getShellInitScript(shell));
      process.exit(0);
    });

  // proxy command
  program
    .command('proxy')
    .description('Run pseudo-terminal proxy wrapper around target shell')
    .option('--shell <path>', 'Path to shell executable')
    .option('--db <path>', 'Custom path to SQLite database')
    .option('--debug', 'Enable debug output for OSC 133 sequences')
    .action(async (options) => {
      const { runPtyProxy } = await import('./proxy');
      const exitCode = await runPtyProxy({
        shell: options.shell,
        dbPath: options.db,
        debugOsc133: options.debug,
      });
      process.exit(exitCode);
    });

  // list command
  program
    .command('list')
    .description('List recent executed commands and output previews')
    .option('-n, --limit <number>', 'Number of commands to list', '10')
    .option('-s, --session <id>', 'Filter by session ID')
    .option('--cwd <path>', 'Filter by working directory')
    .option('--failed', 'Only show failed commands (non-zero exit code)')
    .option('--json', 'Output raw JSON array')
    .action((options) => {
      const db = new HistoryDatabase();
      const limit = parseInt(options.limit, 10) || 10;
      const records = db.getRecentCommands({
        limit,
        sessionId: options.session,
        cwd: options.cwd,
        onlyFailed: options.failed,
      });

      if (options.json) {
        console.log(JSON.stringify(records, null, 2));
      } else {
        if (records.length === 0) {
          console.log('No recent commands found.');
        } else {
          console.log(`\n--- Recent Command History (${records.length}) ---`);
          for (const r of records) {
            const status =
              r.exitCode === 0 ? '✓' : r.exitCode === null ? '?' : `✗ (${r.exitCode})`;
            const time = new Date(r.startTime).toLocaleTimeString();
            const preview = r.output
              ? r.output.trim().split('\n')[0].substring(0, 60)
              : '<no output>';

            console.log(`[${r.id}] ${time} [Exit: ${status}] in ${r.cwd}`);
            console.log(`  $ ${r.command}`);
            console.log(`  └─> Output: ${preview}\n`);
          }
        }
      }
      db.close();
      process.exit(0);
    });

  // get command
  program
    .command('get')
    .description('Get full command details and captured stdout by ID or relative index')
    .argument('<id_or_index>', 'ID string or relative index (e.g. -1 for last command)')
    .option('--json', 'Output raw JSON')
    .action((idOrIndex: string, options) => {
      const db = new HistoryDatabase();
      let record = null;

      const num = parseInt(idOrIndex, 10);
      if (!isNaN(num) && (num < 0 || num > 0)) {
        record = db.getCommandByIndex(num);
      } else {
        record = db.getCommandById(idOrIndex);
      }

      if (!record) {
        console.error(`Command record not found for: ${idOrIndex}`);
        db.close();
        process.exit(1);
      }

      if (options.json) {
        console.log(JSON.stringify(record, null, 2));
      } else {
        console.log(`Command ID:    ${record.id}`);
        console.log(`Session ID:   ${record.sessionId}`);
        console.log(`Directory:    ${record.cwd}`);
        console.log(`Exit Code:    ${record.exitCode}`);
        console.log(`Executed At:  ${new Date(record.startTime).toISOString()}`);
        console.log(`Duration:     ${record.durationMs} ms`);
        console.log(`Command:      $ ${record.command}`);
        console.log(`---------------- CAPTURED OUTPUT ----------------`);
        console.log(record.output || '<no output>');
        console.log(`-------------------------------------------------`);
      }
      db.close();
      process.exit(0);
    });

  // search command
  program
    .command('search')
    .description('Search commands and outputs by keyword query')
    .argument('<query>', 'Search query string')
    .option('-n, --limit <number>', 'Max search results', '10')
    .option('--json', 'Output raw JSON')
    .action((query: string, options) => {
      const db = new HistoryDatabase();
      const limit = parseInt(options.limit, 10) || 10;
      const records = db.searchCommands(query, limit);

      if (options.json) {
        console.log(JSON.stringify(records, null, 2));
      } else {
        console.log(`Found ${records.length} matching commands for query "${query}":\n`);
        for (const r of records) {
          console.log(`[${r.id}] $ ${r.command} (Exit: ${r.exitCode})`);
          const matchingLines = r.output
            .split('\n')
            .filter((l) => l.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 3);
          for (const line of matchingLines) {
            console.log(`   | ${line.substring(0, 80)}`);
          }
          console.log('');
        }
      }
      db.close();
      process.exit(0);
    });

  // status command
  program
    .command('status')
    .description('Display PTY proxy status and database info')
    .action(() => {
      const dbPath = getDefaultDbPath();
      const db = new HistoryDatabase(dbPath);
      const stats = db.getStats();

      console.log(`zsh-command-output-history status:`);
      console.log(`  Active Proxy Session: ${process.env.ZSH_CMD_HISTORY_ACTIVE ? 'YES (' + process.env.ZSH_CMD_HISTORY_SESSION + ')' : 'NO'}`);
      console.log(`  Database File:        ${dbPath}`);
      console.log(`  Total Commands:       ${stats.totalCommands}`);
      console.log(`  Total Sessions:       ${stats.totalSessions}`);
      console.log(`  Database Size:        ${(stats.dbSizeBytes / 1024).toFixed(1)} KB`);
      db.close();
      process.exit(0);
    });

  // mcp command
  program
    .command('mcp')
    .description('Start Model Context Protocol (MCP) server over stdio')
    .action(async () => {
      const { startMcpServer } = await import('./mcp');
      await startMcpServer();
    });

  return program;
}
