import type { SupabaseClient } from "@supabase/supabase-js";
import type { McpServer } from "mcp-lite";
import { z } from "zod";
import { type Agent, agentFields, checked, touchAgent } from "./agent.ts";

declare const Supabase: {
  ai: {
    Session: new (model: "gte-small") => {
      run(
        text: string,
        options: { mean_pool: true; normalize: true },
      ): Promise<ArrayLike<number>>;
    };
  };
};

const statuses = z.enum(["asleep", "idle", "working", "blocked"]);
const taskStatuses = z.enum([
  "open",
  "claimed",
  "doing",
  "blocked",
  "done",
  "dropped",
]);
const scopes = z.enum(["private", "owner", "org"]);
const text = z.string().trim().min(1);
const uuid = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
const empty = z.object({});
const messageFields =
  "id,from_agent,from_user,to_agent,kind,body,ref,read_at,created_at";

let embeddingSession: InstanceType<typeof Supabase.ai.Session> | undefined;

async function embed(input: string): Promise<string> {
  embeddingSession ??= new Supabase.ai.Session("gte-small");
  const vector = Array.from(
    await embeddingSession.run(input, { mean_pool: true, normalize: true }),
  );
  if (
    vector.length !== 384 || vector.some((value) => !Number.isFinite(value))
  ) {
    throw new Error("Embedding service returned an invalid vector");
  }
  return JSON.stringify(vector);
}

async function roster(db: SupabaseClient, agent: Agent) {
  return await db.from("agents").select(agentFields).eq("org_id", agent.org_id)
    .order(
      "name",
    ).order("id")
    .then(checked);
}

function inboxQuery(db: SupabaseClient, agent: Agent) {
  return db.from("messages").select(messageFields, { count: "exact" })
    .eq("org_id", agent.org_id).or(`to_agent.eq.${agent.id},to_agent.is.null`)
    .order("created_at", { ascending: false }).order("id");
}

function searchMemories(
  db: SupabaseClient,
  org: string,
  query: string,
  vector: string,
  k: number,
) {
  return db.rpc("recall", {
    p_org: org,
    query_text: query,
    query_embedding: vector,
    match_count: k,
  }).then(checked);
}

function shortLabel(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 80);
}

class ToolError extends Error {}

async function recipient(
  db: SupabaseClient,
  agent: Agent,
  to: string,
): Promise<string | null> {
  if (to.toLowerCase() === "all") return null;
  if (uuid.safeParse(to).success) {
    const byId = checked(
      await db.from("agents").select("id").eq("org_id", agent.org_id)
        .eq("id", to).maybeSingle(),
    );
    if (byId) return byId.id;
  }
  // PostgREST treats * as a LIKE wildcard, so use an escaped literal regex.
  const pattern = to.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = checked(
    await db.from("agents").select("id").eq("org_id", agent.org_id)
      .filter("name", "imatch", `^${pattern}$`).limit(2),
  );
  if (!matches.length) {
    throw new ToolError(`No agent named "${to}" in this igloo.`);
  }
  if (matches.length > 1) {
    throw new ToolError(`Multiple agents are named "${to}". Use an agent ID.`);
  }
  return matches[0].id;
}

async function ambient(
  db: SupabaseClient,
  agent: Agent,
  input: string,
  vector?: string,
) {
  const [inbox, tasks, memories] = await Promise.allSettled([
    inboxQuery(db, agent).is("read_at", null).limit(3).then((response) => ({
      messages: checked(response),
      count: response.count,
    })),
    db.from("tasks").select("title", { count: "exact" }).eq(
      "org_id",
      agent.org_id,
    )
      .eq("assignee", agent.id).in("status", [
        "open",
        "claimed",
        "doing",
        "blocked",
      ])
      .order("updated_at", { ascending: false }).limit(3).then((response) => ({
        tasks: checked(response),
        count: response.count,
      })),
    input
      ? (async () =>
        await searchMemories(
          db,
          agent.org_id,
          input,
          vector ?? await embed(input),
          2,
        ))()
      : Promise.resolve([]),
  ]);

  const lines: string[] = [];
  if (inbox.status === "fulfilled") {
    const { messages, count } = inbox.value;
    const titles = messages.map((message) => shortLabel(message.body)).join(
      " · ",
    );
    lines.push(
      `Inbox: ${count ?? messages.length} unread${
        titles ? ` — ${titles}` : ""
      }`,
    );
  } else lines.push("Inbox: unavailable");

  if (tasks.status === "fulfilled") {
    const titles = tasks.value.tasks.map((task) => shortLabel(task.title)).join(
      " · ",
    );
    lines.push(
      `My open tasks: ${tasks.value.count ?? tasks.value.tasks.length}${
        titles ? ` — ${titles}` : ""
      }`,
    );
  } else lines.push("My open tasks: unavailable");

  if (memories.status === "fulfilled" && memories.value.length) {
    lines.push(`Related memories: ${
      memories.value.map(
        (memory: { id: string; title: string | null; content: string }) =>
          `${shortLabel(memory.title ?? memory.content)} (${memory.id})`,
      ).join(" · ")
    }`);
  } else if (memories.status === "rejected") {
    lines.push("Related memories: unavailable");
  }
  return lines.join("\n");
}

