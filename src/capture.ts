import { Osc133Parser, Osc133Event, Osc133Params } from './osc133';
import { cleanTerminalOutput } from './ansi';

export enum Zone {
  Unknown = 'Unknown',
  Prompt = 'Prompt',
  Command = 'Command',
  Output = 'Output',
}

export interface CommandCapture {
  id: string;
  sessionId: string;
  cwd: string;
  prompt: string;
  command: string;
  rawOutput: string;
  output: string;
  exitCode: number | null;
  historyId?: string;
  startTime: number;
  endTime: number;
  durationMs: number;
  outputTruncated: boolean;
  outputObservedBytes: number;
}

export interface CaptureOptions {
  maxOutputBytes?: number;
  defaultSessionId?: string;
}

const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024; // 1 MB limit

export class CommandCaptureTracker {
  private parser: Osc133Parser;
  private zone: Zone = Zone.Unknown;
  private maxOutputBytes: number;
  private currentSessionId: string;
  private currentCwd: string = process.cwd();

  // Current command accumulation state
  private promptBuf: string = '';
  private commandBuf: string = '';
  private outputBuf: string = '';
  private outputObservedBytes: number = 0;
  private outputTruncated: boolean = false;
  private startTime: number = Date.now();
  private historyId?: string;

  constructor(options?: CaptureOptions) {
    this.parser = new Osc133Parser();
    this.maxOutputBytes = options?.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
    this.currentSessionId = options?.defaultSessionId ?? this.generateUuid();
  }

  public setCwd(cwd: string): void {
    this.currentCwd = cwd;
  }

  public setSessionId(sessionId: string): void {
    this.currentSessionId = sessionId;
  }

  public getSessionId(): string {
    return this.currentSessionId;
  }

  public push(
    data: Buffer | string,
    onCapture: (capture: CommandCapture) => void
  ): void {
    const chunkStr = typeof data === 'string' ? data : data.toString('latin1');
    const events: { event: Osc133Event; startOffset: number; offset: number }[] = [];

    this.parser.parse(chunkStr, (located) => {
      events.push(located);
    });

    let lastOffset = 0;

    for (const located of events) {
      if (located.startOffset > lastOffset) {
        const textBefore = chunkStr.substring(lastOffset, located.startOffset);
        this.appendZoneText(textBefore);
      }

      this.handleEvent(located.event, onCapture);

      lastOffset = located.offset;
    }

    if (lastOffset < chunkStr.length) {
      const tailText = chunkStr.substring(lastOffset);
      this.appendZoneText(tailText);
    }
  }

  private appendZoneText(text: string): void {
    if (!text) return;

    switch (this.zone) {
      case Zone.Prompt:
        this.promptBuf += text;
        break;
      case Zone.Command:
        this.commandBuf += text;
        break;
      case Zone.Output:
        this.outputObservedBytes += Buffer.byteLength(text, 'utf-8');
        if (this.outputBuf.length < this.maxOutputBytes) {
          const remainingSpace = this.maxOutputBytes - this.outputBuf.length;
          if (text.length <= remainingSpace) {
            this.outputBuf += text;
          } else {
            this.outputBuf += text.substring(0, remainingSpace);
            this.outputTruncated = true;
          }
        } else {
          this.outputTruncated = true;
        }
        break;
      case Zone.Unknown:
        break;
    }
  }

  private handleEvent(
    event: Osc133Event,
    onCapture: (capture: CommandCapture) => void
  ): void {
    switch (event.type) {
      case 'PromptStart':
        this.zone = Zone.Prompt;
        this.promptBuf = '';
        this.commandBuf = '';
        this.outputBuf = '';
        this.outputObservedBytes = 0;
        this.outputTruncated = false;
        this.historyId = event.params.historyId;
        break;

      case 'CommandStart':
        this.zone = Zone.Command;
        break;

      case 'CommandExecuted':
        this.zone = Zone.Output;
        this.startTime = Date.now();
        break;

      case 'CommandFinished': {
        const endTime = Date.now();
        const durationMs = Math.max(0, endTime - this.startTime);
        const exitCode = event.params.exitCode ?? null;
        const historyId = event.params.historyId ?? this.historyId;
        const sessionId = event.params.sessionId ?? this.currentSessionId;

        const rawCmd = cleanTerminalOutput(this.commandBuf).trim();
        const rawPrompt = cleanTerminalOutput(this.promptBuf).trim();
        const cleanOut = cleanTerminalOutput(this.outputBuf);

        if (rawCmd.length > 0) {
          const capture: CommandCapture = {
            id: this.generateUuid(),
            sessionId,
            cwd: this.currentCwd,
            prompt: rawPrompt,
            command: rawCmd,
            rawOutput: this.outputBuf,
            output: cleanOut,
            exitCode,
            historyId,
            startTime: this.startTime,
            endTime,
            durationMs,
            outputTruncated: this.outputTruncated,
            outputObservedBytes: this.outputObservedBytes,
          };

          onCapture(capture);
        }

        this.zone = Zone.Unknown;
        this.outputBuf = '';
        this.outputObservedBytes = 0;
        break;
      }
    }
  }

  private generateUuid(): string {
    return (
      Math.random().toString(36).substring(2, 10) +
      Date.now().toString(36)
    );
  }
}
