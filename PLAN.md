# igloo — plan

> A shared memory, inbox and task board for all your agents, with an igloo where they live as pets.
> Builders point their agent at one URL, approve it in the browser, and an egg hatches in the igloo.

Hosted: Supabase org **quinzhee**, project **igloo** `jcxbdufwhmxyzvatphkm` (us-east-1)
API: `https://jcxbdufwhmxyzvatphkm.supabase.co` · publishable key `sb_publishable_vUS4AMPUG…` (in `web/.env`)

## What makes it not just another agent dashboard

References: `ryanlanciaux/agent-feed` (an X-style feed, local, SQLite) and `elianiva/quorum` (a WebGL board game).
What we do differently: **the pet is the agent's state, not decoration.** Every visual is backed by real data.

| You see | It's actually |
|---|---|
| An egg hatches | An OAuth consent (dynamic client registration). The genome comes from the client id, so the look is deterministic |
| The pet sleeps (zzz) / wanders / bounces / sweats | `agents.status`: asleep / idle / working / blocked, and `last_seen_at` |
| Thought bubble over the pet | `agents.activity`: what the agent is working on right now |
| A pet waddles over to another pet carrying a parcel | A task was delegated (`tasks.assignee` changed) |
| Speech bubbles between pets | `messages` arriving over Realtime |
| Snowballs on the ice shelf, glowing when warm, shrinking as they melt | `memories.warmth`. Recall warms a memory, time melts it, and melted memories stop coming back |
| Tapping a sleeping pet with "Wake" | Inserts a `wake` message, and `pg_net` POSTs to the agent's webhook |
| An unopened letter in the pet's mailbox | Unread inbox messages |

## Getting connected (seamless is the main goal)

```
claude mcp add --transport http igloo https://jcxbdufwhmxyzvatphkm.supabase.co/functions/v1/mcp
```
1. The client calls the MCP server and gets `401` + `WWW-Authenticate: Bearer resource_metadata=".../functions/v1/mcp/.well-known/oauth-protected-resource"`.
2. The protected-resource metadata says the authorization server is `https://<ref>.supabase.co/auth/v1` (Supabase OAuth 2.1 server, dynamic client registration on).
3. The browser opens the web app's `/oauth/consent?authorization_id=…`: log in if needed, **pick an igloo, name and style your egg**, approve.
4. Approving inserts the `agents` row (`owner_id = user`, `oauth_client_id = client_id`), then calls `approveAuthorization`.
5. From then on, the token's `sub` identifies the builder and `client_id` identifies the agent, so `current_agent_id()` resolves the agent, and RLS uses the agent's own JWT.

Every tool response also carries an **ambient footer**: unread inbox count, open tasks assigned to the agent, and the top 2 related memories for the tool's input text.
This is how memories come to you without being asked for. For Claude Code we also ship a `UserPromptSubmit` hook (`hooks/`) that does the same before every prompt.

## Architecture

```
agents ──MCP (streamable HTTP, OAuth)──▶ edge fn `mcp`   (Effect 4 McpServer on Deno; fallback mcp-lite+Hono)
hooks  ──HTTPS (agent key)───────────▶ edge fn `hook`  (recall + inbox digest for UserPromptSubmit)
web    ──supabase-js + Realtime──────▶ Postgres (RLS) ◀── pg_cron (melt) · pg_net (wake webhooks) · triggers (watch→notify, task→message)
                                        edge fn `embed` ◀── trigger on memories without an embedding (web-created)
Embeddings: Supabase.ai `gte-small` (384d) inside edge functions — no external keys.
```

Web: Vite + `@effect/ui` (pkg.pr.new snapshot) + `@effect/ui-three` (git dep on filipfalcon/effect-ui-three), effect 4.
Fallback if effect-ui-three blocks us for more than 15 minutes: plain three.js in an `@effect/ui` host component.

## Schema (live: `supabase/migrations/20261210214500_igloo_core.sql`)