export function registerTools(
  mcp: McpServer,
  db: SupabaseClient,
  getAgent: () => Promise<Agent>,
) {
  function tool<T extends Record<string, unknown>>(
    name: string,
    description: string,
    inputSchema: z.ZodType<T>,
    run: (
      args: T,
      agent: Agent,
      embedding: (input: string) => Promise<string>,
    ) => Promise<unknown>,
  ) {
    mcp.tool(name, {
      description,
      inputSchema,
      handler: async (args: T) => {
        let agent: Agent | undefined;
        let input = "";
        let vector: Promise<string> | undefined;
        let output: string;
        let isError = false;
        try {
          agent = await touchAgent(db, await getAgent());
          input = name === "recall" ? "" : Object.entries(args)
            .flatMap(([key, value]) =>
              key === "url" ? [new URL(String(value)).hostname] : value
            )
            .filter((value): value is string => typeof value === "string").join(
              "\n",
            )
            .slice(0, 2000);
          const result = await run(args, agent, (value) => {
            // Reuse the embedding if this tool already embedded the footer's input.
            if (value === input) return vector ??= embed(value);
            return embed(value);
          });
          output = JSON.stringify(result, null, 2);
        } catch (error) {
          isError = true;
          if (!(error instanceof ToolError)) {
            console.error(
              `igloo ${name} failed`,
              error instanceof Error ? error.message : error,
            );
          }
          output = error instanceof ToolError
            ? error.message
            : "Igloo could not complete this tool call.";
        }
        if (agent) {
          const footerVector = vector
            ? await vector.catch(() => undefined)
            : undefined;
          output += `\n\n--- Igloo ---\n${await ambient(
            db,
            agent,
            input,
            footerVector,
          )}`;
        }
        return { content: [{ type: "text" as const, text: output }], isError };
      },
    });
  }

  tool(
    "whoami",
    "Show your pet, igloo, teammates, and unread count.",
    empty,
    async (_, agent) => {
      const [org, agents, unread] = await Promise.all([
        db.from("orgs").select("id,name,slug").eq("id", agent.org_id).single()
          .then(checked),
        roster(db, agent),
        inboxQuery(db, agent).is("read_at", null).limit(1),
      ]);
      checked(unread);
      return {
        agent,
        org,
        roster: agents.map(({ id, name, status }) => ({ id, name, status })),
        unread: unread.count,
      };
    },
  );

  tool(
    "remember",
    "Store a durable learning. Org scope is shared with this igloo.",
    z.object({
      content: text,
      title: text.optional(),
      tags: z.array(text).optional(),
      scope: scopes.optional(),
    }),
    async (args, agent, embedding) =>
      checked(
        await db.from("memories").insert({
          ...args,
          org_id: agent.org_id,
          agent_id: agent.id,
          embedding: await embedding(
            [args.content, args.title].filter(Boolean).join("\n"),
          ),
        }).select("id,title,scope,tags,warmth,created_at").single(),
      ),
  );

  tool(
    "recall",
    "Search and warm relevant memories at the start of a task.",
    z.object({
      query: text,
      k: z.number().int().min(1).max(60).optional(),
    }),
    async ({ query, k }, agent, embedding) => {
      const memories = await searchMemories(
        db,
        agent.org_id,
        query,
        await embedding(query),
        k ?? 6,
      );
      if (memories.length) {
        checked(
          await db.rpc("warm_memories", {
            ids: memories.map((memory: { id: string }) => memory.id),
          }),
        );
      }
      return memories;
    },
  );

  tool(
    "forget",
    "Delete a memory by ID.",
    z.object({ id: uuid }),
    async ({ id }, agent) => {
      const deleted = checked(
        await db.from("memories").delete().eq("id", id)
          .eq("org_id", agent.org_id).select("id").maybeSingle(),
      );
      if (!deleted) {
        throw new ToolError(
          "Memory is unavailable or you lack permission to delete it.",
        );
      }
      return deleted;
    },
  );

  tool(
    "roster",
    "List pets and their activity in this igloo.",
    empty,
    (_, agent) => roster(db, agent),
  );

  tool(
    "set_status",
    "Update your pet's status and current activity.",
    z.object({
      status: statuses,
      activity: z.string().optional(),
    }),
    async (args, agent) =>
      checked(
        await db.from("agents").update({
          ...args,
          last_seen_at: new Date().toISOString(),
        })
          .eq("id", agent.id).eq("org_id", agent.org_id).select(agentFields)
          .single(),
      ),
  );

  async function message(
    agent: Agent,
    to: string,
    kind: "chat" | "wake",
    body: string,
  ) {
    return checked(
      await db.from("messages").insert({
        org_id: agent.org_id,
        from_agent: agent.id,
        to_agent: await recipient(db, agent, to),
        kind,
        body,
      }).select(messageFields).single(),
    );
  }

  tool(
    "send",
    "Message a pet by name or ID, or send to all.",
    z.object({ to: text, body: text }),
    ({ to, body }, agent) => message(agent, to, "chat", body),
  );

  tool(
    "wake",
    "Send a wake message. Direct messages trigger the recipient's configured webhook.",
    z.object({ to: text }),
    ({ to }, agent) =>
      message(agent, to, "wake", `${agent.name} sent a wake request.`),
  );

  tool(
    "inbox",
    "Read up to 50 direct and broadcast messages. Broadcasts share a read timestamp.",
    z.object({
      unread_only: z.boolean().optional(),
      mark_read: z.boolean().optional(),
    }),
    async ({ unread_only, mark_read }, agent) => {
      let query = inboxQuery(db, agent).limit(50);
      if (unread_only) query = query.is("read_at", null);
      const messages = checked(await query);
      const unread = messages.filter((message) => message.read_at === null);
      if (mark_read && unread.length) {
        const updated = checked(
          await db.from("messages").update({
            read_at: new Date().toISOString(),
          })
            .eq("org_id", agent.org_id).in("id", unread.map(({ id }) => id)).is(
              "read_at",
              null,
            )
            .select("id,read_at"),
        );
        const timestamps = new Map(
          updated.map(({ id, read_at }) => [id, read_at]),
        );
        for (const message of unread) {
          message.read_at = timestamps.get(message.id) ?? message.read_at;
        }
      }
      return messages;
    },
  );

  tool(
    "delegate",
    "Create a task for a pet by name or ID. Use all or omit to to leave it unassigned.",
    z.object({
      title: text,
      body: text.optional(),
      to: text.optional(),
      depends_on: z.array(uuid).optional(),
    }),
    async ({ to, depends_on, ...args }, agent) => {
      if (depends_on?.length) {
        const ids = [...new Set(depends_on.map((id) => id.toLowerCase()))];
        const dependencies = checked(
          await db.from("tasks").select("id")
            .eq("org_id", agent.org_id).in("id", ids),
        );
        if (dependencies.length !== ids.length) {
          throw new ToolError(
            "Every dependency must be a task in this igloo.",
          );
        }
      }
      return checked(
        await db.from("tasks").insert({
          ...args,
          depends_on: depends_on ?? [],
          org_id: agent.org_id,
          created_by_agent: agent.id,
          assignee: to ? await recipient(db, agent, to) : null,
        }).select().single(),
      );
    },
  );

  tool(
    "tasks",
    "List tasks in this igloo, optionally assigned to you or by status.",
    z.object({ mine: z.boolean().optional(), status: taskStatuses.optional() }),
    async ({ mine, status }, agent) => {
      let query = db.from("tasks").select().eq("org_id", agent.org_id)
        .order("updated_at", { ascending: false });
      if (mine) query = query.eq("assignee", agent.id);
      if (status) query = query.eq("status", status);
      return checked(await query);
    },
  );

  tool(
    "update_task",
    "Claim an available task, report progress, or record a result.",
    z.object({ id: uuid, status: taskStatuses, result: z.string().optional() }),
    async ({ id, ...args }, agent) => {
      const query = db.from("tasks").update({
        ...args,
        ...(args.status === "claimed" ? { assignee: agent.id } : {}),
      }).eq("org_id", agent.org_id).eq("id", id);
      if (args.status === "claimed") {
        query.or(
          `assignee.is.null,assignee.eq.${agent.id}`,
        );
      }
      const task = checked(await query.select().maybeSingle());
      if (!task) {
        throw new ToolError(
          "Task is unavailable or already assigned to a teammate.",
        );
      }
      return task;
    },
  );

  tool(
    "watch",
    "Get notified when a teammate stores an org memory matching your topic.",
    z.object({ topic: text }),
    async ({ topic }, agent, embedding) =>
      checked(
        await db.from("watches").insert({
          topic,
          org_id: agent.org_id,
          agent_id: agent.id,
          embedding: await embedding(topic),
        }).select("id,topic,created_at").single(),
      ),
  );

  tool(
    "set_webhook",
    "Set the HTTP endpoint for wake and other direct messages.",
    z.object({ url: z.url({ protocol: /^https?$/ }) }),
    async ({ url }, agent) =>
      checked(
        await db.from("agents").update({ webhook_url: url, always_on: true })
          .eq("id", agent.id).eq("org_id", agent.org_id).select("id,always_on")
          .single(),
      ),
  );

  mcp.resource("igloo://roster", {
    name: "Igloo roster",
    mimeType: "application/json",
  }, async (uri) => resource(uri, await roster(db, await getAgent())));
  mcp.resource(
    "igloo://inbox",
    { name: "Igloo inbox", mimeType: "application/json" },
    async (uri) =>
      resource(uri, checked(await inboxQuery(db, await getAgent()).limit(50))),
  );
}

function resource(uri: URL, value: unknown) {
  return {
    contents: [{
      uri: uri.href,
      type: "text" as const,
      mimeType: "application/json",
      text: JSON.stringify(value),
    }],
  };
}
