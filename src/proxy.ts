import { spawn as nodeSpawn } from 'node:child_process';
import { CommandCaptureTracker, CommandCapture } from './capture';
import { HistoryDatabase } from './db';

export interface ProxyOptions {
  shell?: string;
  dbPath?: string;
  debugOsc133?: boolean;
}

export function runPtyProxy(options: ProxyOptions = {}): Promise<number> {
  return new Promise((resolve) => {
    const shellBin = options.shell || process.env.SHELL || '/bin/zsh';
    const cols = process.stdout.columns || 80;
    const rows = process.stdout.rows || 24;

    const db = new HistoryDatabase(options.dbPath);

    // Create or reuse session ID
    const sessionId =
      process.env.ZSH_TERMINAL_CONTEXT_SESSION ||
      process.env.ZSH_CMD_HISTORY_SESSION ||
      'sess-' + Math.random().toString(36).substring(2, 9);

    const tracker = new CommandCaptureTracker({
      defaultSessionId: sessionId,
    });

    const env = {
      ...process.env,
      ZSH_TERMINAL_CONTEXT_ACTIVE: '1',
      ZSH_TERMINAL_CONTEXT_SESSION: sessionId,
      ZSH_CMD_HISTORY_ACTIVE: '1',
      ZSH_CMD_HISTORY_SESSION: sessionId,
    };

    const isBun = typeof (globalThis as any).Bun !== 'undefined' && typeof (globalThis as any).Bun.Terminal !== 'undefined';

    if (isBun) {
      // Native Bun PTY terminal instance
      const term = new Bun.Terminal({
        cols,
        rows,
        data(_term, data) {
          const str = Buffer.from(data).toString('latin1');
          process.stdout.write(data);

          tracker.push(str, (capture: CommandCapture) => {
            try {
              db.saveCommand(capture);
            } catch (err) {
              if (options.debugOsc133) {
                console.error('[zsh-terminal-context] Error saving capture:', err);
              }
            }
          });
        },
      });

      const childProc = Bun.spawn([shellBin], {
        terminal: term,
        cwd: process.cwd(),
        env: env as Record<string, string>,
      });

      if (process.stdin.isTTY) {
        try {
          process.stdin.setRawMode(true);
        } catch (_) {}
      }

      process.stdin.resume();

      const onStdinData = (chunk: Buffer) => {
        term.write(chunk);
      };
      process.stdin.on('data', onStdinData);

      const onResize = () => {
        if (process.stdout.columns && process.stdout.rows) {
          try {
            term.resize(process.stdout.columns, process.stdout.rows);
          } catch (_) {}
        }
      };
      process.stdout.on('resize', onResize);

      childProc.exited.then((exitCode) => {
        process.stdin.removeListener('data', onStdinData);
        process.stdout.removeListener('resize', onResize);
        if (process.stdin.isTTY) {
          try {
            process.stdin.setRawMode(false);
          } catch (_) {}
        }

        term.close();
        db.close();
        resolve(exitCode ?? 0);
      });
    } else {
      // Node.js fallback process launcher
      const child = nodeSpawn(shellBin, ['-i'], {
        cwd: process.cwd(),
        env: env as Record<string, string>,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      if (process.stdin.isTTY) {
        try {
          process.stdin.setRawMode(true);
        } catch (_) {}
      }

      process.stdin.resume();

      const onStdinData = (chunk: Buffer) => {
        child.stdin.write(chunk);
      };
      process.stdin.on('data', onStdinData);

      const onStdoutData = (chunk: Buffer) => {
        const str = chunk.toString('latin1');
        process.stdout.write(chunk);

        tracker.push(str, (capture: CommandCapture) => {
          try {
            db.saveCommand(capture);
          } catch (err) {
            if (options.debugOsc133) {
              console.error('[zsh-terminal-context] Error saving capture:', err);
            }
          }
        });
      };

      child.stdout.on('data', onStdoutData);
      child.stderr.on('data', onStdoutData);

      child.on('exit', (exitCode) => {
        process.stdin.removeListener('data', onStdinData);
        if (process.stdin.isTTY) {
          try {
            process.stdin.setRawMode(false);
          } catch (_) {}
        }

        db.close();
        resolve(exitCode ?? 0);
      });
    }
  });
}
