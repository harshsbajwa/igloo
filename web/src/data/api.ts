// Plain async operations over supabase-js. Every op throws on error; `callOp` wraps them in a result.
import { supabase } from "./supabase.ts"
import type { Appearance } from "./types.ts"

type Args = Record<string, any>
const must = (r: { data: any; error: { message: string; code?: string | undefined } | null }): any => {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code })
  return r.data
}
const slugify = (s: string) =>
  (s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "igloo") + "-" + Math.random().toString(36).slice(2, 6)
const uid = async () => {
  const { data } = await supabase.auth.getUser()
  if (!data.user) throw new Error("not signed in")
  return data.user.id
}
const idOf = (d: unknown): string | null =>
  typeof d === "string" ? d : d && typeof d === "object" && "id" in d ? String((d as { id: unknown }).id) : null

const snapshotSelects = async (org: string) => {
  const [agents, memories, messages, tasks, members, invites, neighbors, visitors, knownOrgs] = await Promise.all([
    supabase.from("agents").select("*").eq("org_id", org).order("created_at"),
    supabase.from("memories").select("id,org_id,agent_id,author_id,scope,title,content,tags,warmth,recall_count,last_recalled_at,created_at").eq("org_id", org).order("created_at", { ascending: false }).limit(300),
    supabase.from("messages").select("*").eq("org_id", org).order("created_at", { ascending: false }).limit(200),
    supabase.from("tasks").select("*").eq("org_id", org).order("created_at", { ascending: false }).limit(200),
    supabase.from("org_members").select("*").eq("org_id", org),
    supabase.from("invites").select("*").eq("org_id", org).is("accepted_at", null),
    supabase.from("neighbors").select("*").or(`from_org.eq.${org},to_org.eq.${org}`),
    supabase.from("visitors").select("*").eq("host_org", org),
    supabase.from("orgs").select("id,name,slug")
  ])
  return {
    agents: must(agents), memories: must(memories), messages: must(messages), tasks: must(tasks),
    members: must(members), invites: invites.error ? [] : invites.data,
    neighbors: neighbors.data ?? [], visitors: visitors.data ?? [], knownOrgs: knownOrgs.data ?? []
  }
}

