// Air-Pro Tech AI function. In Supabase: Edge Functions > Deploy a new function > Via Editor.
// Name it exactly:  ai   Then replace all the code in the editor with this file and tap Deploy.
// It needs one secret, ANTHROPIC_API_KEY (Edge Functions > Secrets).
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await sb.auth.getUser(auth.replace("Bearer ", ""));
    if (!user) return json({ error: "Not signed in" }, 401);
    const { data: p } = await sb.from("profiles").select("role").eq("id", user.id).single();
    if (!p || !["owner", "tech"].includes(p.role)) return json({ error: "Not approved yet" }, 403);

    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "ANTHROPIC_API_KEY secret is missing" }, 500);

    const b = await req.json();
    const body: Record<string, unknown> = {
      model: MODELS.has(b.model) ? b.model : "claude-opus-5-5",
      max_tokens: Math.min(Number(b.max_tokens) || 4096, 8000),
      messages: b.messages,
    };
    if (b.system) body.system = b.system;
    if (Array.isArray(b.tools) && b.tools.length) body.tools = b.tools;

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return new Response(await r.text(), { status: r.status, headers: { ...cors, "content-type": "application/json" } });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
