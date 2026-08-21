import { describe, expect, test } from './helper';
import { createCli } from '../src/cli';
import { getShellInitScript } from '../src/shell';

describe('CLI & Shell Integration', () => {
  test('generates valid Zsh init script with OSC 133 sequences', () => {
    const script = getShellInitScript('zsh');
    expect(script).toContain('__zsh_terminal_context_osc133_prompt_start');
    expect(script).toContain('\\033]133;A;cl=line\\a');
    expect(script).toContain('\\033]133;C\\a');
    expect(script).toContain('\\033]133;D;');
    expect(script).toContain('zsh-terminal-context proxy');
  });

  test('CLI init command outputs shell code', () => {
    const cli = createCli();
    cli.exitOverride(); // Prevent process.exit in tests

    let stdout = '';
    const originalLog = console.log;
    console.log = (msg: string) => {
      stdout += msg + '\n';
    };

    try {
      cli.parse(['node', 'test', 'init', 'zsh']);
    } finally {
      console.log = originalLog;
    }

    expect(stdout).toContain('__zsh_terminal_context_osc133_prompt_start');
  });
});
