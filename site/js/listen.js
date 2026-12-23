/* =========================================================
   쫑긋: 틀어 놓기 (2026-12-24, docs/requirements.md AC-102~109)
   외운 표현을 표현, 뜻, 예문, 예문 뜻, 예문 순서로 읽어 주고 멈출 때까지 저절로 넘어간다.
   묻고 답하는 '이동 중에 외우기'(slide.js, commute.js)와 달리 듣기만 한다.
   위쪽 Listen은 화면 없는 규칙(Node.js로 시험), 아래쪽은 화면이다.
     저장: jg:v1:listen = { order: [id], pos }  듣는 순서와 멈춘 자리
   지킬 것: 복습 기록, 하루 목표, 멈춰 둔 묶음(jg:v1:slide)은 건드리지 않는다 (AC-106).
   ========================================================= */

const Listen = ((Review) => {
  const KEY = "listen";
  const GAP = 500, NEXT_GAP = 1500;       // 말 사이, 표현 사이의 쉼 (밀리초)

  // 저장한 순서를 지금 들을 수 있는 표현(ids)에 맞춘다
  //   못 듣게 된 것(오늘 차례가 됨, 지움)은 빼고, 새로 들을 수 있는 것은 지금 듣던 표현 바로 다음에 넣는다
  function sync(ids, rnd = Math.random) {
    const saved = Review.load(KEY, {});
    const old = saved.order ?? [], at = saved.pos ?? 0;
    const can = new Set(ids), known = new Set(old);
    const before = old.slice(0, at).filter((id) => can.has(id));
    const [now, ...rest] = old.slice(at).filter((id) => can.has(id));
    const fresh = Review.shuffle(ids.filter((id) => !known.has(id)), rnd);
    const order = [...before, ...(now ? [now] : []), ...fresh, ...rest];
    const next = { order, pos: before.length < order.length ? before.length : 0 };
    Review.save(KEY, next);
    return next;
  }

  // 다음 표현으로. 마지막까지 읽었으면 처음으로 (AC-104)
  function advance() {
    const { order = [], pos = 0 } = Review.load(KEY, {});
    Review.save(KEY, { order, pos: pos + 1 < order.length ? pos + 1 : 0 });
  }

  // 읽을 차례 (AC-103). 예문이 없으면 표현을 한 번 더 읽는다
  // x: { word, meaning, en?, ko?, local }  local: 기기 안 음성으로만 (AC-20)
  function parts({ word, meaning, en, ko, local, exampleLocal = local }) {
    const say = (text, lang, own) => ({ text, lang, local: Boolean(own) });
    const list = [say(word, "en-US", local), say(meaning, "ko-KR", local),
      ...(en ? [say(en, "en-US", exampleLocal), ko && say(ko, "ko-KR", exampleLocal), say(en, "en-US", exampleLocal)] : [say(word, "en-US", local)])];
    return [...list.filter(Boolean).flatMap((p) => [p, { pause: GAP }]).slice(0, -1), { pause: NEXT_GAP }];
  }

  return { sync, advance, parts };
})(typeof module !== "undefined" ? require("./review.js") : Review);

if (typeof module !== "undefined") module.exports = Listen;

/* ---------- 화면 ---------- */

const listenView = { playing: false, token: 0, box: null };

// 들을 수 있는 표현: 한 번이라도 떠올려 본 것. 오늘 차례인 복습은 뺀다 (AC-105)
// 복습 전에 들으면 답을 듣고 시험 보는 셈이 되기 때문이다
function listenPool() {
  const cards = Review.getCards().filter((k) => cardInfo(k) && Review.get(k.id)?.history.length > 0);
  const due = new Set(Review.due(cards).map((k) => k.id));
  return { ids: cards.map((k) => k.id).filter((id) => !due.has(id)), waiting: due.size };
}
// 이 기기에 기기 안 영어 음성이 없으면 내 단어는 읽을 수 없다
const canHear = (id) => speech.supported && (!id.startsWith("w:") || Boolean(speech.voiceFor("en-US", true)));

