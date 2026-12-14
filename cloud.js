// Only the two pre-created Supabase accounts allowed by row security can open this book.
let client;
let cloudPending = false,
  connected = false;
async function cloudApi(data) {
  if (data) {
    const { data: updated, error } = await client
      .from("family_book")
      .update({ rev: data.rev + 1, db: data.db })
      .eq("id", 1)
      .eq("rev", data.rev)
      .select("rev")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw Error("409");
    return updated;
  }
  const { data: book, error } = await client
    .from("family_book")
    .select("rev,db")
    .eq("id", 1)
    .single();
  if (error) throw error;
  return { rev: book.rev, db: book.db ?? { cats: base, rows: [], events: [] } };
}
function loginPage(message = "") {
  $("header > div > button").hidden = true;
  $("header > div > button").style.display = "none";
  $("nav").innerHTML = "";
  $("main").innerHTML =
    `<section style="max-width:420px;margin:9vh auto"><h2>우리 가계부 로그인</h2><p class="muted space">등록한 두 계정만 사용할 수 있어요.</p><form onsubmit="signIn(event)"><label for=email>이메일</label><input type=email autocomplete=username required id=email class=field><label for=password>비밀번호</label><input type=password autocomplete=current-password required class=field id=password><button class="primary wide">로그인</button></form><p class="red space" id=loginError>${message}</p></section>`;
}
async function signIn(e) {
  e.preventDefault();
  const b = e.target.querySelector("button");
  b.disabled = true;
  try {
    const { error } = await client.auth.signInWithPassword({
      email: $("#email").value.trim(),
      password: $("#password").value,
    });
    if (error) throw error;
    location.reload();
  } catch {
    $("#loginError").textContent =
      "이메일, 비밀번호와 연결 상태를 확인해 주세요.";
    b.disabled = false;
  }
}
async function signOut() {
  await client.auth.signOut({ scope: "local" });
  location.reload();
}
async function startCloud() {
  try {
    const config = CLOUD.url && CLOUD.key ? CLOUD : await (await fetch('/config.json',{cache:'no-store'})).json();
    if (!config.url || !config.key) throw Error('Missing configuration');
    client = supabase.createClient(config.url, config.key, {auth:{detectSessionInUrl:false}});
  } catch {
    $('header > div > button').style.display='none';
    $('main').innerHTML='<section class=space><h2>Supabase 연결 설정이 필요해요</h2><p class=space>Cloudflare Workers의 Settings → Variables and Secrets에서 SUPABASE_URL과 SUPABASE_PUBLISHABLE_KEY를 확인한 뒤 다시 열어 주세요.</p><button class="wide soft space" onclick="location.reload()">다시 확인</button></section>';
    return;
  }
  $("header > div > button").style.display = "none";
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) return loginPage();
  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") location.reload();
  });
  room = "cloud";
  await sync(true);
  if (!connected) return;
  $("header > div > button").style.display = "";
  $("header > div > button").hidden = false;
  client
    .channel("family")
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "family_book" },
      (x) => {
        if (x.new.rev > rev) {
          cloudPending = true;
          sync();
        }
      },
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") sync();
    });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
  setInterval(() => {
    if (cloudPending && !document.hidden) sync();
  }, 3000);
  setInterval(() => {
    if (!document.hidden) sync();
  }, 120000);
}
