/* =========================================================
   쫑긋: 문장으로 말하기 (2026-12-23, docs/requirements.md AC-88~95)
   한국어 뜻만 보고 영어 문장을 통째로 말해 본 뒤 답과 견준다. 시간 제한은 없다.
   빈칸 하나를 떠올리는 문장 복습, 섞어 복습(slide.js)과 달리 문장 전체를 스스로 만든다.
   위쪽 Speak는 화면 없는 규칙(Node.js로 시험), 아래쪽은 화면이다.
     저장: jg:v1:speak = { id: { at, ex } }  마지막으로 말해 본 날과 예문 번호
   지킬 것: 복습 기록과 하루 목표는 바꾸지 않는다 (AC-94).
   ========================================================= */

const Speak = ((Review) => {
  const KEY = "speak";
  const SIZE = 5;                   // AS-36

  // 어떤 문장을 낼까 (AC-90)
  // learned: [{ id, n, due }]  이미 외운 단어, 쓸 수 있는 예문 수, 오늘 차례인 복습인지
  //   오늘 차례인 단어는 뒤로 미룬다: 복습 전에 답을 보면 복습이 쉬워진다
  //   그다음은 말해 본 지 오래된 것부터. 같으면 섞는다. 예문이 여럿이면 지난번 다음 것
  function choose(learned, rnd = Math.random) {
    const log = Review.load(KEY, {});
    const lastAt = (w) => log[w.id]?.at ?? "";
    return Review.shuffle(learned.filter((w) => w.n > 0), rnd)
      .sort((a, b) => Number(Boolean(a.due)) - Number(Boolean(b.due)) || lastAt(a).localeCompare(lastAt(b)))
      .slice(0, SIZE)
      .map((w) => ({ id: w.id, ex: log[w.id] ? (log[w.id].ex + 1) % w.n : 0 }));
  }

  const start = (items) => ({ queue: items.map((x) => ({ ...x, again: false })), pos: 0, total: items.length, ok: 0 });
  const current = (run) => run.queue[run.pos] ?? null;

  // '말했다 / 못 했다'. 못 한 문장은 묶음 끝에 1번만 더 낸다 (AC-93)
  function answer(run, ok) {
    const item = current(run);
    if (!item) return run;
    Review.save(KEY, { ...Review.load(KEY, {}), [item.id]: { at: Review.today(), ex: item.ex } });
    const again = !ok && !item.again;
    return { ...run, pos: run.pos + 1, ok: run.ok + (ok && !item.again ? 1 : 0),
      queue: again ? [...run.queue, { ...item, again: true }] : run.queue };
  }

  return { SIZE, choose, start, current, answer };
})(typeof module !== "undefined" ? require("./review.js") : Review);

if (typeof module !== "undefined") module.exports = Speak;

/* ---------- 화면 ---------- */

const REPEAT_GAP = 2000;          // 계속 듣기에서 문장 사이의 쉼 (AC-100, AS-38)
const speakView = { stop: null }; // 계속 듣는 중이면 멈추는 함수
// 다른 화면이나 다른 앱으로 가면 되풀이를 멈춘다 (AC-107)
function cleanupSpeak() { speakView.stop?.(); }
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") cleanupSpeak();
});

// 말해 볼 예문: 뜻이 있는 것만 (뜻이 문제이므로)
const speakSentences = (id) => sentencesOf(itemOf(id)).filter((s) => s.ko);

// 이미 외운 단어: 한 번이라도 떠올려 본 것
function speakPool() {
  const cards = Review.getCards();
  const due = new Set(Review.due(cards).map((k) => k.id));
  return cards.filter((k) => Review.get(k.id)?.history.length > 0)
    .map((k) => ({ id: k.id, n: speakSentences(k.id).length, due: due.has(k.id) }));
}

