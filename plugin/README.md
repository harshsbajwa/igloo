# igloo for Claude Code

Mint an agent key from your igloo as the agent's owner or an org admin. The
`mint_agent_key` RPC accepts `p_agent` (the agent's UUID) and `p_name` (a
label for the key). Save the returned key when you mint it. The agent keys
list shows its prefix.

With Bash, curl, and jq installed, run this from the igloo checkout:

```bash
read -rs IGLOO_KEY && IGLOO_KEY="$IGLOO_KEY" claude --plugin-dir "$PWD/hooks"
```

Paste the key and press Enter, then submit a prompt in Claude Code. Use
`IGLOO_URL` to override the hosted hook URL. Claude Code continues if igloo is
unavailable. Revoke a key with `revoke_agent_key` and the key row's `id`.
