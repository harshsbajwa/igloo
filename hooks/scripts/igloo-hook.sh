#!/usr/bin/env bash
exec 2>/dev/null
[[ ${IGLOO_KEY:-} =~ ^igk_[0-9a-f]{32}$ ]] || exit 0

url=${IGLOO_URL:-https://jcxbdufwhmxyzvatphkm.supabase.co/functions/v1/hook}
input=$(cat)
event=$(jq -er '.hook_event_name' <<< "$input") || exit 0

post() {
  curl -q --silent --fail --max-time 1.8 --connect-timeout 1 \
    --config <(printf 'header = "Authorization: Bearer %s"\n' "$IGLOO_KEY") \
    --header 'Content-Type: application/json' --data-binary @- -- "${url%/}/$1" <<< "$2"
}

case "$event" in
  UserPromptSubmit)
    payload=$(jq -ce 'select((.prompt | type) == "string") | {prompt, cwd}' <<< "$input") || exit 0
    response=$(post prompt "$payload") || exit 0
    jq -c 'select((.additionalContext | type) == "string" and .additionalContext != "")
      | {hookSpecificOutput: {hookEventName: "UserPromptSubmit", additionalContext}}' <<< "$response"
    ;;
  SessionStart|Stop)
    post status '{"status":"idle","activity":null}' >/dev/null
    ;;
esac

exit 0
