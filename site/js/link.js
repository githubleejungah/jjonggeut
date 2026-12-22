/* =========================================================
   쫑긋: 클로드 연결 (2026-12-21, docs/requirements.md AC-37~43, AC-45~50)
   클로드와 대화하다 저장한 단어를 우편함 서버에서 받아 이 기기에 담는다.
   위쪽 Link는 화면 없는 규칙(Node.js로 시험), 아래쪽은 화면이다.
   서버로 보내는 것은 열쇠, 연결 번호, 받은 단어의 번호, 오늘 볼 단어의 글자(최대 20개)뿐이다.
   뜻, 예문, 복습 기록은 보내지 않는다.

   jg:link = { key, since, sent? }   연결됨. sent는 마지막으로 보낸 날짜와 오늘 단어. 백업에 열쇠가 들어가지 않게 jg:v1: 앞머리를 쓰지 않는다
             { cut: true }    서버가 열쇠를 받지 않았다. 다시 이어야 한다
   ========================================================= */

const Link = ((Review, Words) => {
  const NAME = "jg:link";
  const WAIT_MS = 10_000;
  const TODAY_MAX = 20;                                 // 서버도 이보다 많으면 받지 않는다 (AS-24)
  // 이 컴퓨터에서 시험할 때는 이 컴퓨터의 서버를 쓴다
  const local = ["127.0.0.1", "localhost"].includes(globalThis.location?.hostname);
  const SERVER = local ? "http://127.0.0.1:8787" : "https://jjonggeut-inbox.jjong-4827.workers.dev";

  let store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 아래에서 다시 읽어 확인한다 */ } },
    remove: (k) => { try { localStorage.removeItem(k); } catch { /* 둘 것이 없다 */ } },
  };
  let send = (...args) => fetch(...args);
  function useStore(custom) { store = custom; }        // 시험에서 가짜 저장소와 가짜 서버를 끼울 때
  function useFetch(fn) { send = fn; }

  function read() { try { return JSON.parse(store.get(NAME)) ?? {}; } catch { return {}; } }
  function write(value) {
    const text = JSON.stringify(value);
    store.set(NAME, text);
    return store.get(NAME) === text;
  }
  const isOn = () => Boolean(read().key);
  const isCut = () => Boolean(read().cut);
  const since = () => read().since ?? "";
  const clear = () => store.remove(NAME);

  // 돌려주는 값: { status, data }. 닿지 못하면 status가 0이다
  async function ask(method, path, { key, body } = {}) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), WAIT_MS);
    try {
      const r = await send(SERVER + path, {
        method, signal: stop.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { "content-type": "application/json" }) },
        body: body && JSON.stringify(body),
      });
      return { status: r.status, data: await r.json() };
    } catch { return { status: 0, data: null }; }
    finally { clearTimeout(timer); }
  }

  // 연결 번호를 이 기기의 열쇠로 바꾼다 (AC-50). "ok" / "wrong" / "offline" / "storage"
  async function pair(code) {
    if (!write({})) return "storage";       // 저장이 안 되는 창이면 한 번뿐인 번호를 쓰지 않는다
    const { status, data } = await ask("POST", "/api/pair", { body: { code } });
    if (status === 200 && data?.key) return write({ key: data.key, since: Review.today() }) ? "ok" : "storage";
    clear();
    return status === 401 ? "wrong" : "offline";
  }

  // 기기에 잘 담겼는지 저장소를 다시 읽어 본다. 글자와 뜻이 같은 카드를 찾는다 (AC-72)
  // 자동으로 온 것 가운데 글자가 같아서 거른 것은 담을 것이 없으니 받은 것으로 본다 (AC-85)
  function kept(rows, sorted, expressions) {
    const find = Words.finder(expressions);
    return rows.filter((r, i) => {
      if (r.auto && sorted[i].state === "have") return true;
      const card = find(r.word, r.ko);
      return card && Review.get(card.id) && (!r.en || card.mine);
    });
  }

  // 우편함의 단어를 기기에 담고, 담긴 것만 서버에서 지운다 (AC-37, AC-39)
  // state: "off"(연결 안 함) "offline"(못 닿음) "cut"(열쇠가 안 맞음) "full"(담지 못한 것이 있음) "ok"
  async function take(expressions) {
    const { key } = read();
    if (!key) return { state: "off", words: [] };       // 서버에 묻지 않는다 (AC-45)
    const { status, data } = await ask("GET", "/api/inbox", { key });
    if (status === 401) {
      if (read().key === key) write({ cut: true });
      return { state: "cut", words: [] };
    }
    if (status !== 200 || !Array.isArray(data?.words)) return { state: "offline", words: [] };
    if (!data.words.length) return { state: "ok", words: [] };

    const text = (s) => (typeof s === "string" ? s : "");
    const rows = data.words.map((w) => ({ id: w.id, word: text(w.word), ipa: text(w.ipa), ko: text(w.ko), en: text(w.en), en_ko: text(w.en_ko), auto: Boolean(w.auto) }))
      .map((w) => ({ ...w, missing: [!/[A-Za-z]/.test(w.word) && "word", !w.ko && "meaning"].filter(Boolean) }));
    // sort가 id를 카드 번호로 바꿀 수 있어 우편함 번호는 빼고 넘긴다. 붙여 넣은 단어와 같은 규칙이다 (AC-19)
    const sorted = Words.sort(rows.map(({ id, ...row }) => row), expressions);
    Words.save(sorted);
    const good = new Set(kept(rows, sorted, expressions));
    if (good.size) await ask("POST", "/api/inbox/ack", { key, body: { ids: [...good].map((r) => r.id) } });   // 못 닿으면 다음에 또 오고, 두 번 담기지 않는다
    return {
      state: rows.some((r) => !r.missing.length && !good.has(r)) ? "full" : "ok",
      words: rows.filter((r, i) => good.has(r) && ["new", "example"].includes(sorted[i].state)).map((r) => r.word),
    };
  }

  let busy = null;                                      // 두 번 겹쳐 받지 않게
  const receive = (expressions) => (busy ??= take(expressions).finally(() => { busy = null; }));

  // 오늘 볼 단어를 서버에 알려 둔다 (AC-43). 날짜와 단어가 지난번과 같으면 보내지 않는다. 보냈으면 true
  // 못 닿으면 조용히 넘어간다. sent가 그대로라 다음에 홈을 열 때 다시 보낸다
  async function sendToday(words) {
    const { key, sent } = read();
    if (!key) return false;
    const list = words.slice(0, TODAY_MAX);
    const now = [Review.today(), ...list].join("|");
    if (now === sent) return false;
    const { status } = await ask("PUT", "/api/today", { key, body: { words: list } });
    const link = read();
    if (status !== 200 || link.key !== key) return false;       // 보내는 사이에 연결을 끊었으면 되살리지 않는다
    write({ ...link, sent: now });
    return true;
  }

  // 연결 끊기 (AC-48). 서버에서 지운 것을 확인한 뒤에만 기기의 열쇠를 지운다. true면 끊김
  async function disconnect() {
    const { key } = read();
    const { status } = key ? await ask("DELETE", "/api/me", { key }) : { status: 401 };
    if (status !== 200 && status !== 401) return false;
    clear();
    return true;
  }

  return { isOn, isCut, since, clear, pair, receive, sendToday, disconnect, useStore, useFetch };
})(typeof module !== "undefined" ? require("./review.js") : Review, typeof module !== "undefined" ? require("./words.js") : Words);

