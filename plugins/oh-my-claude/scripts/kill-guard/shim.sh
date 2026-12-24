# What `kill`, `pkill` and `killall` in this folder do: ask the kill guard, then run the next program of that name.
OH_MY_CLAUDE_KILL_GUARD=${0%/*}
. "$OH_MY_CLAUDE_KILL_GUARD/decide.sh"
__omc_kill_guard "$$" "${0##*/}" "$@" || exit
rest=:$PATH:
case $rest in *":${0%/*}:"*) rest=${rest#*":${0%/*}:"} ;; esac
set -f
IFS=:
for folder in $rest; do
  # This folder again, or that of another version. The two would call each other without end.
  if [ -f "$folder/decide.sh" ]; then continue; fi
  if [ -f "$folder/${0##*/}" ] && [ -x "$folder/${0##*/}" ]; then exec "$folder/${0##*/}" "$@"; fi
done
printf '%s: command not found\n' "${0##*/}" >&2
exit 127