const ops: Record<string, (a: Args) => Promise<unknown>> = {
  listOrgs: async () => must(await supabase.from("orgs").select("*").order("created_at")),
  snapshot: async ({ org }) => {
    const rpc = await supabase.rpc("igloo_snapshot", { p_org: org })
    const d = rpc.data as Record<string, unknown> | null
    const sel = await snapshotSelects(org) // members/invites aren't guaranteed by the RPC
    if (!rpc.error && d && Array.isArray(d.agents)) {
      return { ...sel, ...(d as object), neighbors: sel.neighbors, visitors: sel.visitors, knownOrgs: sel.knownOrgs, members: Array.isArray(d.members) ? d.members : sel.members, invites: Array.isArray(d.invites) ? d.invites : sel.invites }
    }
    return sel
  },
  visitSnapshot: async ({ org }) => {
    const [agents, visitors] = await Promise.all([
      supabase.from("agents").select("*").eq("org_id", org),
      supabase.from("visitors").select("*").eq("host_org", org)
    ])
    return { orgId: org, agents: must(agents), visitors: visitors.data ?? [] }
  },
  renameOrg: async ({ id, name }) => must(await supabase.from("orgs").update({ name }).eq("id", id)),
  befriend: async ({ org, slug }) => must(await supabase.rpc("befriend", { p_org: org, p_slug: slug })),
  acceptNeighbor: async ({ id }) => must(await supabase.rpc("accept_neighbor", { p_id: id })),
  sendHome: async ({ id }) => must(await supabase.from("tasks").update({ status: "dropped" }).eq("id", id)),
  helpTask: async ({ id, agent }) => must(await supabase.from("tasks").update({ assignee: agent, status: "claimed" }).eq("id", id)),
  createIgloo: async ({ name }) => {
    const rpc = await supabase.rpc("create_igloo", { p_name: name })
    if (!rpc.error) {
      const id = idOf(rpc.data)
      if (id) return id
    }
    const row = must(await supabase.from("orgs").insert({ name, slug: slugify(name) }).select("id").single())
    return row.id
  },
  signInGithub: async () => {
    sessionStorage.setItem("igloo.return", location.pathname + location.search)
    must(await supabase.auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: location.origin + location.pathname + location.search }
    }) as never)
    return null
  },
  signInOtp: async ({ email }) => {
    sessionStorage.setItem("igloo.return", location.pathname + location.search)
    must(await supabase.auth.signInWithOtp({
      email, options: { emailRedirectTo: location.origin + location.pathname + location.search }
    }) as never)
    return null
  },
  signOut: async () => { await supabase.auth.signOut(); return null },
  getAuthDetails: async ({ id }) => {
    const d = must(await supabase.auth.oauth.getAuthorizationDetails(id))
    if ("redirect_url" in d) { location.assign(d.redirect_url) }
    return d
  },
  approve: async ({ id }) => {
    const d = must(await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }))
    location.assign(d.redirect_url)
    return d.redirect_url
  },
  deny: async ({ id }) => {
    const d = must(await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true }))
    location.assign(d.redirect_url)
    return d.redirect_url
  },
  hatch: async ({ org, clientId, name, kind, appearance }) => {
    const rpc = await supabase.rpc("hatch_agent", {
      p_org: org, p_client_id: clientId, p_name: name, p_kind: kind, p_appearance: appearance
    })
    if (!rpc.error) return idOf(rpc.data) ?? "ok"
    const ins = await supabase.from("agents")
      .insert({ org_id: org, oauth_client_id: clientId, name, kind, appearance }).select("id").single()
    if (!ins.error) return ins.data.id
    if (ins.error.code === "23505") {
      const upd = await supabase.from("agents").update({ org_id: org, name, kind, appearance })
        .eq("oauth_client_id", clientId).eq("owner_id", await uid()).select("id").single()
      return must(upd).id
    }
    throw new Error(ins.error.message)
  },
  sendMessage: async ({ org, agent, body, kind }) =>
    must(await supabase.from("messages").insert({
      org_id: org, to_agent: agent, from_user: await uid(), kind: kind ?? "chat", body
    })),
  updateAgent: async ({ id, patch }) => must(await supabase.from("agents").update(patch as Args).eq("id", id)),
  deleteAgent: async ({ id }) => must(await supabase.from("agents").delete().eq("id", id)),
  setMemoryScope: async ({ id, scope }) => must(await supabase.from("memories").update({ scope }).eq("id", id)),
  deleteMemory: async ({ id }) => must(await supabase.from("memories").delete().eq("id", id)),
  createInvite: async ({ org, email, role }) => {
    const rpc = await supabase.rpc("create_invite", { p_org: org, p_email: email || null, p_role: role })
    if (!rpc.error) {
      const d = rpc.data as unknown
      if (typeof d === "string") return d
      if (d && typeof d === "object" && "token" in d) return String((d as { token: unknown }).token)
    }
    const row = must(await supabase.from("invites").insert({ org_id: org, email: email || null, role }).select("token").single())
    return row.token
  },
  acceptInvite: async ({ token }) => {
    const org = idOf(must(await supabase.rpc("accept_invite", { invite_token: token })))
    if (org) localStorage.setItem("igloo.org", org)
    location.assign("/")
    return org
  },
  updateMember: async ({ org, user, role }) =>
    must(await supabase.from("org_members").update({ role }).eq("org_id", org).eq("user_id", user)),
  removeMember: async ({ org, user }) =>
    must(await supabase.from("org_members").delete().eq("org_id", org).eq("user_id", user)),
  revokeInvite: async ({ id }) => must(await supabase.from("invites").delete().eq("id", id))
}

export interface OpResult { readonly ok: boolean; readonly data: unknown; readonly error: string | null }

export const callOp = async (op: string, args: unknown): Promise<OpResult> => {
  try {
    const fn = ops[op]
    if (!fn) throw new Error(`unknown op ${op}`)
    return { ok: true, data: await fn((args ?? {}) as Args), error: null }
  } catch (e) {
    return { ok: false, data: null, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Deterministic look from a client id so the same agent always hatches the same pet. */
export const genomeFromId = (id: string): Appearance => {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  const u = h >>> 0
  const hats = ["none", "beanie", "tophat", "crown", "headphones"] as const
  const eyes = ["round", "sleepy", "star"] as const
  const acc = ["none", "scarf", "bowtie"] as const
  return { species: "blob", hue: u % 360, hat: hats[(u >> 3) % hats.length]!, eyes: eyes[(u >> 7) % eyes.length]!, accessory: acc[(u >> 11) % acc.length]! }
}
