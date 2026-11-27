#!/bin/bash
# Statusline: shows 5h plan limit and context usage, and saves them to budget.json
# so that hooks/budget-guard.sh can stop the team at 80%.
input=$(cat)
dir="$(cd "$(dirname "$0")" && pwd)"
five=$(echo "$input" | jq -r '.rate_limits.five_hour.used_percentage // empty')
ctx=$(echo "$input" | jq -r '.context_window.used_percentage // empty')
jq -n --arg five "${five:-}" --arg ctx "${ctx:-}" --argjson ts "$(date +%s)" \
  '{five_hour: ($five|tonumber? // null), context: ($ctx|tonumber? // null), ts: $ts}' \
  > "$dir/budget.json.tmp" && mv "$dir/budget.json.tmp" "$dir/budget.json"
printf '5h: %s%% · ctx: %s%%' "${five:-?}" "${ctx:-?}"
