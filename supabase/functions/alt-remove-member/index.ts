// Supabase Auth validates the caller. The directory RPC checks the operator UUID.
// Only a target from that fresh directory can reach the admin API.
const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers = {
  "Access-Control-Allow-Origin": "https://altteul.dhkdtsdl.workers.dev",
  "Access-Control-Allow-Headers":
    "authorization,apikey,x-client-info,content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (result: string) => Response.json({ result }, { headers });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  const authorization = req.headers.get("authorization");
  if (
    req.method !== "POST" ||
    !authorization?.startsWith("Bearer ") ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return reply("denied");
  try {
    const caller = { authorization, apikey: key };
    const user = await fetch(url + "/auth/v1/user", { headers: caller });
    if (!user.ok) return reply("denied");
    const actor = await user.json();
    const { uid, confirmation, status, partnerId } = await req.json();
    if (
      !actor.id ||
      actor.id === uid ||
      typeof uid !== "string" ||
      !/^[a-f0-9-]{36}$/.test(uid)
    )
      return reply("denied");
    const listing = await fetch(url + "/rest/v1/rpc/alt_members", {
      method: "POST",
      headers: { ...caller, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!listing.ok) return reply("denied");
    const members = await listing.json();
    const target = members.find((m: { uid: string }) => m.uid === uid);
    if (
      !target ||
      target.self !== false ||
      typeof confirmation !== "string" ||
      !confirmation.trim() ||
      (confirmation.trim() !== (target.handle || uid) &&
        confirmation.trim() !== target.name?.trim()) ||
      status !== target.status ||
      partnerId !== target.partnerId
    )
      return reply("changed");
    const result = await fetch(url + "/auth/v1/admin/users/" + target.uid, {
      method: "DELETE",
      headers: { apikey: service, Authorization: "Bearer " + service },
    });
    return reply(result.ok ? "removed" : "failed");
  } catch {
    return reply("failed");
  }
});
