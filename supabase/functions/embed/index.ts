import { timingSafeEqual } from "node:crypto";

declare const Supabase: {
  ai: {
    Session: new (model: "gte-small") => {
      run(
        text: string,
        options: { mean_pool: boolean; normalize: boolean },
      ): Promise<ArrayLike<number>>;
    };
  };
};

const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const url = Deno.env.get("SUPABASE_URL");
const encoder = new TextEncoder();
const expectedKey = encoder.encode(serviceKey ?? "");
const uuidPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let session: InstanceType<typeof Supabase.ai.Session> | undefined;

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  if (!serviceKey || !url) {
    return new Response(null, { status: 503 });
  }

  const key = encoder.encode(request.headers.get("x-igloo-embed-key") ?? "");
  if (key.length !== expectedKey.length || !timingSafeEqual(key, expectedKey)) {
    return new Response(null, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const { table, id } = payload ?? {};
  if (
    (table !== "memories" && table !== "watches") ||
    typeof id !== "string" || !uuidPattern.test(id)
  ) {
    return new Response(null, { status: 400 });
  }

  try {
    const endpoint = new URL(`/rest/v1/${table}`, url);
    endpoint.searchParams.set("id", `eq.${id}`);
    endpoint.searchParams.set("embedding", "is.null");
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
    };
    const query = new URL(endpoint);
    query.searchParams.set(
      "select",
      table === "memories" ? "title,content" : "topic",
    );
    const read = await fetch(query, { headers });
    if (!read.ok) throw new Error(`Read failed (HTTP ${read.status})`);

    const [row] = await read.json();
    if (!row) return new Response(null, { status: 204 });

    const text = table === "memories"
      ? [row.title, row.content].filter(Boolean).join("\n")
      : row.topic;
    session ??= new Supabase.ai.Session("gte-small");
    const embedding = Array.from(
      await session.run(text, { mean_pool: true, normalize: true }),
    );

    const write = await fetch(endpoint, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ embedding: JSON.stringify(embedding) }),
    });
    if (!write.ok) throw new Error(`Write failed (HTTP ${write.status})`);

    return new Response(null, { status: 204 });
  } catch (error) {
    console.error(
      "Embedding failed",
      table,
      id,
      error instanceof Error ? error.message : "Unexpected error",
    );
    return new Response(null, { status: 500 });
  }
});
