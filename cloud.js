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
  loginLabel = "",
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
  const { data, error } = op==="read" && typeof plannerReady!=="undefined" && plannerReady
    ? await client.rpc("alt_plan_read",{p})
    : await client.rpc("alt_api", { op, p });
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
async function pairAction(op, val = "") {
  const { data, error } = await client.rpc("alt_pair", { op, val });
  if (error) throw error;
  return data;
}
let handle = "",
  requestInfo = {};
const normalizeID = (value) => value.trim().toLowerCase();
function authForm(mode = "login", message = "") {
  const login = mode === "login",
    signup = mode === "signup",
    recover = mode === "recover",
    reset = mode === "reset";
  const action = {
    login: "로그인",
    signup: "회원가입",
    recover: "계정 복구",
    reset: "새 비밀번호 저장",
  }[mode];
  accountScreen(
    login ? "우리 가계부 로그인" : action,
    `
 ${pendingInvite() && !reset ? "<p class=notice>초대장이 도착했어요. 가입하거나 로그인한 뒤 연결을 요청하세요.</p>" : ""}
 ${signup ? '<p class="notice">아이디는 영문 소문자, 숫자, 밑줄로 4~24자예요. 대문자는 소문자로 저장돼요.</p>' : ""}
 ${recover ? "<p class=notice>가입할 때 저장한 일회용 복구 코드로 아이디를 확인하고 비밀번호를 바꿔요. 사용 후 새 코드를 발급받으세요.</p>" : ""}
 <form onsubmit="submitAccount(event,'${mode}')">
 ${login || signup ? `<label for=loginId>아이디</label><input id=loginId class=field required autocapitalize=none spellcheck=false autocomplete=username>` : ""}
 ${recover ? "<label for=code>계정 복구 코드</label><input id=code class=field required autocapitalize=none autocomplete=off>" : ""}
 ${signup ? "<label for=nickname>내 이름</label><input class=field id=nickname maxlength=20 required autocomplete=given-name>" : ""}
 ${`<label for=password>${reset || recover ? "새 " : ""}비밀번호</label><input type=password id=password class=field required autocomplete="${login ? "current" : "new"}-password" ${login ? "" : 'minlength=8 placeholder="8자 이상"'}>`}
 ${login ? "" : "<label for=repeatPass>비밀번호 확인</label><input type=password id=repeatPass class=field required autocomplete=new-password>"}
 <button class="primary wide">${action}</button></form>
 ${login ? `<button class="wide soft" onclick="authForm('signup')">회원가입</button><button class=wide style="margin-top:12px" onclick="authForm('recover')">아이디 · 비밀번호 찾기</button>` : reset ? '<button class=wide onclick="signOut()">취소하고 로그아웃</button>' : '<button class=wide onclick="authForm()">로그인으로 돌아가기</button>'}
 ${pendingInvite() ? '<button class=wide onclick="forgetInvite()">초대 닫기</button>' : ""}`,
  );
  report(message);
}
async function submitAccount(ev, mode) {
  ev.preventDefault();
  const btn = ev.target.querySelector("button");
  if (btn.disabled) return;
  const id = normalizeID($("#loginId")?.value || ""),
    password = $("#password")?.value;
  if ($("#repeatPass") && $("#repeatPass").value !== password)
    return report("두 비밀번호가 달라요.");
  const signup = mode === "signup",
    recover = mode === "recover";
  if ((signup || mode === "login") && !/^[a-z0-9_]{4,24}$/.test(id))
    return report("아이디는 영문, 숫자, 밑줄로 4~24자를 입력해 주세요.");
  const name = $("#nickname")?.value.trim();
  if (signup && !name) return report("이름을 입력해 주세요.");
  btn.disabled = true;
  report("확인하고 있어요…");
  try {
    if (mode === "reset") {
      const { error } = await client.auth.updateUser({ password });
      if (error) return report("새 비밀번호를 확인해 주세요.");
    } else {
      const { data, error } = await client.functions.invoke("alt-account", {
        body: {
          op: signup ? "register" : mode,
          handle: id,
          password,
          name,
          code: $("#code")?.value.trim().replaceAll("-", "").toLowerCase(),
        },
      });
      if (error || !data) throw error;
      if (data.error)
        return report(
          {
            taken: "이미 사용 중인 아이디예요. 다른 아이디를 입력해 주세요.",
            credentials: "아이디와 비밀번호를 확인해 주세요.",
            limit: "요청이 많아요. 10분 후 다시 시도해 주세요.",
            registered: "가입됐어요. 로그인해 주세요.",
            password: "비밀번호는 8자 이상, 72바이트 이내로 정해 주세요.",
            code: "복구 코드가 잘못됐거나 이미 사용됐어요.",
            invalid: "입력 내용을 확인해 주세요.",
            reset:
              "비밀번호 변경에 실패했어요. 로그인된 기기에서 복구 코드를 다시 발급해 주세요.",
            create: "가입할 수 없어요. 비밀번호를 확인해 주세요.",
          }[data.error] || "잠시 후 다시 시도해 주세요.",
        );
      if (recover) {
        authForm(
          "login",
          "비밀번호를 변경했어요. 로그인 후 새 복구 코드를 발급해 주세요.",
        );
        $("#loginId").value = data.handle;
        sessionStorage.setItem("alt-reissue", data.handle);
        return;
      }
      const session = await client.auth.setSession(data);
      if (session.error) throw session.error;
      if (signup || sessionStorage.getItem("alt-reissue") === id) {
        sessionStorage.removeItem("alt-reissue");
        handle = id;
        return showBackup();
      }
    }
    location.replace(appURL);
  } catch {
    report("연결을 확인하고 다시 시도해 주세요.");
  } finally {
    btn.disabled = false;
  }
}
function showBackup() {
  accountScreen(
    "계정 복구 코드 보관",
    `<p class=notice>아이디 · ${esc(handle)}</p><p class=space>비밀번호를 잊었을 때 필요한 일회용 코드예요. 비밀번호 관리 앱에 따로 저장하고 다른 사람에게 보내지 마세요.</p>
 <input aria-label="복구 코드" id=codeValue class="field space" readonly>
 <button id=copyBackup class="wide soft" style="margin-top:14px" disabled onclick="copyField('codeValue')">코드 복사</button>
 <button id=doneBackup class="wide primary" style="margin-top:14px" disabled onclick="location.replace(appURL)">보관했어요 · 계속하기</button>`,
  );
  pairAction("recovery")
    .then((code) => {
      $("#codeValue").value = code;
      $("#copyBackup").disabled = $("#doneBackup").disabled = false;
    })
    .catch(() => {
      report("코드를 발급하지 못했어요. 다시 시도해 주세요.");
      $("#doneBackup").disabled = false;
      $("#doneBackup").textContent = "다시 시도";
      $("#doneBackup").onclick = showBackup;
    });
}
function welcome(message = "") {
  accountScreen(
    "우리 가계부 시작하기",
    `<p class="space muted">${esc(loginLabel)}</p><p class=space>먼저 가입했다면 새 가계부를 만들고 상대방을 초대하세요. 초대받았다면 받은 링크를 열어 주세요.</p>
 <button class="primary wide" style="margin-top:16px" onclick="createBook(this)">새 가계부 만들기</button>
 <form onsubmit="useLink(event)"><label for=joinUrl>받은 초대 링크</label><input type=url required class=field id=joinUrl placeholder="여기에 붙여넣기"><button class="wide soft" style="margin-top:14px;min-height:46px">초대 링크 확인</button></form><button class=wide onclick="signOut()">로그아웃</button>`,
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
      <button class="primary wide" style="margin-top:6px" onclick="memberPanel()">회원 관리</button>
      <p class=space>새 가계부 생성 · ${info.accepting ? "허용 중" : "일시 중지"}</p>
      <p class="muted space">기존 가계부와 상대방 초대, 로그인에는 영향이 없어요.</p>
      <button class="wide soft space" onclick="setEnrollment(${!info.accepting})">${info.accepting ? "새 가계부 생성 잠시 중지" : "새 가계부 생성 재개"}</button>`,
    );
  } catch {
    msg("운영 권한과 연결 상태를 확인해 주세요");
  }
}
const memberState = { none: "미연결", single: "혼자 사용", pair: "연결 완료" };
function memberDate(value) {
  if (!value) return "기록 없음";
  const d = new Date(new Date(value).getTime() + 9 * 3600000);
  return d.toISOString().slice(0, 16).replace("T", " ").replaceAll("-", ".");
}
async function memberPanel(query = "", filter = "all") {
  if (!isOperator) return;
  popup(
    title("회원 관리") +
      "<p id=memberLoading class=space>회원 목록을 불러오고 있어요…</p>",
  );
  const loading = $("#memberLoading");
  try {
    const { data: members, error } = await client.rpc("alt_members");
    if (!loading.isConnected || !modal.open) return;
    if (error || !Array.isArray(members)) throw error;
    popup(
      title("회원 관리") +
        `
 <div class=line style="margin:12px 0"><button id=membersBack class=tiny style="min-height:40px">‹ 운영 현황</button><strong>전체 ${members.length}명</strong><button id=membersRefresh class=soft>새로고침</button></div>
 <input class=field type=search id=membersSearch aria-label="회원 검색" placeholder="아이디 · 닉네임 · UID 검색" autocomplete=off>
 <div class=line style="margin:14px 0 6px"><select id=membersFilter aria-label="연결 상태" style="max-width:65%;font-size:15px;padding:8px;border-radius:10px;background:#eef6ef;color:#17674e;border:none"><option value=all>전체 회원</option>
 ${Object.entries(memberState)
   .map(
     ([k, v]) =>
       `<option value="${k}">${v} · ${members.filter((m) => m.status === k).length}명</option>`,
   )
   .join("")}</select><small id=membersCount role=status></small></div>
 <div id=memberList></div><p class="muted space">한국 시간 기준 · 회원의 일정과 가계부 내역은 표시하지 않아요.</p>`,
    );
    const input = $("#membersSearch"),
      select = $("#membersFilter"),
      list = $("#memberList");
    input.value = query;
    select.value = filter;
    $("#membersBack").onclick = operatorPanel;
    $("#membersRefresh").onclick = () => memberPanel(input.value, select.value);
    function draw() {
      const q = input.value.trim().toLowerCase();
      const shown = members.filter(
        (m) =>
          (select.value === "all" || select.value === m.status) &&
          [m.handle, m.name, m.uid].some((x) =>
            (x || "").toLowerCase().includes(q),
          ),
      );
      $("#membersCount").textContent = shown.length + "명 표시";
      list.innerHTML = shown.length
        ? ""
        : '<p class="space muted">일치하는 회원이 없어요.</p>';
      for (const m of shown) {
        const entry = document.createElement("details");
        entry.style = "border-bottom:1px solid #e6ece7;overflow-wrap:anywhere";
        entry.innerHTML = `<summary style="display:flex;align-items:center;gap:8px;padding:16px 0;cursor:pointer">
 <span style="flex:1;min-width:0"><strong>${esc(m.name || "닉네임 없음")}</strong>${m.self ? " <small>운영자</small>" : ""}<small style="display:block;margin-top:4px">${esc(m.handle || "아이디 없음")}</small></span>
 <span style="font-size:12px;padding:5px 8px;border-radius:12px;background:${m.status === "pair" ? "#def4e7" : "#f1f3ef"};color:#355648">${memberState[m.status]}</span>⌄</summary>
 <div style="padding:12px 14px;margin-bottom:14px;background:#f6f8f5;border-radius:14px;font-size:14px;line-height:1.7">
 ${m.status === "pair" ? `<p>상대방 · ${esc(m.partnerName || "닉네임 없음")} (${esc(m.partner || "아이디 없음")})</p>` : ""}
 ${m.mapped ? "" : "<p>아이디 연결 미완료 · 가입 시 입력값 표시</p>"}
 <p>가입일 · ${memberDate(m.created)}</p><p>최근 로그인 · ${memberDate(m.last)}</p>
 <small style="display:block;user-select:text;margin:6px 0">UID · ${esc(m.uid)}</small>
 ${m.self ? "" : '<button class=wide style="color:#b83639;background:#fff;min-height:44px;margin-top:8px">회원 탈퇴 · 계정 삭제</button>'}</div>`;
        if (!m.self)
          entry.querySelector("button").onclick = () =>
            confirmRemoval(m, input.value, select.value);
        list.append(entry);
      }
    }
    input.oninput = select.onchange = draw;
    draw();
  } catch {
    if (loading.isConnected)
      loading.textContent =
        "회원 목록을 열 수 없어요. 운영 권한과 연결 상태를 확인해 주세요.";
  }
}
function confirmRemoval(m, q, filter) {
  if (!isOperator || m.self) return;
  const name = m.name?.trim() || "";
  const expected = name || m.handle || m.uid;
  const matches = value => value.trim() === expected || (!!m.handle && value.trim() === m.handle);
  const effect =
    m.status === "pair"
      ? "이 회원의 개인 일정은 삭제돼요. 상대방의 계정과 공유 가계부, 공유 일정은 유지돼요."
      : m.status === "single"
        ? "혼자 사용하는 가계부와 모든 기록, 일정이 함께 삭제돼요."
        : "연결된 가계부가 없어요. 진행 중인 연결 요청도 취소돼요.";
  popup(
    title("회원 탈퇴 처리") +
      `
 <div class=notice style="overflow-wrap:anywhere">삭제할 회원 · <strong>${esc(expected)}</strong>${name && m.handle && name !== m.handle ? `<br><small>아이디 · ${esc(m.handle)}</small>` : ""}</div>
 <p class=space>${effect}</p><p class=space style="color:#ae3439">계정을 영구 삭제하면 되돌릴 수 없어요.</p>
 <label for=removeCheck style="font-size:15px;color:#24392f;overflow-wrap:anywhere">아래 칸에 <strong style="color:#14765a">${esc(expected)}</strong>만 입력해 주세요.</label>
 <input class=field id=removeCheck autocomplete=off autocorrect=off autocapitalize=none spellcheck=false>
 <p id=removeResult role=status class=space></p>
 <button id=removeNow class="primary wide" disabled style="background:#b73739;opacity:.45">영구 삭제</button>
 <button class="wide space" id=removeCancel>목록으로 돌아가기</button>`,
  );
  const check = $("#removeCheck"),
    btn = $("#removeNow"),
    back = $("#removeCancel"),
    status = $("#removeResult");
  back.onclick = () => memberPanel(q, filter);
  check.placeholder = expected;
  check.oninput = () => {
    btn.disabled = !matches(check.value);
    status.textContent = btn.disabled && check.value.trim() ? "위에 표시된 값과 일치하지 않아요." : "";
    btn.style.opacity = btn.disabled ? ".45" : "1";
  };
  btn.onclick = async () => {
    if (!matches(check.value) || btn.disabled) return;
    btn.disabled = check.disabled = back.disabled = true;
    status.textContent = "처리 중이에요…";
    try {
      const { data, error } = await client.functions.invoke(
        "alt-remove-member",
        {
          body: {
            uid: m.uid,
            confirmation: check.value.trim(),
            status: m.status,
            partnerId: m.partnerId,
          },
        },
      );
      if (!btn.isConnected || !modal.open) return;
      if (error || data?.result !== "removed") throw error;
      await memberPanel(q, filter);
      msg("계정을 삭제했어요");
    } catch {
      status.textContent =
        "삭제 결과를 확인할 수 없어요. 목록을 새로고침하고 권한과 연결 상태를 확인해 주세요.";
      back.disabled = false;
    }
  };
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
  const idLabel = `<p class="space muted" style="overflow-wrap:anywhere">${esc(loginLabel)}</p>`;
  if (!upgraded)
    return (
      idLabel +
      "<p class=notice>가계부 서버 업데이트 후 초대와 개인 일정이 활성화돼요.</p>"
    );
  return (
    idLabel +
    `
    <div class="space" style="display:grid;gap:12px;margin-bottom:8px">
      ${isOperator ? `<button class="wide soft" style="min-height:46px" onclick="operatorPanel()">${I("chart-no-axes-column")} 운영 현황</button>` : ""}
      <button class="wide soft" style="min-height:46px;${paired ? "background:#fff;border:1px solid #badac9" : ""}" onclick="invitePanel()">
        ${paired ? '<span aria-hidden="true">✓</span> 두 사람 연결 완료' : requestInfo.request ? "연결 요청 승인하기" : "상대방 초대하기"}
      </button>
    </div>
    <button class=wide onclick="recoveryCode()">계정 복구 코드 발급</button>`
  );
}
function approvalButtons(info) {
  return `<p class=notice><strong>${esc(info.partner || "회원")}</strong> 님이 연결을 요청했어요. 상대방의 아이디를 직접 확인한 후 승인하세요. 승인하면 기존 가계부와 공유 일정이 공개돼요.</p>
 <button class="primary wide" onclick="decidePair('approve','${info.request}')">연결 승인</button>
 <button class="wide" onclick="decidePair('cancel')">거절하고 링크 취소</button>`;
}
async function decidePair(op, val) {
  try {
    await pairAction(op, val);
    location.reload();
  } catch {
    alert("요청이 만료됐거나 이미 처리됐어요. 다시 확인해 주세요.");
    location.reload();
  }
}
function waiting() {
  accountScreen(
    "연결 승인 대기 중",
    `<p class=notice>내 아이디 · ${esc(loginLabel)}</p><p class=space>상대방이 설정에서 내 아이디를 확인하고 승인하면 두 사람이 연결돼요.</p>
 <button class="primary wide" style="margin-top:18px" onclick="location.reload()">승인 확인</button>
 <button class=wide onclick="decidePair('withdraw')">요청 취소</button><button class=wide onclick="signOut()">로그아웃</button>`,
  );
}
async function requestPair(btn) {
  btn.disabled = true;
  try {
    await pairAction("request", pendingInvite());
    localStorage.removeItem(inviteKey);
    waiting();
  } catch {
    btn.disabled = false;
    report(
      "링크가 만료되었거나 사용됐어요. 상대방에게 새 링크를 요청해 주세요.",
    );
  }
}
function acceptScreen() {
  accountScreen(
    "우리 가계부 초대",
    `<p class=notice>내 아이디 · ${esc(loginLabel)}</p>
 <p class=space>수락하면 상대방에게 내 아이디가 표시돼요. 상대방이 승인한 후 가계부와 공유 일정을 함께 볼 수 있어요.</p>
 <button class="primary wide" style="margin-top:18px" onclick="requestPair(this)">초대 수락</button>
 <button class=wide onclick="forgetInvite()">초대 닫기</button><button class=wide onclick="signOut()">로그아웃</button>`,
  );
}
async function invitePanel() {
  if (!paired) {
    try {
      requestInfo = await pairAction("status");
    } catch {
      return msg("연결 상태를 확인해 주세요");
    }
  }
  popup(
    title("상대방 초대") +
      (paired
        ? "<p class=space>두 사람이 연결되어 있어요. 개인 일정은 본인만 볼 수 있어요.</p>"
        : requestInfo.request
          ? approvalButtons(requestInfo)
          : `
 <form onsubmit="makeLink(event)"><p class="muted space">링크는 24시간 동안 한 번만 쓸 수 있어요. 상대방이 수락한 뒤 여기서 연결을 승인하세요. 새 링크를 만들면 이전 링크는 만료돼요.</p>
 <button class="primary wide" style="margin-top:18px">초대 링크 만들기</button></form><div id=linkResult></div>
 <button class="wide soft" style="margin-top:14px" onclick="invitePanel()">연결 요청 확인</button><button class=wide onclick="cancelLink()">기존 링크 취소</button>`),
  );
}
async function cancelLink() {
  try {
    await pairAction("cancel");
    modal.close();
    msg("링크를 취소했어요");
  } catch {
    msg("취소할 수 없어요. 연결 상태를 확인해 주세요");
  }
}
async function makeLink(ev) {
  ev.preventDefault();
  const btn = ev.target.querySelector("button");
  btn.disabled = true;
  try {
    const token = await pairAction("issue");
    if (!$("#linkResult")) return;
    $("#linkResult").innerHTML =
      '<label for=shareLink>한 번만 사용할 수 있어요</label><input id=shareLink class=field readonly><button class="wide soft" style="margin-top:14px" onclick="copyField(\'shareLink\')">링크 복사</button>';
    $("#shareLink").value = appURL + "#join=" + token;
    if (navigator.share)
      $("#linkResult").insertAdjacentHTML(
        "beforeend",
        '<button class="wide primary" style="margin-top:14px" onclick="sendLink()">공유하기</button>',
      );
  } catch {
    msg("연결 상태를 확인해 주세요");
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
  if (!handle) {
    const id = normalizeID(
      prompt(
        "계정 복구를 위해 로그인 아이디를 먼저 정해 주세요. 영문, 숫자, 밑줄 4~24자",
      ) || "",
    );
    if (!id) return;
    try {
      await pairAction("claim", id);
      handle = id;
      loginLabel = id;
    } catch {
      return alert("이미 사용 중이거나 잘못된 아이디예요.");
    }
  }
  if (
    !confirm(
      "새 복구 코드를 발급하면 이전 계정 복구 코드는 만료돼요. 계속할까요?",
    )
  )
    return;
  try {
    const code = await pairAction("recovery");
    popup(
      title("계정 복구 코드") +
        `<p class=notice>아이디 · ${esc(handle)}</p><p class=space>이 코드로 비밀번호를 바꿀 수 있어요. 안전한 곳에 저장하고 다른 사람에게 보내지 마세요.</p><input id=codeValue class="field space" readonly><button class="primary wide" style="margin-top:14px" onclick="copyField('codeValue')">코드 복사</button>`,
    );
    $("#codeValue").value = code;
  } catch {
    alert("발급할 수 없어요. 연결 상태를 확인해 주세요.");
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
  return decodePeriod(data,range,delta);
}
function decodePeriod(data,range,delta){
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
        (c) => !c.value || c.value.flow==="out" || c.value.flow==="move" || (db[c.kind] || []).some((x) => x.id === c.id),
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
      : (await window.launchConfig) || await (await fetch("/config.json", { cache: "no-store" })).json();
  client = supabase.createClient(config.url, config.key, {
    auth: { detectSessionInUrl: true, flowType: "implicit" },
  });
  const {
    data: { session },
  } = await client.auth.getSession();
  history.replaceState(null, "", "/");
  if (authError)
    return authForm("login", "링크가 만료됐어요. 아이디로 로그인해 주세요.");
  const signupReturn =
    hash.get("type") === "signup" && hash.has("access_token");
  if (
    signupReturn &&
    (!session?.user?.email_confirmed_at ||
      session.access_token !== hash.get("access_token"))
  )
    return authForm(
      "login",
      "인증 결과를 확인할 수 없어요. 아이디로 로그인해 주세요.",
    );
  if (!session) return authForm();
  loginLabel = "";
  client.auth.onAuthStateChange((event, next) => {
    if (
      event === "SIGNED_OUT" ||
      (next?.user && next.user.id !== session.user.id)
    )
      location.replace(appURL);
  });
  if (recovery) return authForm("reset");
  if (signupReturn) {
    accountScreen(
      "이메일 인증이 완료됐어요",
      `
      <p class="notice">이 브라우저에서는 이미 로그인됐어요.</p>
      <p class="space" style="line-height:1.65">홈 화면에 설치한 알뜰살뜰 앱으로 돌아가 아이디와 비밀번호로 로그인해 주세요.</p>
      ${pendingInvite() ? '<p class="space muted">초대로 가입했다면 앱에서 받은 초대 링크를 열거나 아래 버튼으로 연결을 계속하세요.</p>' : ""}
      <button class="primary wide" style="margin-top:22px" onclick="location.replace(appURL)">여기서 계속하기</button>
      <button class="wide" style="margin-top:12px" onclick="signOut()">이 브라우저에서 로그아웃</button>`,
    );
    return;
  }
  let state, launch;
  const firstMonth = month;
  try {
    // One authenticated request. Older installations can still use the separate calls.
    const {data,error}=await client.rpc("alt_launch",{p_month:firstMonth});
    if(error && !["PGRST202","42883"].includes(error.code)) throw error;
    launch = error ? null : data;
    state = launch?.state || await rpc("status");
    upgraded = true;
    isOperator = state.operator === true;
  } catch (e) {
    if (e.code !== "PGRST202" && e.code !== "42883") throw e;
  }
  if (upgraded) {
    paired = state.paired;
    requestInfo = launch?.pairing || await pairAction("status");
    handle = requestInfo.handle || "";
    loginLabel = handle || "아이디 설정 필요";
    if (!state.joined && requestInfo.pending) return waiting();
    if (pendingInvite()) {
      if (!state.joined) return acceptScreen();
      localStorage.removeItem(inviteKey);
      msg("이미 가계부가 있어요. 기존 가계부를 유지합니다.");
    }
    if (!state.joined) return welcome();
  }
  room = "cloud";
  if (launch?.ledger?.cfg && firstMonth===rangeKey()) {
    const initial = decodePeriod(launch.ledger,firstMonth,false);
    applyProfiles(launch.profiles || []);
    installPeriod(initial);
    connected = true;
    cloudPending = false;
    render();
  } else {
    await sync(true);
  }
  if (!connected) {
    accountScreen(
      "가계부 연결 확인",
      `<p class=space>${upgraded ? "서버 연결을 확인해 주세요." : "기존 두 계정만 사용 가능한 상태예요. 신규 가입자는 서버 업데이트 후 참여할 수 있어요."}</p><button class="wide soft" onclick="location.reload()">다시 시도</button><button class=wide onclick="signOut()">로그아웃</button>`,
    );
    return;
  }
  if (!paired && upgraded) {
    if (requestInfo.request)
      popup(title("연결 요청") + approvalButtons(requestInfo));
    const checkPair = async () => {
      if (document.hidden || paired || modal.open) return;
      try {
        const info = await pairAction("status");
        if (
          info.request &&
          info.request !== requestInfo.request &&
          !modal.open
        ) {
          requestInfo = info;
          popup(title("연결 요청") + approvalButtons(info));
        }
      } catch {}
    };
    document.addEventListener("visibilitychange", checkPair);
    setInterval(checkPair, 60000);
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
