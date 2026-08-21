import { describe, expect, test } from './helper';
import { Osc133Parser, LocatedOsc133Event } from '../src/osc133';

describe('Osc133Parser', () => {
  test('parses PromptStart (A) with BEL terminator', () => {
    const parser = new Osc133Parser();
    const events: LocatedOsc133Event[] = [];

    parser.parse('hello\x1b]133;A;cl=line\x07world', (located) => {
      events.push(located);
    });

    expect(events.length).toBe(1);
    expect(events[0].event.type).toBe('PromptStart');
    expect(events[0].event.params.kv.cl).toBe('line');
    expect(events[0].startOffset).toBe(5);
    expect(events[0].offset).toBe(21);
  });

  test('parses CommandStart (B) with ST ESC \\ terminator', () => {
    const parser = new Osc133Parser();
    const events: LocatedOsc133Event[] = [];

    parser.parse('\x1b]133;B\x1b\\', (located) => {
      events.push(located);
    });

    expect(events.length).toBe(1);
    expect(events[0].event.type).toBe('CommandStart');
  });

  test('parses CommandExecuted (C)', () => {
    const parser = new Osc133Parser();
    const events: LocatedOsc133Event[] = [];

    parser.parse('\x1b]133;C\x07', (located) => {
      events.push(located);
    });

    expect(events.length).toBe(1);
    expect(events[0].event.type).toBe('CommandExecuted');
  });

  test('parses CommandFinished (D) with exit code and key-value params', () => {
    const parser = new Osc133Parser();
    const events: LocatedOsc133Event[] = [];

    parser.parse(
      '\x1b]133;D;0;history_id=hist-123;session_id=sess-456\x07',
      (located) => {
        events.push(located);
      }
    );

    expect(events.length).toBe(1);
    expect(events[0].event.type).toBe('CommandFinished');
    expect(events[0].event.params.exitCode).toBe(0);
    expect(events[0].event.params.historyId).toBe('hist-123');
    expect(events[0].event.params.sessionId).toBe('sess-456');
  });

  test('handles chunked data across stream buffers', () => {
    const parser = new Osc133Parser();
    const events: LocatedOsc133Event[] = [];

    parser.parse('some output \x1b]133;', (e) => events.push(e));
    expect(events.length).toBe(0);

    parser.parse('D;1;history_id=99\x07 tail text', (e) => events.push(e));
    expect(events.length).toBe(1);
    expect(events[0].event.type).toBe('CommandFinished');
    expect(events[0].event.params.exitCode).toBe(1);
    expect(events[0].event.params.historyId).toBe('99');
  });
});