function haltListen() {
  listenView.token += 1;
  if (!listenView.playing) return;
  listenView.playing = false;
  if (speech.owner === "listen") speech.stop();
  keepScreenOn(false);
}
// 다른 화면으로 갈 때 정리한다 (app.js의 route가 부른다)
function cleanupListen() {
  haltListen();
  listenView.box = null;
}

// 다른 앱으로 가거나 화면이 꺼지면 멈춘다. 돌아와서 한 번 누르면 멈춘 표현부터 잇는다 (AC-107)
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && listenView.playing) { haltListen(); drawListen(); }
});

function renderListen() {
  renderTopbar(false);
  listenView.box = h("section", { class: "card slide", "aria-live": "off" });
  app.replaceChildren(h("h2", {}, t("listen.title")), h("p", { class: "muted small" }, t("listen.desc")), listenView.box);
  drawListen();
}

// note: 소리가 나지 않아 멈췄을 때 보여 줄 안내 (AC-108)
function drawListen(note = null) {
  if (!listenView.box) return;
  const { ids, waiting } = listenPool();
  if (!ids.length) {
    fill(listenView.box,
      h("p", {}, t(waiting ? "listen.alldue" : "listen.empty", { n: waiting })),
      h("button", { class: "btn primary wide", type: "button", onclick: openCommute }, ...withIcon("walk", t("home.commute"))));
    return;
  }
  const { order, pos } = Listen.sync(ids);
  const item = itemOf(order[pos]);
  const s = sentencesOf(item)[0] ?? item.example;
  const on = listenView.playing;
  fill(listenView.box,
    h("p", { class: "muted small slide-head" }, h("span", {}, t("listen.where", { n: pos + 1, total: order.length }))),
    h("div", { class: "slide-face" },
      h("p", { class: "slide-word", lang: "en" }, item.text),
      item.ipa && h("p", { class: "muted" }, item.ipa),
      h("p", { class: "slide-meaning" }, item.meaning),
      s && h("div", { class: "slide-example" },
        h("p", { lang: "en" }, ...(s.match ? markText(s.en, s.match) : [s.en])), s.ko && h("p", { class: "muted small" }, s.ko))),
    note && h("p", { class: "warn-line", role: "status" }, note),
    h("button", { class: "btn primary wide", type: "button", onclick: on ? () => { haltListen(); drawListen(); } : playListen },
      ...withIcon(on ? "pause" : "play", t(on ? "listen.stop" : "listen.play"))),
    waiting > 0 && h("p", { class: "muted small" }, t("listen.waiting", { n: waiting })),
    h("p", { class: "muted small" }, t("listen.screen")),
    wakeNote());
}

function playListen() {
  haltListen();
  if (!listenPool().ids.some(canHear)) { drawListen(t("listen.novoice")); return; }
  speech.unlock();
  listenView.playing = true;
  keepScreenOn(true);
  listenStep(listenView.token);
}

function listenStep(token) {
  if (token !== listenView.token) return;
  const { ids } = listenPool();
  if (!ids.some(canHear)) { haltListen(); drawListen(ids.length ? t("listen.novoice") : null); return; }
  while (!canHear(currentListen(ids))) Listen.advance();            // 읽을 수 없는 표현은 건너뛴다
  const item = itemOf(currentListen(ids));
  const s = sentencesOf(item)[0] ?? item.example;
  drawListen();
  const before = speech.spoken;
  speech.start("listen", Listen.parts({ word: Slide.sayEn(item.text), meaning: Slide.sayKo(item.meaning), en: s?.en, ko: s?.ko,
    local: item.personal, exampleLocal: s?.personal }), () => {
    if (token !== listenView.token) return;
    if (speech.spoken === before) { haltListen(); drawListen(t("listen.novoice")); return; }      // 소리가 한 번도 안 났다 (AC-108)
    Listen.advance();
    listenStep(token);
  });
}
const currentListen = (ids) => { const { order, pos } = Listen.sync(ids); return order[pos]; };