if (typeof module !== "undefined") module.exports = Link;

/* ---------- 화면 ---------- */

const CHECK_EVERY_MS = 60_000;
const linkView = { news: null, checkedAt: 0 };          // news: 홈에 보여 줄 { state, words }
const homeShown = () => document.querySelector(".start-panel") !== null;

// 홈을 먼저 보여 준 뒤 뒤에서 확인한다 (AC-41). 홈이 아닐 때는 묻지 않는다: 공부하는 중에 묶음이 바뀌지 않게
async function checkInbox(again = false) {
  if (!Link.isOn() || !homeShown()) return;
  if (!again && Date.now() - linkView.checkedAt < CHECK_EVERY_MS) return;
  linkView.checkedAt = Date.now();
  const got = await Link.receive(allExpressions());
  if (got.words.length || got.state === "full" || got.state === "cut") {            // 새것이 없거나 못 닿으면 조용히 (AC-42)
    linkView.news = { state: got.state, words: [...new Set([...(linkView.news?.words ?? []), ...got.words])] };
    if (homeShown()) renderHome();
  }
  if (got.state === "ok" || got.state === "full") await Link.sendToday(todayWords());
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkInbox(true);     // 클로드에서 저장하고 돌아왔을 때
});

// 홈의 '클로드와 대화하기' 줄 (AC-49). 연결하지 않았으면 클로드가 오늘 단어를 모르므로 연결 화면으로 보낸다
// 휴대폰 앱에서 새 대화를 여는 주소는 클로드 문서에 없다. 앱이 안 열려도 웹으로는 열리는 주소를 쓴다 (2026-12-21 확인)
function talkRow() {
  if (!Link.isOn()) return linkRow("#/link", "both", t("talk.title"), t("talk.off"));
  return linkRow("https://claude.ai/new", "both", t("talk.title"), t("talk.on"));
}

