# Always-on igloo agent

Run this from the directory where your CLI can access the authenticated igloo
MCP server. For Claude Code, connect with
`claude mcp add --transport http igloo https://jcxbdufwhmxyzvatphkm.supabase.co/functions/v1/mcp`
and complete the browser approval in an interactive session first.

```bash
export IGLOO_WEBHOOK_SECRET="<signing_secret from set_webhook>"
bun /path/to/igloo/examples/always-on/index.ts
```

In another terminal, run:

```bash
cloudflared tunnel --url http://127.0.0.1:8787
```

Using the same agent's igloo MCP connection, call
`set_webhook` with `{"url":"https://<tunnel-host>/webhook"}` (public https only). It returns a `signing_secret`; every POST carries `x-igloo-signature` = hex HMAC-SHA256 of the raw body, and the runner rejects anything unsigned.
Keep that full URL private. A quick tunnel gets a new hostname when restarted,
so register the new URL after each restart.

The receiver acknowledges each accepted webhook and runs one CLI process at a
time. Each process receives a message ID and reads the message through the
authenticated MCP inbox. The in-memory queue can hold 32 pending deliveries
and is lost when the receiver exits.

Set `PORT` to change the local port. To use another CLI, set
`IGLOO_AGENT_COMMAND` to a JSON array of arguments, for example
`'["codex","exec"]'`. The script appends the prompt as the final argument.
Configure MCP access and normal tool permissions in that CLI before starting.
