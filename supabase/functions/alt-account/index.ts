// Public entry for password login, registration and single-use recovery.
// The admin credential stays in the Edge runtime. Only fixed Auth routes are called.
const base = Deno.env.get("SUPABASE_URL");
const admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const anon = Deno.env.get("SUPABASE_ANON_KEY");
const headers = {
  "Access-Control-Allow-Origin": "https://altteul.dhkdtsdl.workers.dev",
  "Access-Control-Allow-Headers":
    "authorization,apikey,x-client-info,content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (data) => Response.json(data, { headers });
async function call(path, payload, method = "POST", key = admin) {
  const res = await fetch(base + path, {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, status: res.status, data: await res.json() };
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (
    req.method !== "POST" ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "invalid" });
  try {
    const { op, handle, password, name, code } = await req.json();
    if (
      !["register", "login", "recover"].includes(op) ||
      typeof password !== "string" ||
      !password ||
      password.length > 256
    )
      return reply({ error: "invalid" });
    if (
      op !== "login" &&
      (password.length < 8 || new TextEncoder().encode(password).length > 72)
    )
      return reply({ error: "password" });
    const id = typeof handle === "string" ? handle.trim().toLowerCase() : "";
    if (
      op === "recover"
        ? typeof code !== "string" || !/^[a-f0-9]{32}$/.test(code)
        : !/^[a-z0-9_]{4,24}$/.test(id)
    )
      return reply({ error: "invalid" });
    const ip =
      req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
    const bucket =
      op +
      ":" +
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip)),
        ),
      ).join(".");
    const lookup = () =>
      call("/rest/v1/rpc/alt_gateway", {
        op,
        val: op === "recover" ? code : id,
        bucket,
      });
    const found = await lookup();
    if (!found.ok) return reply({ error: "offline" });
    if (found.data.limited) return reply({ error: "limit" });
    let email = found.data.email;
    if (op === "recover") {
      if (!found.data.id) return reply({ error: "code" });
      const reset = await call(
        "/auth/v1/admin/users/" + found.data.id,
        { password },
        "PUT",
      );
      return reply(
        reset.ok ? { handle: found.data.handle } : { error: "reset" },
      );
    }
    if (op === "register") {
      if (email) return reply({ error: "taken" });
      if (typeof name !== "string" || !name.trim() || name.length > 20)
        return reply({ error: "invalid" });
      email = crypto.randomUUID() + "@accounts.invalid";
      const created = await call("/auth/v1/admin/users", {
        email,
        password,
        email_confirm: true,
        app_metadata: { alt_handle: id },
        user_metadata: { altteul_name: name.trim() },
      });
      if (!created.ok)
        return reply({
          error: (await lookup()).data?.email ? "taken" : "create",
        });
    }
    if (!email) return reply({ error: "credentials" });
    const login = await call(
      "/auth/v1/token?grant_type=password",
      { email, password },
      "POST",
      anon,
    );
    if (!login.ok)
      return reply({
        error:
          op === "register"
            ? "registered"
            : login.status === 429
              ? "limit"
              : "credentials",
      });
    return reply({
      access_token: login.data.access_token,
      refresh_token: login.data.refresh_token,
    });
  } catch {
    return reply({ error: "offline" });
  }
});
