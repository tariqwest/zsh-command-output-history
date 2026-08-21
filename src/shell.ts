export type SupportedShell = 'zsh' | 'bash' | 'fish';

export function getShellInitScript(shell: SupportedShell = 'zsh'): string {
  switch (shell) {
    case 'zsh':
      return getZshInitScript();
    case 'bash':
      return getBashInitScript();
    case 'fish':
      return getFishInitScript();
    default:
      return getZshInitScript();
  }
}

function getZshInitScript(): string {
  return `# zsh-terminal-context integration for Zsh

if [[ "$-" == *i* ]] && [[ -t 0 ]] && [[ -t 1 ]]; then
  # Auto-spawn PTY proxy if not already inside one
  if [[ -z "\${ZSH_TERMINAL_CONTEXT_ACTIVE:-}" ]] && [[ -z "\${ZSH_CMD_HISTORY_ACTIVE:-}" ]]; then
    export ZSH_TERMINAL_CONTEXT_ACTIVE=1
    _zsh_terminal_context_zsh="\${ZSH_ARGZERO:-$(command -v zsh)}"
    exec zsh-terminal-context proxy --shell "\${_zsh_terminal_context_zsh#-}"
  fi
fi

# OSC 133 Semantic Prompt integration
if [[ -n "\${ZSH_TERMINAL_CONTEXT_ACTIVE:-}" ]] || [[ -n "\${ZSH_CMD_HISTORY_ACTIVE:-}" ]]; then
  if [[ -z "\${ZSH_TERMINAL_CONTEXT_SESSION:-}" ]]; then
    export ZSH_TERMINAL_CONTEXT_SESSION="\${ZSH_CMD_HISTORY_SESSION:-sess-$(date +%s)-\$\$}"
  fi

  __zsh_terminal_context_osc133_prompt_start=$'%{\\033]133;A;cl=line\\a%}'
  __zsh_terminal_context_osc133_prompt_end=$'%{\\033]133;B\\a%}'

  _zsh_terminal_context_preexec() {
    printf '\\033]133;C\\a'
  }

  _zsh_terminal_context_precmd() {
    local exit_code="$?"
    printf '\\033]133;D;%s;session_id=%s\\a' "$exit_code" "\${ZSH_TERMINAL_CONTEXT_SESSION:-}"
  }

  _zsh_terminal_context_wrap_prompt() {
    local orig_prompt="\${PROMPT:-}"
    local orig_rprompt="\${RPROMPT:-\${RPS1:-}}"

    local p="\${orig_prompt//\$__zsh_terminal_context_osc133_prompt_start/}"
    p="\${p//\$__zsh_terminal_context_osc133_prompt_end/}"

    local rp="\${orig_rprompt//\$__zsh_terminal_context_osc133_prompt_start/}"
    rp="\${rp//\$__zsh_terminal_context_osc133_prompt_end/}"

    PROMPT="\${__zsh_terminal_context_osc133_prompt_start}\${p}"
    RPROMPT="\${rp}\${__zsh_terminal_context_osc133_prompt_end}"
  }

  autoload -Uz add-zsh-hook
  add-zsh-hook preexec _zsh_terminal_context_preexec
  add-zsh-hook precmd _zsh_terminal_context_precmd
  add-zsh-hook precmd _zsh_terminal_context_wrap_prompt
fi
`;
}

function getBashInitScript(): string {
  return `# zsh-terminal-context integration for Bash

if [[ "$-" == *i* ]] && [[ -t 0 ]] && [[ -t 1 ]]; then
  if [[ -z "\${ZSH_TERMINAL_CONTEXT_ACTIVE:-}" ]]; then
    export ZSH_TERMINAL_CONTEXT_ACTIVE=1
    exec zsh-terminal-context proxy --shell "\${BASH:-$(command -v bash)}"
  fi
fi

if [[ -n "\${ZSH_TERMINAL_CONTEXT_ACTIVE:-}" ]]; then
  if [[ -z "\${ZSH_TERMINAL_CONTEXT_SESSION:-}" ]]; then
    export ZSH_TERMINAL_CONTEXT_SESSION="sess-$(date +%s)-\$\$"
  fi

  _zsh_terminal_context_ps1() {
    local exit_code="$?"
    printf '\\033]133;D;%s;session_id=%s\\a' "$exit_code" "\${ZSH_TERMINAL_CONTEXT_SESSION:-}"
    printf '\\033]133;A;cl=line\\a'
  }

  PROMPT_COMMAND="_zsh_terminal_context_ps1;\${PROMPT_COMMAND:-}"
  PS1="\\[\\033]133;B\\a\\]\${PS1}"
fi
`;
}

function getFishInitScript(): string {
  return `# zsh-terminal-context integration for Fish

if status is-interactive; and test -z "$ZSH_TERMINAL_CONTEXT_ACTIVE"
    set -gx ZSH_TERMINAL_CONTEXT_ACTIVE 1
    exec zsh-terminal-context proxy --shell (status fish-path)
end

if test -n "$ZSH_TERMINAL_CONTEXT_ACTIVE"
    if test -z "$ZSH_TERMINAL_CONTEXT_SESSION"
        set -gx ZSH_TERMINAL_CONTEXT_SESSION "sess-"(date +%s)"-"%self
    end

    function __zsh_terminal_context_preexec --on-event fish_preexec
        printf '\\033]133;C\\a'
    end

    function __zsh_terminal_context_postexec --on-event fish_postexec
        set -l exit_code $status
        printf '\\033]133;D;%s;session_id=%s\\a' $exit_code "$ZSH_TERMINAL_CONTEXT_SESSION"
    end
end
`;
}
