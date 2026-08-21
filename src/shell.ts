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
  return `# zsh-command-output-history integration for Zsh

if [[ "$-" == *i* ]] && [[ -t 0 ]] && [[ -t 1 ]]; then
  # Auto-spawn PTY proxy if not already inside one
  if [[ -z "\${ZSH_CMD_HISTORY_ACTIVE:-}" ]]; then
    export ZSH_CMD_HISTORY_ACTIVE=1
    _zsh_cmd_history_zsh="\${ZSH_ARGZERO:-$(command -v zsh)}"
    exec zsh-cmd-history proxy --shell "\${_zsh_cmd_history_zsh#-}"
  fi
fi

# OSC 133 Semantic Prompt integration
if [[ -n "\${ZSH_CMD_HISTORY_ACTIVE:-}" ]]; then
  if [[ -z "\${ZSH_CMD_HISTORY_SESSION:-}" ]]; then
    export ZSH_CMD_HISTORY_SESSION="sess-$(date +%s)-\$\$"
  fi

  __zsh_cmd_history_osc133_prompt_start=$'%{\\033]133;A;cl=line\\a%}'
  __zsh_cmd_history_osc133_prompt_end=$'%{\\033]133;B\\a%}'

  _zsh_cmd_history_preexec() {
    printf '\\033]133;C\\a'
  }

  _zsh_cmd_history_precmd() {
    local exit_code="$?"
    printf '\\033]133;D;%s;session_id=%s\\a' "$exit_code" "\${ZSH_CMD_HISTORY_SESSION:-}"
  }

  _zsh_cmd_history_wrap_prompt() {
    local orig_prompt="\${PROMPT:-}"
    local orig_rprompt="\${RPROMPT:-\${RPS1:-}}"

    local p="\${orig_prompt//\$__zsh_cmd_history_osc133_prompt_start/}"
    p="\${p//\$__zsh_cmd_history_osc133_prompt_end/}"

    local rp="\${orig_rprompt//\$__zsh_cmd_history_osc133_prompt_start/}"
    rp="\${rp//\$__zsh_cmd_history_osc133_prompt_end/}"

    PROMPT="\${__zsh_cmd_history_osc133_prompt_start}\${p}"
    RPROMPT="\${rp}\${__zsh_cmd_history_osc133_prompt_end}"
  }

  autoload -Uz add-zsh-hook
  add-zsh-hook preexec _zsh_cmd_history_preexec
  add-zsh-hook precmd _zsh_cmd_history_precmd
  add-zsh-hook precmd _zsh_cmd_history_wrap_prompt
fi
`;
}

function getBashInitScript(): string {
  return `# zsh-command-output-history integration for Bash

if [[ "$-" == *i* ]] && [[ -t 0 ]] && [[ -t 1 ]]; then
  if [[ -z "\${ZSH_CMD_HISTORY_ACTIVE:-}" ]]; then
    export ZSH_CMD_HISTORY_ACTIVE=1
    exec zsh-cmd-history proxy --shell "\${BASH:-$(command -v bash)}"
  fi
fi

if [[ -n "\${ZSH_CMD_HISTORY_ACTIVE:-}" ]]; then
  _zsh_cmd_history_bash_preexec() {
    printf '\\033]133;C\\a'
  }

  _zsh_cmd_history_bash_precmd() {
    local exit_code="$?"
    printf '\\033]133;D;%s;session_id=%s\\a' "$exit_code" "\${ZSH_CMD_HISTORY_SESSION:-}"
    printf '\\033]133;A;cl=line\\a'
  }

  trap '_zsh_cmd_history_bash_preexec' DEBUG
  PROMPT_COMMAND="_zsh_cmd_history_bash_precmd;\${PROMPT_COMMAND:-}"
fi
`;
}

function getFishInitScript(): string {
  return `# zsh-command-output-history integration for Fish

if status is-interactive; and test -t 0; and test -t 1
  if not set -q ZSH_CMD_HISTORY_ACTIVE
    set -x ZSH_CMD_HISTORY_ACTIVE 1
    exec zsh-cmd-history proxy --shell (status fish-path)
  end
end

if set -q ZSH_CMD_HISTORY_ACTIVE
  function _zsh_cmd_history_fish_preexec --on-event fish_preexec
    echo -ne "\\033]133;C\\a"
  end

  function _zsh_cmd_history_fish_postexec --on-event fish_postexec
    set -l exit_code $status
    echo -ne "\\033]133;D;$exit_code\\a"
  end

  function _zsh_cmd_history_fish_prompt --on-event fish_prompt
    echo -ne "\\033]133;A;cl=line\\a"
  end
end
`;
}
