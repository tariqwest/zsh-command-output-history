import { describe, expect, test, afterAll } from './helper';
import { HistoryDatabase } from '../src/db';
import { CommandCaptureTracker, CommandCapture } from '../src/capture';
import { unlinkSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

describe('End-to-End PTY Proxy Integration', () => {
  const testDbPath = join(tmpdir(), `test-history-${Date.now()}.db`);

  afterAll(() => {
    if (existsSync(testDbPath)) {
      try { unlinkSync(testDbPath); } catch (_) {}
    }
  });

  test('verifies session lifecycle and stream capture processing', async () => {
    const db = new HistoryDatabase(testDbPath);
    const tracker = new CommandCaptureTracker({ defaultSessionId: 'integration-sess-1' });

    const isBun = typeof (globalThis as any).Bun !== 'undefined';
    if (isBun) {
      const term = new (globalThis as any).Bun.Terminal({
        cols: 80,
        rows: 24,
        data(_t: any, _data: any) {},
      });

      const childProc = (globalThis as any).Bun.spawn(['/bin/zsh', '-f'], {
        terminal: term,
        cwd: process.cwd(),
        env: process.env as Record<string, string>,
      });

      expect(childProc.pid).toBeGreaterThan(0);
      childProc.kill();
      term.close();
    }

    // Test stream capture processing with SQLite persistence
    const captures: CommandCapture[] = [];

    const simulatedStream = [
      '\x1b]133;A;cl=line\x07user@host:~$ ',
      '\x1b]133;B\x07echo hello_integration\n',
      '\x1b]133;C\x07',
      'hello_integration\r\n',
      '\x1b]133;D;0;session_id=integration-sess-1\x07',
    ];

    for (const chunk of simulatedStream) {
      tracker.push(chunk, (capture) => {
        captures.push(capture);
        db.saveCommand(capture);
      });
    }

    expect(captures.length).toBe(1);
    expect(captures[0].command).toBe('echo hello_integration');
    expect(captures[0].output).toBe('hello_integration\n');

    const dbRecord = db.getCommandById(captures[0].id);
    expect(dbRecord).not.toBeNull();
    expect(dbRecord?.command).toBe('echo hello_integration');
    expect(dbRecord?.output).toBe('hello_integration\n');

    db.close();
  });
});
