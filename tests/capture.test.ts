import { describe, expect, test } from './helper';
import { CommandCaptureTracker, CommandCapture } from '../src/capture';

describe('CommandCaptureTracker', () => {
  test('captures full command execution lifecycle with OSC 133 sequences', () => {
    const captures: CommandCapture[] = [];
    const onCap = (c: CommandCapture) => captures.push(c);
    const tracker = new CommandCaptureTracker({ defaultSessionId: 'test-session-1' });

    // Pass onCap to all pushes so callback is consistent
    tracker.push('\x1b]133;A;cl=line\x07user@host:~$ ', onCap);
    tracker.push('\x1b]133;B\x07ls -la\n', onCap);
    tracker.push('\x1b]133;C\x07', onCap);
    tracker.push('total 16\r\n-rw-r--r-- 1 user group 123 file.txt\r\n', onCap);
    tracker.push(
      '\x1b]133;D;0;history_id=h-100;session_id=test-session-1\x07',
      onCap
    );

    expect(captures.length).toBe(1);
    expect(captures[0].command).toBe('ls -la');
    expect(captures[0].output).toBe('total 16\n-rw-r--r-- 1 user group 123 file.txt\n');
    expect(captures[0].exitCode).toBe(0);
    expect(captures[0].sessionId).toBe('test-session-1');
  });

  test('truncates output if maxOutputBytes limit is exceeded', () => {
    const captures: CommandCapture[] = [];
    const onCap = (c: CommandCapture) => captures.push(c);
    const tracker = new CommandCaptureTracker({ maxOutputBytes: 20 });

    tracker.push('\x1b]133;A\x07', onCap);
    tracker.push('\x1b]133;B\x07cat big.txt\x1b]133;C\x07', onCap);
    tracker.push('01234567890123456789EXTRA_TEXT', onCap);
    tracker.push('\x1b]133;D;0\x07', onCap);

    expect(captures.length).toBe(1);
    expect(captures[0].outputTruncated).toBe(true);
    expect(captures[0].output.length).toBe(20);
    expect(captures[0].output).toBe('01234567890123456789');
  });
});
