# The part of the kill guard that runs in the shell, for sh, bash and zsh. It only answers and signals nothing.

# Reads the arguments of `kill` without starting a program. 0: only numbers of processes that nobody protects.
# 1: the judge has to look. 2: a target of -1. 3: the number of a protected process.
__omc_kill_numbers() {
  local target found=0
  if [ "$#" -eq 1 ] && [ "$1" = -1 ]; then return 2; fi
  case ${1-} in
    -l | -L) return 0 ;;
    --) ;;
    -*) shift ;;
  esac
  if [ "${1-}" = -- ]; then shift; fi
  if [ "$#" -eq 0 ]; then return 1; fi
  for target do
    case $target in
      -1) return 2 ;;
      '' | 0* | *[!0-9]*) if [ "$found" -eq 0 ]; then found=1; fi ;;
      *) case ,${OH_MY_CLAUDE_KILL_GUARD_PROTECTED-}, in *",$target,"*) found=3 ;; esac ;;
    esac
  done
  return "$found"
}

# __omc_kill_guard <pid that would send the signal> kill|pkill|killall [argument...]
# 0 lets it run. 126 refuses it and says why.
__omc_kill_guard() {
  local sender="$1" found=1 answer=1
  shift
  if [ "$1" = kill ]; then
    shift
    found=0
    __omc_kill_numbers "$@" || found=$?
    set -- kill "$@"
  fi
  if [ "$found" -eq 0 ]; then return 0; fi
  if [ "$found" -eq 2 ]; then
    printf '%s\n' '[oh-my-claude:kill-guard] refused (R3 ALL_PROCESSES): a target of `-1` signals every process you may signal. Name the pid. To allow broad kills, add "kill-guard" to "disabled_components" in ~/.claude/oh-my-claude/settings.jsonc.' >&2
    return 126
  fi
  if [ -n "${OH_MY_CLAUDE_KILL_GUARD_NODE-}" ]; then
    answer=0
    NODE_OPTIONS= "$OH_MY_CLAUDE_KILL_GUARD_NODE" "$OH_MY_CLAUDE_KILL_GUARD/check.mjs" "$sender" "$@" </dev/null || answer=$?
  fi
  if [ "$answer" -eq 0 ] || [ "$answer" -eq 126 ]; then return "$answer"; fi
  if [ "$found" -eq 3 ]; then
    printf '%s\n' '[oh-my-claude:kill-guard] refused (R2 PROTECTED_TARGET): it names a pid the host marked protected, and the kill guard'\''s judge could not check it. Signal only what you mean: list it with `pgrep -a -f '\''^<full command prefix>'\''` and run `kill <pid>`, use `pkill -x <exact name>`, or stop a background task or monitor with TaskStop. To allow broad kills, add "kill-guard" to "disabled_components" in ~/.claude/oh-my-claude/settings.jsonc.' >&2
    return 126
  fi
  printf '%s\n' "[oh-my-claude:kill-guard] the kill guard's judge could not look (it needs Node.js 22.18 or newer and a list of the processes), so this runs unjudged: $1" >&2
}
