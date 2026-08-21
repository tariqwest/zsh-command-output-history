/**
 * Streaming parser for OSC 133 (FinalTerm semantic prompt) escape sequences.
 *
 * OSC 133 markers:
 * - A: PromptStart (Prompt is about to be printed)
 * - B: CommandStart (Prompt ended — user command input begins)
 * - C: CommandExecuted (Command submitted — execution / output begins)
 * - D: CommandFinished (Command execution complete, optional exit code & params)
 *
 * Sequence format:
 *   ESC ] 133 ; <cmd> [; <params>] ST
 * where ST is BEL (\x07) or ESC \ (\x1b\x5c) or C1 ST (\x9c).
 */

export type Osc133EventType =
  | 'PromptStart'
  | 'CommandStart'
  | 'CommandExecuted'
  | 'CommandFinished';

export interface Osc133Params {
  exitCode?: number;
  historyId?: string;
  sessionId?: string;
  rawParams: string[];
  kv: Record<string, string>;
}

export interface Osc133Event {
  type: Osc133EventType;
  params: Osc133Params;
}

export interface LocatedOsc133Event {
  event: Osc133Event;
  startOffset: number; // 0-based index within the current parse() chunk
  offset: number; // end index (exclusive) within the current parse() chunk
}

enum ParserState {
  Ground,
  Esc,
  Osc,
  Osc133Payload,
  EscInOsc,
}

export class Osc133Parser {
  private state: ParserState = ParserState.Ground;
  private buffer: string = '';
  private seqStartChunkOffset: number = 0;

  /**
   * Process a chunk of data (Buffer or string) and invoke callback for each detected OSC 133 event.
   */
  public parse(
    data: Buffer | string,
    onEvent: (located: LocatedOsc133Event) => void
  ): void {
    const str = typeof data === 'string' ? data : data.toString('latin1');

    for (let i = 0; i < str.length; i++) {
      const char = str[i];

      switch (this.state) {
        case ParserState.Ground:
          if (char === '\x1b') {
            this.state = ParserState.Esc;
            this.seqStartChunkOffset = i;
          }
          break;

        case ParserState.Esc:
          if (char === ']') {
            this.state = ParserState.Osc;
            this.buffer = '';
          } else {
            this.state = ParserState.Ground;
          }
          break;

        case ParserState.Osc:
          if (char === '1' && this.buffer === '') {
            this.buffer += '1';
          } else if (char === '3' && this.buffer === '1') {
            this.buffer += '3';
          } else if (char === '3' && this.buffer === '13') {
            this.buffer += '3';
          } else if (char === ';' && this.buffer === '133') {
            this.state = ParserState.Osc133Payload;
            this.buffer = '';
          } else if (this.buffer === '133' && char !== ';') {
            this.state = ParserState.Ground;
          } else if (!'133;'.startsWith(this.buffer + char)) {
            this.state = ParserState.Ground;
          } else {
            this.buffer += char;
          }
          break;

        case ParserState.Osc133Payload:
          if (char === '\x07' || char === '\x9c') {
            // String Terminator: BEL or C1 ST
            this.emit(this.buffer, this.seqStartChunkOffset, i + 1, onEvent);
            this.state = ParserState.Ground;
            this.buffer = '';
          } else if (char === '\x1b') {
            this.state = ParserState.EscInOsc;
          } else {
            this.buffer += char;
          }
          break;

        case ParserState.EscInOsc:
          if (char === '\\') {
            // ST: ESC \
            this.emit(this.buffer, this.seqStartChunkOffset, i + 1, onEvent);
            this.state = ParserState.Ground;
            this.buffer = '';
          } else {
            // Not ST, include ESC and char in buffer
            this.buffer += '\x1b' + char;
            this.state = ParserState.Osc133Payload;
          }
          break;
      }
    }
  }

  private emit(
    payload: string,
    startOffset: number,
    endOffset: number,
    onEvent: (located: LocatedOsc133Event) => void
  ): void {
    const parts = payload.split(';');
    if (parts.length === 0) return;

    const cmd = parts[0].trim();
    const rawParams = parts.slice(1);
    const parsedParams = this.parseParams(cmd, rawParams);

    let eventType: Osc133EventType | null = null;

    if (cmd === 'A') {
      eventType = 'PromptStart';
    } else if (cmd === 'B') {
      eventType = 'CommandStart';
    } else if (cmd === 'C') {
      eventType = 'CommandExecuted';
    } else if (cmd === 'D') {
      eventType = 'CommandFinished';
    }

    if (eventType) {
      onEvent({
        event: {
          type: eventType,
          params: parsedParams,
        },
        startOffset,
        offset: endOffset,
      });
    }
  }

  private parseParams(cmd: string, rawParams: string[]): Osc133Params {
    const kv: Record<string, string> = {};
    let exitCode: number | undefined = undefined;
    let historyId: string | undefined = undefined;
    let sessionId: string | undefined = undefined;

    for (let i = 0; i < rawParams.length; i++) {
      const p = rawParams[i];
      if (p.includes('=')) {
        const [k, ...v] = p.split('=');
        const val = v.join('=');
        kv[k] = val;
        if (k === 'history_id') historyId = val;
        if (k === 'session_id') sessionId = val;
      } else {
        if (cmd === 'D' && i === 0 && p !== '') {
          const num = parseInt(p, 10);
          if (!isNaN(num)) {
            exitCode = num;
          }
        }
      }
    }

    return {
      exitCode,
      historyId,
      sessionId,
      rawParams,
      kv,
    };
  }

  public reset(): void {
    this.state = ParserState.Ground;
    this.buffer = '';
    this.seqStartChunkOffset = 0;
  }
}
