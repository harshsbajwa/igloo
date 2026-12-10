import type {
  PostgrestSingleResponse,
  SupabaseClient,
} from "@supabase/supabase-js";

export interface Claims {
  sub: string;
  email?: string;
  client_id?: string;
}

export interface Agent {
  id: string;
  org_id: string;
  name: string;
  kind: string;
  status: string;
  activity: string | null;
  always_on: boolean;
  last_seen_at: string | null;
}

export const agentFields =
  "id,org_id,name,kind,status,activity,always_on,last_seen_at";

export function checked<T>(response: PostgrestSingleResponse<T>): T {
  if (response.error) throw response.error;
  return response.data;
}

export async function resolveAgent(
  db: SupabaseClient,
  claims: Claims,
  clientName?: string,
): Promise<Agent> {
  // OAuth client IDs are UUIDs. The synthetic ID keeps password-based CLI logins
  // distinct from OAuth pets and lets the existing unique constraint deduplicate retries.
  const clientId = claims.client_id ?? `cli:${claims.sub}`;
  const current = checked(await db.rpc("current_agent_id"));
  const existing = checked(
    await db.from("agents").select(agentFields)
      .eq("owner_id", claims.sub).eq(
        current ? "id" : "oauth_client_id",
        current ?? clientId,
      )
      .maybeSingle(),
  );
  if (existing) return existing;

  const membership = checked(
    await db.from("org_members").select("org_id")
      .eq("user_id", claims.sub).order("created_at").order("org_id").limit(1)
      .maybeSingle(),
  );
  const orgId = membership?.org_id ?? await createIgloo(db, claims);
  const inserted = await db.from("agents").insert({
    org_id: orgId,
    oauth_client_id: clientId,
    name: claims.client_id ? (clientName || claims.client_id) : "cli",
    status: "idle",
  }).select(agentFields).single();
  if (inserted.error?.code === "23505") {
    return checked(
      await db.from("agents").select(agentFields)
        .eq("owner_id", claims.sub).eq("oauth_client_id", clientId).single(),
    );
  }
  return checked(inserted);
}

async function createIgloo(
  db: SupabaseClient,
  claims: Claims,
): Promise<string> {
  const slug = `igloo-${claims.sub}`;
  const localPart = claims.email?.split("@")[0] || "builder";
  const result = await db.from("orgs").insert({
    name: `${localPart}'s igloo`,
    slug,
  })
    .select("id").single();
  if (result.error?.code === "23505") {
    return checked(
      await db.from("orgs").select("id").eq("slug", slug)
        .eq("created_by", claims.sub).single(),
    ).id;
  }
  return checked(result).id;
}

export async function touchAgent(
  db: SupabaseClient,
  agent: Agent,
): Promise<Agent> {
  const lastSeen = new Date().toISOString();
  // The status predicate avoids overwriting a concurrent explicit status change.
  const woke = checked(
    await db.from("agents").update({ status: "idle", last_seen_at: lastSeen })
      .eq("id", agent.id).eq("org_id", agent.org_id).eq("status", "asleep")
      .select(agentFields).maybeSingle(),
  );
  if (woke) return woke;
  return checked(
    await db.from("agents").update({ last_seen_at: lastSeen })
      .eq("id", agent.id).eq("org_id", agent.org_id).select(agentFields)
      .single(),
  );
}
