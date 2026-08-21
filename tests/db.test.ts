import { describe, expect, test, beforeEach, afterEach } from './helper';
import { HistoryDatabase } from '../src/db';
import { CommandCapture } from '../src/capture';

describe('HistoryDatabase', () => {
  let db: HistoryDatabase;

  beforeEach(() => {
    db = new HistoryDatabase(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  test('saves and retrieves recent commands', () => {
    const capture1: CommandCapture = {
      id: 'cmd-1',
      sessionId: 'sess-1',
      cwd: '/home/user/project',
      prompt: '$',
      command: 'npm test',
      rawOutput: 'Pass 5',
      output: 'Pass 5',
      exitCode: 0,
      startTime: 1000,
      endTime: 1500,
      durationMs: 500,
      outputTruncated: false,
      outputObservedBytes: 6,
    };

    const capture2: CommandCapture = {
      id: 'cmd-2',
      sessionId: 'sess-1',
      cwd: '/home/user/project',
      prompt: '$',
      command: 'git status',
      rawOutput: 'On branch main',
      output: 'On branch main',
      exitCode: 0,
      startTime: 2000,
      endTime: 2100,
      durationMs: 100,
      outputTruncated: false,
      outputObservedBytes: 14,
    };

    db.saveCommand(capture1);
    db.saveCommand(capture2);

    const recent = db.getRecentCommands({ limit: 5 });
    expect(recent.length).toBe(2);
    expect(recent[0].command).toBe('git status'); // newest first
    expect(recent[1].command).toBe('npm test');
  });

  test('fetches command by relative index (-1 for last command)', () => {
    const cap1: CommandCapture = {
      id: 'c1',
      sessionId: 's1',
      cwd: '/',
      prompt: '$',
      command: 'echo first',
      rawOutput: 'first',
      output: 'first',
      exitCode: 0,
      startTime: 100,
      endTime: 110,
      durationMs: 10,
      outputTruncated: false,
      outputObservedBytes: 5,
    };

    const cap2: CommandCapture = {
      id: 'c2',
      sessionId: 's1',
      cwd: '/',
      prompt: '$',
      command: 'echo second',
      rawOutput: 'second',
      output: 'second',
      exitCode: 1,
      startTime: 200,
      endTime: 210,
      durationMs: 10,
      outputTruncated: false,
      outputObservedBytes: 6,
    };

    db.saveCommand(cap1);
    db.saveCommand(cap2);

    const lastCmd = db.getCommandByIndex(-1);
    expect(lastCmd?.command).toBe('echo second');

    const firstCmd = db.getCommandByIndex(1);
    expect(firstCmd?.command).toBe('echo first');
  });

  test('searches commands and outputs', () => {
    db.saveCommand({
      id: 's1',
      sessionId: 'sess',
      cwd: '/app',
      prompt: '$',
      command: 'cargo build',
      rawOutput: 'error[E0425]: cannot find value `foo`',
      output: 'error[E0425]: cannot find value `foo`',
      exitCode: 101,
      startTime: 1000,
      endTime: 2000,
      durationMs: 1000,
      outputTruncated: false,
      outputObservedBytes: 35,
    });

    const results = db.searchCommands('E0425');
    expect(results.length).toBe(1);
    expect(results[0].command).toBe('cargo build');

    const failed = db.getLastFailedCommand();
    expect(failed?.exitCode).toBe(101);
  });
});