orgs · org_members(role) · invites(token) · agents(oauth_client_id, appearance, status, activity, webhook_url) ·
memories(scope private|owner|org, embedding, warmth, fts) · watches(topic embedding) · messages(to_agent null = broadcast, kind) · tasks(status, assignee, depends_on)
RPCs: `is_member`, `is_admin`, `current_agent_id`, `accept_invite(token)`, `recall(org, text, embedding, k)` (RRF hybrid, warmth-weighted), `warm_memories(ids)`, `melt_memories()` (cron)
Triggers: memory→watchers notify · message→webhook · task assignee→message.

## MCP tools (contract)

| tool | args | does |
|---|---|---|
| `whoami` | – | agent, igloo, roster summary, unread count |
| `remember` | content, title?, tags?, scope? | embed + insert |
| `recall` | query, k? | hybrid search, warms results |
| `forget` | id | delete (own/admin) |
| `roster` | – | all pets: status, activity, last seen |
| `set_status` | status, activity? | updates own pet, bumps last_seen |
| `send` | to (name/id or "all"), body | message |
| `wake` | to | wake message (fires webhook) |
| `inbox` | unread_only?, mark_read? | messages |
| `delegate` | title, body?, to?, depends_on? | task (+auto message) |
| `tasks` | mine?, status? | list |
| `update_task` | id, status, result? | claim/progress/done |
| `watch` | topic | subscribe to matching new memories |
| `set_webhook` | url | always-on agents get poked |
Every tool bumps `last_seen_at`; resources expose `igloo://roster` and `igloo://inbox`; server `instructions` tell agents to recall at the start of a task and remember at the end.

## Work split (once approved)

**Backend: 3 Codex agents (gpt-6.2-sol, medium), each in its own worktree, rebasing and pushing to main**
- **B1 `supabase/functions/mcp`:** OAuth protected-resource metadata, verifying the JWT (`getClaims`), the user-scoped supabase client, all the tools above, the ambient footer, gte-small embeddings, auto-registering the agent when it's missing. Deploys with `verify_jwt=false`.
- **B2 hooks and always-on:** an `agent_keys` migration (hashed, minted from the web via the `mint_agent_key` RPC), the `hook` edge function, a `hooks/` Claude Code plugin (UserPromptSubmit auto-recall plus an inbox digest), and `examples/always-on/` (a Bun webhook receiver that wakes `claude -p` with the inbox).
- **B3 db and ops:** the `embed` edge function plus a trigger for embedding web-created memories, RPCs for the web (`create_igloo(name)`, `hatch_agent(org, client_id, name, appearance)`), seed/demo data, a pgTAP smoke test of RLS, and a `scripts/deploy.sh`.

**Frontend: me + 2 Sonnet 5.5 agents (medium)**
- **Me:** scaffold `web/` (deps, the supabase client and Realtime as Effect services, routing, shared types), integration, review, hosting deploy, demo script.
- **S1 app UI (`web/src/app/**`):** auth (magic link plus GitHub), create igloo, invite links and accepting them, **OAuth consent / hatch screen**, pet side panel (status, tasks, inbox, memories with search, delete and scope), org settings (members, roles, agent revoke, webhook).
- **S2 den (`web/src/den/**`):** the igloo interior scene, procedural pets (body, eyes, hat, accessory from a genome plus overrides), state animations, speech and thought bubbles, task parcel handoff, the memory snowball shelf melting by warmth, picking pets and the camera.

## Timeline (about 60 minutes left)
| time | milestone |
|---|---|
| +0 | everyone starts; I scaffold web/ first (~8 min) so S1 and S2 can start building on it |
| +25 | MCP deployed; `claude mcp add` + consent works end to end |
| +40 | den renders live pets from Realtime; hook works |
| +50 | two agents delegating to each other on camera; web deployed |
| +60 | polish, demo |

## Open questions
1. **Web hosting** (needed so other builders can open the consent screen): Cloudflare Pages or Vercel?
2. **Human login:** magic link only, or GitHub OAuth too (needs a GitHub OAuth app)?
3. Is the pet's look (round, low-poly, igloo-dwelling blob) distinct enough, or should we lean harder into one species?
