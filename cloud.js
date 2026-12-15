let client;
let cloudPending = false,
  connected = false;
async function legacyApi(data) {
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
let upgraded = false,
  paired = false,
  emailAddress = "",
  loaded = "",
  prior = 0,
  counts = {},
  refreshing = false;
const inviteKey = "alt-invite-v2",
  hexToken = /^[a-f0-9]{32}$/;
const pendingInvite = () => localStorage.getItem(inviteKey) || "";
const appURL = location.origin + "/";
const headerControl = () => $("header > div > button");
async function rpc(op, p = {}) {
  const { data, error } = await client.rpc("alt_api", { op, p });
  if (error) throw error;
  return data;
}
function accountScreen(heading, body) {
  headerControl().hidden = true;
  $("nav").innerHTML = "";
  $("main").innerHTML =
    `<section class="account"><h2>${heading}</h2>${body}<p id="statusText" class="space" role=status></p></section>`;
}
function report(message) {
  const el = $("#statusText");
  if (el) el.textContent = message;
}
function forgetInvite() {
  localStorage.removeItem(inviteKey);
  location.replace(appURL);
}
async function signOut() {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) return msg("로그아웃하지 못했어요. 연결을 확인해 주세요.");
  location.replace(appURL);
}
function signupRedirect() {
  const token = pendingInvite();
  return appURL + (token ? "?join=" + token : "");
}
function mailDelay(error) {
  if (error?.status !== 429) return 0;
  const seconds = error.message?.match(/after (\d+) seconds?/i);
  return seconds ? Math.max(1, Number(seconds[1])) : 0;
}
function verifyEmail(email, name, delay = 60, limited = false) {
  const at = email.lastIndexOf("@");
  const masked = (at > 1 ? email[0] : "") + "••••" + email.slice(at);
  accountScreen("💌 이메일을 확인해 주세요", `
    <p class="notice"><strong id="recipient"></strong><br>${limited && !delay ? "아직 인증이 완료되지 않았어요. 메일을 확인하거나 다시 요청해 주세요." : limited ? "지금은 인증 메일을 다시 요청할 수 없어요. 먼저 받은 메일을 확인해 주세요." : "이 주소로 인증 메일을 요청했어요."}</p>
    <p style="line-height:1.6;overflow-wrap:anywhere"><span id="greeting"></span>메일 속 인증 링크를 열면 가입이 완료돼요.</p>
    <p class="muted space">메일이 보이지 않으면 스팸함도 확인해 주세요. 이미 가입했다면 바로 로그인할 수 있어요.</p>
    <div style="display:grid;gap:12px;margin-top:22px">
      <button id="verified" class="wide primary">인증 완료했어요 · 로그인하기</button>
      <button id="resend" class="wide soft" style="min-height:46px" disabled>인증 메일 다시 보내기</button>
      <button id="correctEmail" style="min-height:44px">이메일 주소 다시 입력하기</button>
    </div>`);
  $("#recipient").textContent = masked;
  $("#greeting").textContent = name ? name + "님, " : "";
  $(".account h2").tabIndex = -1;
  $(".account h2").focus();
  const resend = $("#resend");
  let until = Date.now() + delay * 1000;
  function tick() {
    if (!resend.isConnected) return;
    const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    resend.disabled = left > 0;
    resend.textContent = "인증 메일 다시 보내기" + (left ? " (" + left + "초)" : "");
    if (left) setTimeout(tick, 1000);
  }
  tick();
  $("#verified").onclick = () => {
    authForm();
    $("#email").value = email;
    $("#password").focus();
  };
  $("#correctEmail").onclick = () => {
    authForm("signup");
    $("#nickname").value = name;
    $("#email").value = email;
    $("#email").select();
  };
  resend.onclick = async () => {
    if (resend.disabled) return;
    resend.disabled = true;
    resend.textContent = "요청 중…";
    report("");
    try {
      const { error } = await client.auth.resend({
        type: "signup", email, options: { emailRedirectTo: signupRedirect() },
      });
      if (error) throw error;
      if (!resend.isConnected) return;
      until = Date.now() + 60000;
      report("인증 메일을 다시 요청했어요. 가장 최근 메일을 확인해 주세요.");
    } catch (error) {
      if (!resend.isConnected) return;
      if (error.status === 429) {
        until = Date.now() + (mailDelay(error) || 60) * 1000;
        report("발송 횟수가 제한됐어요. 먼저 받은 메일을 확인하거나 잠시 후 다시 시도해 주세요.");
      } else report("재발송 요청에 실패했어요. 이메일 주소와 연결 상태를 확인해 주세요.");
    }
    tick();
  };
}
function authForm(mode = "login", message = "") {
  const login = mode === "login",
    signup = mode === "signup",
    lookup = mode === "lookup",
    reset = mode === "reset";
  const action = {
    login: "로그인",
    signup: "회원가입",
    lookup: "아이디 찾기",
    forgot: "재설정 메일 받기",
    reset: "새 비밀번호 저장",
  }[mode];
  const invited = pendingInvite();
  accountScreen(
    { forgot: "비밀번호 찾기", login: "우리 가계부 로그인" }[mode] || action,
    `
 ${invited && !reset ? '<p class="notice">상대방의 초대장이 도착했어요. 초대받은 이메일로 가입하거나 로그인하세요.</p>' : ""}
 ${signup ? '<p class="muted space">이메일이 아이디예요. 메일 인증 후 ' + (invited ? "상대방과 연결돼요." : "새 가계부를 만들 수 있어요.") + "</p>" : ""}
 ${lookup ? '<p class="muted space">아이디는 가입 이메일이에요. 계정 설정에서 발급한 복구 코드를 입력하세요. 코드가 없으면 로그인된 기기의 설정이나 가입 인증 메일을 확인하세요.</p>' : ""}
 ${mode === "forgot" ? '<p class="muted space">가입한 이메일로 비밀번호를 바꾸는 링크를 보내드려요.</p>' : ""}
 <form onsubmit="submitAccount(event,'${mode}')">
 ${lookup ? "<label for=code>아이디 복구 코드</label><input class=field id=code required autocapitalize=none>" : reset ? "" : "<label for=email>이메일</label><input type=email class=field id=email required autocomplete=username>"}
 ${signup ? "<label for=nickname>내 이름</label><input class=field id=nickname maxlength=20 required autocomplete=given-name>" : ""}
 ${login || signup || reset ? `<label for=password>${reset ? "새 " : ""}비밀번호</label><input type=password id=password class=field required autocomplete="${login ? "current" : "new"}-password" ${login ? "" : 'minlength=8 placeholder="8자 이상"'}>` : ""}
 <button class="primary wide">${action}</button></form>
 ${login ? `<button class="wide soft" onclick="authForm('signup')">회원가입</button><div class=authLinks><button onclick="authForm('lookup')">아이디 찾기</button><button onclick="authForm('forgot')">비밀번호 찾기</button></div>` : reset ? '<button class=wide onclick="signOut()">취소하고 로그아웃</button>' : `<button class=wide onclick="authForm()">로그인으로 돌아가기</button>`}
 ${invited ? '<button class=wide onclick="forgetInvite()">초대 닫기</button>' : ""}`,
  );
  report(message);
}
async function submitAccount(ev, mode) {
  ev.preventDefault();
  const btn = ev.target.querySelector("button"),
    email = $("#email")?.value.trim(),
    password = $("#password")?.value;
  if (btn.disabled) return;
  btn.disabled = true;
  report("확인하고 있어요…");
  try {
    if (mode === "lookup") {
      const code = $("#code").value.trim().replaceAll("-", "").toLowerCase();
      if (!hexToken.test(code))
        return report("복구 코드 32자리를 확인해 주세요.");
      const { data, error } = await client.rpc("alt_email", { code });
      if (error?.code === "PGRST202")
        return report("서버 업데이트 전에는 기존 가입 메일을 확인해 주세요.");
      if (error) throw error;
      return report(
        data ? "가입 이메일은 " + data + " 입니다." : "코드를 확인해 주세요.",
      );
    }
    let response;
    if (mode === "signup") {
      const check = await client.rpc("alt_email", { code: "" });
      if (!btn.isConnected) return;
      if (check.error)
        return report("가계부 서버 업데이트가 끝나면 가입할 수 있어요.");
      const name = $("#nickname").value.trim();
      if (!name) return report("내 이름을 입력해 주세요.");
      response = await client.auth.signUp({
        email,
        password,
        options: {
          data: { altteul_name: name },
          emailRedirectTo: signupRedirect(),
        },
      });
      if (!btn.isConnected) return;
      if (!response.error && !response.data.session)
        return verifyEmail(email, name);
    } else if (mode === "forgot") {
      response = await client.auth.resetPasswordForEmail(email, {
        redirectTo: appURL,
      });
      if (!response.error)
        return report(
          "가입된 주소라면 메일이 도착해요. 스팸함도 확인해 주세요.",
        );
    } else if (mode === "reset") {
      response = await client.auth.updateUser({ password });
    } else response = await client.auth.signInWithPassword({ email, password });
    if (response.error) throw response.error;
    location.replace(appURL);
  } catch (e) {
    if (!btn.isConnected) return;
    if (mode === "signup" && e.status === 429 &&
        (e.code === "over_email_send_rate_limit" || mailDelay(e)))
      return verifyEmail(email, $("#nickname").value.trim(), mailDelay(e) || 60, true);
    if (mode === "login" && e.code === "email_not_confirmed")
      return verifyEmail(email, "", 0, true);
    report(
      e.status === 429
        ? "메일 요청이 많아요. 잠시 후 다시 시도해 주세요."
        : mode === "login"
          ? "이메일, 비밀번호와 메일 인증 여부를 확인해 주세요."
          : mode === "signup"
            ? "가입 설정과 이메일, 비밀번호를 확인해 주세요."
            : "처리하지 못했어요. 링크와 연결 상태를 확인해 주세요.",
    );
  } finally {
    btn.disabled = false;
  }
}
function welcome(message = "") {
  accountScreen(
    "우리 가계부 시작하기",
    `<p class="space muted">${esc(emailAddress)}</p><p class=space>먼저 가입했다면 새 가계부를 만들고 상대방을 초대하세요. 초대받았다면 받은 링크를 열어 주세요.</p>
 <button class="primary wide" style="margin-top:16px" onclick="createBook(this)">새 가계부 만들기</button>
 <form onsubmit="useLink(event)"><label for=joinUrl>받은 초대 링크</label><input type=url required class=field id=joinUrl placeholder="여기에 붙여넣기"><button class="wide soft" style="margin-top:14px;min-height:46px">초대 수락</button></form><button class=wide onclick="signOut()">로그아웃</button>`,
  );
  report(message);
}
function useLink(ev) {
  ev.preventDefault();
  const link = new URL($("#joinUrl").value.trim());
  if (
    link.origin !== location.origin ||
    !/^#join=[a-f0-9]{32}$/.test(link.hash)
  )
    return report("초대 링크 전체를 붙여넣어 주세요.");
  location.href = link.href;
}
async function createBook(button) {
  if (
    !confirm(
      "새 가계부를 만들면 다른 가계부에 참여할 수 없어요. 상대방을 직접 초대하시겠어요?",
    )
  )
    return;
  button.disabled = true;
  try {
    await rpc("create");
    location.replace(appURL);
  } catch (error) {
    button.disabled = false;
    report(
      error.message === "PAUSED"
        ? "새 가계부 생성이 잠시 중지됐어요. 받은 초대 링크는 사용할 수 있어요."
        : "생성할 수 없어요. 다시 로그인해 주세요.",
    );
  }
}
let isOperator = false;
async function operatorPanel() {
  try {
    const info = await rpc("operator");
    popup(
      title("운영 현황") +
        `<p class="muted space">가계부에 연결된 계정과 공간의 합계예요. 개별 일정이나 가계부 내역은 표시하지 않아요.</p>
      <div class="notice"><p class=line>연결 계정 <b>${Number(info.accounts)}명</b></p>
      <p class=line>연결 완료 <b>${Number(info.pairs)}쌍</b></p>
      <p class=line>혼자 사용 중 <b>${Number(info.singles)}곳</b></p></div>
      <p class=space>새 가계부 생성 · ${info.accepting ? "허용 중" : "일시 중지"}</p>
      <p class="muted space">기존 가계부와 상대방 초대, 로그인에는 영향이 없어요.</p>
      <button class="wide soft space" onclick="setEnrollment(${!info.accepting})">${info.accepting ? "새 가계부 생성 잠시 중지" : "새 가계부 생성 재개"}</button>`,
    );
  } catch {
    msg("운영 권한과 연결 상태를 확인해 주세요");
  }
}
async function setEnrollment(accepting) {
  if (
    !confirm(
      accepting
        ? "새 가계부 생성을 다시 허용할까요?"
        : "새 가계부 생성을 일시 중지할까요?",
    )
  )
    return;
  try {
    await rpc("enrollment", { accepting });
    await operatorPanel();
  } catch {
    msg("설정을 바꾸지 못했어요");
  }
}
function shareSettings() {
  const email = `<p class="space muted" style="overflow-wrap:anywhere">${esc(emailAddress)}</p>`;
  if (!upgraded) return email + '<p class=notice>가계부 서버 업데이트 후 초대와 개인 일정이 활성화돼요.</p>';
  return email + `
    <div class="space" style="display:grid;gap:12px;margin-bottom:8px">
      ${isOperator ? `<button class="wide soft" style="min-height:46px" onclick="operatorPanel()">${I("chart-no-axes-column")} 운영 현황</button>` : ""}
      <button class="wide soft" style="min-height:46px;${paired ? 'background:#fff;border:1px solid #badac9' : ''}" onclick="invitePanel()">
        ${paired ? '<span aria-hidden="true">✓</span> 두 사람 연결 완료' : "상대방 초대하기"}
      </button>
    </div>
    <button class=wide onclick="recoveryCode()">아이디 복구 코드 발급</button>`;
}
function invitePanel() {
  popup(
    title("상대방 초대") +
      (paired
        ? "<p class=space>두 사람이 연결되어 있어요. 가계부와 공유 일정은 함께 보고, 개인 일정은 본인만 볼 수 있어요.</p>"
        : `
 <form onsubmit="makeLink(event)"><p class="muted space">이 이메일로 인증한 한 명만 48시간 안에 참여할 수 있어요. 새 링크를 만들면 이전 링크는 만료돼요.</p>
 <label for=partnerEmail>상대방 이메일</label><input class=field type=email id=partnerEmail required autocomplete=off>
 <button class="primary wide">초대 링크 만들기</button></form><div id=linkResult></div><button class=wide onclick="cancelLink()">기존 링크 취소</button>`),
  );
}
async function cancelLink() {
  try {
    await rpc("cancel");
    modal.close();
    msg("링크를 취소했어요");
  } catch {
    msg("취소할 수 없어요. 연결 상태를 확인해 주세요");
  }
}
async function makeLink(ev) {
  ev.preventDefault();
  const btn = ev.target.querySelector("button"),
    email = $("#partnerEmail").value.trim();
  btn.disabled = true;
  try {
    const token = await rpc("invite", { email });
    if (!$("#linkResult")) return;
    $("#linkResult").innerHTML =
      '<label for=shareLink>한 번만 사용할 수 있어요</label><input id=shareLink class=field readonly><button class="wide soft" onclick="copyField(\'shareLink\')">링크 복사</button>';
    $("#shareLink").value = appURL + "#join=" + token;
    if (navigator.share)
      $("#linkResult").insertAdjacentHTML(
        "beforeend",
        '<button class="wide primary" onclick="sendLink()">공유하기</button>',
      );
  } catch {
    msg("상대방 이메일과 연결 상태를 확인해 주세요");
  } finally {
    btn.disabled = false;
  }
}
async function sendLink() {
  try {
    await navigator.share({
      title: "알뜰살뜰",
      text: "우리 가계부에 초대해요",
      url: $("#shareLink").value,
    });
  } catch {}
}
async function copyField(id) {
  const field = document.getElementById(id);
  try {
    await navigator.clipboard.writeText(field.value);
    msg("복사했어요");
  } catch {
    field.select();
    msg("선택한 내용을 복사해 주세요");
  }
}
async function recoveryCode() {
  if (!confirm("새 코드를 발급하면 이전 코드는 만료돼요. 발급할까요?")) return;
  try {
    const code = await rpc("code");
    popup(
      title("아이디 복구 코드") +
        `<p class=space>코드를 가진 사람은 내 가입 이메일을 확인할 수 있어요. 암호 앱 등 안전한 곳에 따로 보관하세요.</p><input id=codeValue class="field space" readonly><button class="primary wide" onclick="copyField('codeValue')">코드 복사</button>`,
    );
    $("#codeValue").value = code;
  } catch {
    msg("발급할 수 없어요. 연결 상태를 확인해 주세요");
  }
}
// Normal reads cover a month and previous fixed costs. Annual view requests one year.
// A short list of unchanged keys prunes deleted, moved and now-private records.
function rangeKey() {
  return page === 2 ? month.slice(0, 4) : month;
}
async function readPeriod(full = false) {
  const range = rangeKey(),
    delta = !full && loaded === range;
  const data = await rpc("read", {
    month,
    year: page === 2,
    full,
    since: delta ? rev : -1,
  });
  if (!data.cfg) return { rev: data.rev, db };
  const value = { cats: base, ...data.cfg },
    keep = new Set(data.keep);
  for (const kind of ["rows", "events"]) {
    const updated = new Set(data[kind].map((r) => r.id));
    const retained = delta
      ? (db[kind] || []).filter((r) =>
          data.keep ? keep.has(kind + r.id) : !updated.has(r.id),
        )
      : [];
    value[kind] = data[kind].concat(retained);
  }
  if (!valid(value)) throw Error("invalid book");
  return { db: value, rev: data.rev, data, range };
}
function installPeriod(result) {
  if (!result.data) return;
  prior = result.data.prior;
  counts = result.data.counts;
  paired = result.data.paired;
  loaded = result.range;
  rev = result.rev;
  db = result.db;
  showMembers(db);
}
function recordDiff(before, after) {
  const changes = [];
  for (const kind of ["rows", "events"]) {
    const old = new Map((before[kind] || []).map((r) => [r.id, r]));
    for (const value of after[kind] || []) {
      if (JSON.stringify(old.get(value.id)) !== JSON.stringify(value))
        changes.push({ kind, id: value.id, value });
      old.delete(value.id);
    }
    for (const id of old.keys()) changes.push({ kind, id });
  }
  return changes;
}
function configOf({ rows, events, ...cfg }) {
  return cfg;
}
async function cloudApi(write) {
  if (!upgraded) return legacyApi(write);
  if (!write) return readPeriod();
  const { db: next, rename, restore } = write;
  if (!valid(next)) throw Error("invalid");
  const before = restore ? await readPeriod(true) : { rev, db };
  if (before.rev !== rev) throw Error("409");
  const patch = {
    rev,
    changes: rename ? [] : recordDiff(before.db, next),
    rename,
  };
  if (JSON.stringify(configOf(before.db)) !== JSON.stringify(configOf(next)))
    patch.cfg = configOf(next);
  try {
    await rpc("write", patch);
  } catch (e) {
    if (e.message !== "STALE") throw e;
    // Retry only fresh inserts with unchanged settings. Never overwrite a concurrent edit.
    if (
      restore ||
      patch.cfg ||
      rename ||
      !patch.changes.length ||
      patch.changes.some(
        (c) => !c.value || (db[c.kind] || []).some((x) => x.id === c.id),
      )
    )
      throw Error("409");
    const fresh = await readPeriod();
    if (
      JSON.stringify(configOf(fresh.db)) !== JSON.stringify(configOf(db)) ||
      patch.changes.some((c) => fresh.db[c.kind].some((x) => x.id === c.id))
    )
      throw Error("409");
    await rpc("write", { ...patch, rev: fresh.rev });
  }
  try {
    return await readPeriod();
  } catch {
    alert("저장은 완료됐어요. 최신 화면을 다시 불러올게요.");
    location.reload();
    throw Error("reload");
  }
}
async function refreshPeriod() {
  if (refreshing) return;
  refreshing = true;
  $("main").innerHTML =
    '<section class="space muted" role=status>기록을 불러오고 있어요…</section>';
  try {
    while (loaded !== rangeKey()) {
      const result = await readPeriod();
      if (result.range === rangeKey()) installPeriod(result);
    }
    render();
  } catch {
    $("main").innerHTML =
      '<section>기록을 불러오지 못했어요.<button class="wide soft" onclick="refreshPeriod()">다시 시도</button></section>';
  } finally {
    refreshing = false;
  }
}
async function startCloud() {
  const hash = new URLSearchParams(location.hash.slice(1)),
    query = new URLSearchParams(location.search);
  const token = hash.get("join") || query.get("join");
  if (hexToken.test(token || "")) {
    localStorage.setItem(inviteKey, token);
    history.replaceState(
      null,
      "",
      "/" + (hash.has("join") ? "" : location.hash),
    );
  }
  const recovery = hash.get("type") === "recovery";
  const authError = hash.has("error") || query.has("error");
  const config =
    CLOUD.url && CLOUD.key
      ? CLOUD
      : await (await fetch("/config.json", { cache: "no-store" })).json();
  client = supabase.createClient(config.url, config.key, {
    auth: { detectSessionInUrl: true, flowType: "implicit" },
  });
  const {
    data: { session },
  } = await client.auth.getSession();
  history.replaceState(null, "", "/");
  if (authError)
    return authForm("login", "링크가 만료됐어요. 새 메일을 요청해 주세요.");
  const signupReturn = hash.get("type") === "signup" && hash.has("access_token");
  if (signupReturn && (!session?.user?.email_confirmed_at ||
      session.access_token !== hash.get("access_token")))
    return authForm("login", "인증 결과를 확인할 수 없어요. 가입한 이메일로 로그인해 주세요.");
  if (!session) return authForm();
  emailAddress = session.user.email;
  client.auth.onAuthStateChange((event, next) => {
    if (
      event === "SIGNED_OUT" ||
      (next?.user && next.user.id !== session.user.id)
    )
      location.replace(appURL);
  });
  if (recovery) return authForm("reset");
  if (signupReturn) {
    accountScreen("이메일 인증이 완료됐어요", `
      <p class="notice">이 브라우저에서는 이미 로그인됐어요.</p>
      <p class="space" style="line-height:1.65">홈 화면에 설치한 알뜰살뜰 앱으로 돌아가 가입한 이메일과 비밀번호로 로그인해 주세요.</p>
      ${pendingInvite() ? '<p class="space muted">초대로 가입했다면 앱에서 받은 초대 링크를 열거나 아래 버튼으로 연결을 계속하세요.</p>' : ""}
      <button class="primary wide" style="margin-top:22px" onclick="location.replace(appURL)">여기서 계속하기</button>
      <button class="wide" style="margin-top:12px" onclick="signOut()">이 브라우저에서 로그아웃</button>`);
    return;
  }
  let state;
  try {
    state = await rpc("status");
    upgraded = true;
    isOperator = state.operator === true;
  } catch (e) {
    if (e.code !== "PGRST202" && e.code !== "42883") throw e;
  }
  if (upgraded) {
    paired = state.paired;
    if (pendingInvite()) {
      if (!state.joined) {
        try {
          await rpc("join", { token: pendingInvite() });
          state.joined = true;
          paired = true;
        } catch {
          accountScreen(
            "초대를 확인해 주세요",
            `<p class=space>${esc(emailAddress)}</p><p class=space>초대받은 이메일로 인증했는지, 링크가 만료되거나 이미 사용됐는지 확인해 주세요.</p><button class="primary wide" onclick="signOut()">다른 계정으로 로그인</button><button class=wide onclick="forgetInvite()">초대 닫기</button>`,
          );
          return;
        }
      } else msg("이미 가계부가 있어요. 기존 가계부를 유지합니다.");
      localStorage.removeItem(inviteKey);
    }
    if (!state.joined) return welcome();
  }
  room = "cloud";
  await sync(true);
  if (!connected) {
    accountScreen(
      "가계부 연결 확인",
      `<p class=space>${upgraded ? "서버 연결을 확인해 주세요." : "기존 두 계정만 사용 가능한 상태예요. 신규 가입자는 서버 업데이트 후 참여할 수 있어요."}</p><button class="wide soft" onclick="location.reload()">다시 시도</button><button class=wide onclick="signOut()">로그아웃</button>`,
    );
    return;
  }
  headerControl().style.display = "";
  headerControl().hidden = false;
  client
    .channel("ledger-" + session.user.id)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: upgraded ? "alt_ticks" : "family_book",
        ...(upgraded ? { filter: "member=eq." + session.user.id } : {}),
      },
      (x) => {
        if (x.new.rev > rev) {
          cloudPending = true;
          sync();
        }
      },
    )
    .subscribe((s) => {
      if (s === "SUBSCRIBED") sync();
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