function renderSpeak() {
  renderTopbar(false);
  const items = Speak.choose(speakPool());
  const home = () => h("a", { class: "btn wide", href: "#/" }, t("back"));
  if (!items.length) {                                              // AC-95
    app.replaceChildren(
      h("h2", {}, t("speak.title")),
      h("p", {}, t("speak.empty")),
      h("button", { class: "btn primary wide", type: "button", onclick: openCommute }, ...withIcon("walk", t("home.commute"))),
      home());
    return;
  }

  speech.voiceFor("en-US", true);                                   // 첫 문장을 읽기 전에 음성 목록을 부르게 한다
  let run = Speak.start(items);
  const box = h("div", {});
  const next = (ok) => { cleanupSpeak(); speech.stop(); run = Speak.answer(run, ok); draw(); window.scrollTo(0, 0); };

  const draw = () => {
    const item = Speak.current(run);
    if (!item) {
      box.replaceChildren(
        h("section", { class: "card" },
          h("p", { class: "goal-line" }, icon("check"), t("speak.done", { n: run.total })),
          h("p", {}, t("speak.done.ok", { n: run.ok })),
          h("p", { class: "muted small" }, t("speak.kept"))),
        h("button", { class: "btn primary wide", type: "button", onclick: route }, ...withIcon("mic", t("speak.more"))),
        home());
      return;
    }
    const list = speakSentences(item.id);
    const s = list[item.ex] ?? list[0];
    // 내 예문은 기기 안 음성으로만 읽는다 (AC-20)
    const line = { text: s.en, lang: "en-US", local: Boolean(s.personal) };
    const say = () => speech.start("speak", [line]);

    // 계속 듣기: 멈추거나 다음으로 갈 때까지 2초 쉬고 되풀이한다 (AC-100, AC-101)
    const silent = h("p", { class: "warn-line small", role: "status", hidden: true }, t("listen.novoice"));
    const loopBtn = h("button", { class: "play-pill", type: "button", onclick: () => (speakView.stop ? speakView.stop() : repeat()) });
    const drawLoop = () => loopBtn.replaceChildren(icon(speakView.stop ? "stop" : "repeat"), t(speakView.stop ? "speak.loop.stop" : "speak.loop"));
    const repeat = () => {
      let on = true;
      silent.hidden = true;
      speakView.stop = () => { on = false; speakView.stop = null; speech.stop(); keepScreenOn(false); drawLoop(); };
      keepScreenOn(true);
      drawLoop();
      const round = () => {
        const before = speech.spoken;
        speech.start("speak", [line, { pause: REPEAT_GAP }], () => {
          if (!on) return;
          if (speech.spoken === before) { speakView.stop(); silent.hidden = false; return; }     // 소리가 안 났다 (AC-108)
          round();
        });
      };
      round();
    };
    drawLoop();

    const below = h("div", { "aria-live": "polite" });
    const solve = () => {                                           // AC-92
      below.replaceChildren(
        h("p", { class: "speak-en", lang: "en" }, ...(s.match ? markText(s.en, s.match) : [s.en])),
        speech.supported ? loopBtn : "",
        silent,
        s.personal && Review.getSettings().slide_sound && !speech.voiceFor("en-US", true) ? h("p", { class: "warn-line small" }, t("slide.nolocal")) : "",
        h("p", { class: "muted small" }, t("speak.judge")),
        h("div", { class: "speak-answers" },
          h("button", { class: "btn soft", type: "button", onclick: () => next(false) }, t("speak.no")),
          h("button", { class: "btn primary", type: "button", onclick: () => next(true) }, t("speak.yes"))));
      // 음성 목록은 늦게 준비되는 기기가 있어 미리 따지지 않는다. 읽을 음성이 없으면 speech가 조용히 넘어간다
      if (speech.supported && Review.getSettings().slide_sound) say();        // 소리를 꺼 두었으면 저절로 읽지 않는다 (AC-09)
      below.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    below.append(h("button", { class: "btn primary wide", type: "button", onclick: solve }, ...withIcon("eye", t("speak.show"))));

    box.replaceChildren(
      h("p", { class: "muted small" }, item.again ? t("speak.retry") : t("speak.count", { n: run.pos + 1, total: run.total })),
      h("section", { class: "card speak-card" },
        h("p", { class: "muted small" }, t("speak.ask")),
        h("p", { class: "speak-ko" }, s.ko),
        below));
  };

  draw();
  app.replaceChildren(h("h2", {}, t("speak.title")), h("p", { class: "muted small" }, t("speak.desc")), box);
}
