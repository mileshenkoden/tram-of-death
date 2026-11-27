#!/bin/bash
# Global token budget guard for the agent team.
# Reads .claude/budget.json (written by statusline.sh) and uses the larger of
# five_hour and context usage:
#   >= 70%  warn (additionalContext), do not block
#   >= 80%  block Agent, Edit, Write, Bash, except writing docs/sprint-1/HANDOFF.md
# Missing or stale (> 10 min) budget file: warn only.
WARN=${BUDGET_WARN:-70}
STOP=${BUDGET_STOP:-80}
input=$(cat)
dir="$(cd "$(dirname "$0")/.." && pwd)"
file="${BUDGET_FILE:-$dir/budget.json}"
event=$(echo "$input" | jq -r '.hook_event_name // "PreToolUse"')
tool=$(echo "$input" | jq -r '.tool_name // empty')
target=$(echo "$input" | jq -r '.tool_input.file_path // empty')

say() { # $1 = message, as additional context for the model
  jq -n --arg e "$event" --arg m "$1" '{hookSpecificOutput: {hookEventName: $e, additionalContext: $m}}'
  exit 0
}

if [ ! -f "$file" ]; then
  [ "$event" = "UserPromptSubmit" ] && say "Бюджет: budget.json немає, statusline ще не оновився. Ліміт 80% не перевіряється."
  exit 0
fi
ts=$(jq -r '.ts // 0' "$file")
age=$(( $(date +%s) - ts ))
used=$(jq -r '[.five_hour, .context] | map(select(. != null)) | max // 0 | floor' "$file")
if [ "$age" -gt 600 ]; then
  [ "$event" = "UserPromptSubmit" ] && say "Бюджет: budget.json застарів (${age} с), останнє значення ${used}%. Блокування вимкнене."
  exit 0
fi

if [ "$used" -ge "$STOP" ]; then
  case "$target" in */docs/sprint-1/HANDOFF.md|docs/sprint-1/HANDOFF.md) exit 0;; esac
  if [ "$event" = "UserPromptSubmit" ]; then
    say "БЮДЖЕТ ${used}% >= ${STOP}%. Не запускай агентів і не змінюй код. Запиши docs/sprint-1/HANDOFF.md і зупинись."
  fi
  echo "Ліміт токенів ${used}% >= ${STOP}%: виклик $tool заблоковано. Запиши docs/sprint-1/HANDOFF.md (стан, що зроблено, наступний крок) і зупинись." >&2
  exit 2
fi
if [ "$used" -ge "$WARN" ]; then
  say "Бюджет ${used}% (стоп при ${STOP}%). Закінчуй поточну задачу, нових не починай."
fi
exit 0