// 홈의 알림 (AC-38). 큰 버튼 아래에 둔다: 위에 끼어들면 누르려던 버튼이 밀린다
function linkNews() {
  const cut = Link.isCut();
  const { words = [], state: got } = linkView.news ?? {};
  if (!cut && !words.length && got !== "full") return null;
  return h("section", { class: "card link-news", role: "status" },
    words.length > 0 && h("p", { class: "goal-line" }, icon("check"), t("link.news", { n: words.length })),
    words.length > 0 && h("p", { lang: "en" }, words.slice(0, 5).join(", "), words.length > 5 && " …"),
    words.length > 0 && h("p", { class: "muted small" }, t("mywords.saved.next")),
    got === "full" && h("p", { class: "warn-line" }, t("link.full")),
    cut && h("p", { class: "warn-line" }, t("link.cut")),
    cut && h("a", { class: "btn wide", href: "#/link" }, t("link.again")));
}

function renderLink() {
  renderTopbar(false);
  if (Link.isOn()) { drawLinked(); return; }
  const cut = Link.isCut();
  if (cut) Link.clear();                                 // 알림을 봤으니 홈에서는 거둔다
  const input = h("input", { class: "code-input", id: "link-code", type: "text", maxlength: 12, autocomplete: "off",
    autocapitalize: "characters", spellcheck: "false", placeholder: "ABCD 2345", required: "" });
  const msg = h("p", { class: "warn-line", role: "alert" });
  const go = h("button", { class: "btn primary wide", type: "submit" }, ...withIcon("arrow", t("link.go")));
  const form = h("form", { class: "card", onsubmit: async (ev) => {
    ev.preventDefault();
    go.disabled = true;
    msg.textContent = "";
    const result = await Link.pair(input.value);
    if (result !== "ok") { go.disabled = false; msg.textContent = t(`link.fail.${result}`); return; }
    linkView.checkedAt = Date.now();
    const got = await Link.receive(allExpressions());
    if (location.hash === "#/link") drawLinked(got);
    if (got.state === "ok" || got.state === "full") await Link.sendToday(todayWords());
  } },
    h("label", { for: "link-code" }, h("b", {}, t("link.code"))),
    h("p", { class: "muted small" }, t("link.code.desc")),
    input, go, msg);
  fill(app,
    h("h2", {}, t("link.title")),
    cut && h("p", { class: "warn-line" }, t("link.cut")),
    h("p", {}, t("link.desc")),
    h("section", { class: "card" },
      h("h3", {}, t("link.where")),
      h("ul", { class: "tips" }, ["1", "2", "3", "4", "5"].map((n) => h("li", {}, t(`link.where.${n}`))))),
    form,
    h("details", { class: "card words-help" },
      h("summary", {}, t("link.keep")),
      h("ul", { class: "tips" }, ["1", "2", "3"].map((n) => h("li", {}, t(`link.keep.${n}`))))));
}

function drawLinked(got = null) {
  const msg = h("p", { class: "warn-line", role: "alert" });
  const box = h("div", {});
  const idle = () => box.replaceChildren(
    h("button", { class: "text-btn", type: "button", onclick: ask }, t("link.off")));
  const ask = () => box.replaceChildren(
    h("p", {}, t("link.off.ask")),
    h("div", { class: "btn-row" },
      h("button", { class: "btn", type: "button", onclick: idle }, t("link.off.no")),
      h("button", { class: "btn", type: "button", onclick: async (ev) => {
        ev.currentTarget.disabled = true;
        const ok = await Link.disconnect();
        if (location.hash !== "#/link") return;
        if (ok) { linkView.news = null; renderLink(); app.prepend(h("p", { class: "goal-line", role: "status" }, icon("check"), t("link.off.done"))); }
        else { idle(); msg.textContent = t("link.off.fail"); }
      } }, t("link.off"))));
  idle();
  fill(app,
    h("h2", {}, t("link.title")),
    h("section", { class: "card" },
      h("p", { class: "goal-line" }, icon("check"), t("link.on", { date: Link.since() })),
      got && h("p", {}, got.words.length ? t("link.news", { n: got.words.length }) : t("link.none")),
      got?.words.length > 0 && h("p", { lang: "en" }, got.words.slice(0, 5).join(", "), got.words.length > 5 && " …"),
      got?.state === "full" && h("p", { class: "warn-line" }, t("link.full")),
      h("p", { class: "muted small" }, t("link.on.desc")),
      h("a", { class: "btn primary wide", href: "#/" }, t("link.home"))),
    h("section", { class: "card" }, h("h3", {}, t("link.off")), box, msg));
}
