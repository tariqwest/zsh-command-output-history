import stripAnsi from 'strip-ansi';

/**
 * Clean terminal text:
 * 1. Strips ANSI color / styling / cursor escape sequences using strip-ansi.
 * 2. Normalizes \r\n and bare \r carriage returns into standard \n line breaks.
 * 3. Removes terminal noise (like BEL \x07, NULL \x00).
 */
export function cleanTerminalOutput(rawOutput: string): string {
  // Strip ANSI sequences
  let cleaned = stripAnsi(rawOutput);

  // Remove BEL, NUL, and OSC control chars if any remain
  cleaned = cleaned.replace(/[\x00\x07\x08\x0e\x0f]/g, '');

  // Handle carriage return overwrites (standard terminal behavior where \r moves to line start)
  // Simple normalization: replace \r\n with \n, then replace remaining \r with \n
  cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Strip trailing empty lines whitespace if needed, but preserve leading/internal whitespace
  return cleaned;
}
