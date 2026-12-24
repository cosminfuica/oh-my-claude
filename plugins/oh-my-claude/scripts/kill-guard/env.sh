# Claude Code loads this into every shell that it starts for the model, bash or zsh, through the line that the
# SessionStart hook writes. BASH_ENV brings it into the bash scripts that run below those shells.
if [ "${__omc_kill_guard_shell-}" != "$$" ]; then
  __omc_kill_guard_shell=$$
  case ${BASH_ENV-} in
    # bash reads one such file only, so this one brings the person's own along.
    */scripts/kill-guard/env.sh)
      if [ -n "${BASH_VERSION-}" ] && [ -r "${OH_MY_CLAUDE_KILL_GUARD_BASH_ENV-}" ]; then
        . "$OH_MY_CLAUDE_KILL_GUARD_BASH_ENV"
      fi
      ;;
    *) export OH_MY_CLAUDE_KILL_GUARD_BASH_ENV="${BASH_ENV-}" ;;
  esac
  # Claude Code's sandbox stops every signal to the outside, and no process can be listed in it.
  if [ -r "${OH_MY_CLAUDE_KILL_GUARD-}/decide.sh" ] && [ -z "${SANDBOX_RUNTIME-}" ]; then
    export BASH_ENV="$OH_MY_CLAUDE_KILL_GUARD/env.sh"
    # `pkill`, `killall`, and a `kill` that xargs or env starts, are found on PATH: here first. On macOS a login shell
    # moves a folder that it inherits behind /usr/bin.
    case $PATH: in
      "$OH_MY_CLAUDE_KILL_GUARD:"*) ;;
      *)
        __omc_path=:$PATH:
        while [ "${__omc_path#*":$OH_MY_CLAUDE_KILL_GUARD:"}" != "$__omc_path" ]; do
          __omc_path=${__omc_path%%":$OH_MY_CLAUDE_KILL_GUARD:"*}:${__omc_path#*":$OH_MY_CLAUDE_KILL_GUARD:"}
        done
        export PATH="$OH_MY_CLAUDE_KILL_GUARD${__omc_path%:}"
        unset __omc_path
        ;;
    esac
    . "$OH_MY_CLAUDE_KILL_GUARD/decide.sh"
    # The shell's own `kill` is never looked up there. Written without `()`, so an alias of that name stays out.
    function kill {
      __omc_kill_guard "${BASHPID:-$$}" kill "$@" || return
      # `command` means the program in zsh and the builtin in bash, unless the script switched that off.
      if [ -n "${ZSH_VERSION-}" ]; then builtin kill "$@"; else command kill "$@"; fi
    }
  fi
fi
