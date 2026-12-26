/* =========================================================
   쫑긋: 이동 중 화면 (2026-12-20, 기능요구서 F-24)
   규칙은 slide.js에 있고, 이 파일은 화면, 시간, 소리, 화면 켜 두기만 맡는다.
   app.js의 도구(h, t, icon, withIcon, renderTopbar, speech)와 loop.js의 sortedContents를 쓴다.
   화면 켜 두기는 필드워드 app.js의 keepScreenOn을 가져와 바꿨다.
   ========================================================= */

const commuteView = {
  token: 0,           // 멈추거나 새로 시작할 때마다 바뀐다. 예전 시간표가 뒤늦게 화면을 바꾸지 않게
  timer: null,
  skipVoice: null,    // 소리를 끄면 읽기를 기다리지 않고 시간표만 따르게
  playing: false,
  box: null,
  lock: null,
  wantLock: false,    // 화면을 켜 두어야 하는지. 틀어 놓기(listen.js)와 계속 듣기(speak.js)도 함께 쓴다
  lockRefused: false,
};

// 다른 화면으로 갈 때 정리한다 (app.js의 route가 부른다). 멈춘 자리는 이미 저장돼 있다
function cleanupCommute() {
  haltCommute();
  commuteView.box = null;
}

function haltCommute() {
  commuteView.token += 1;
  commuteView.playing = false;
  clearTimeout(commuteView.timer);
  commuteView.skipVoice = null;
  if (speech.owner === "commute") speech.stop();
  keepScreenOn(false);
}

/* ---------- 단어 찾기 ---------- */
// 단어 id는 "<콘텐츠 id>:<표현 번호>". 글자와 뜻은 콘텐츠 데이터가 정본이다.
// 예문은 내가 쓴 문장이 있으면 그것을 먼저 보여 준다
// 붙여 넣은 단어(w:)는 글자가 카드에 있고, 기기 안 음성으로만 읽는다
function itemOf(id) {
  if (id.startsWith("w:")) {
    const card = Review.getCards().find((k) => k.id === id);
    return card ? { id, text: card.text, ipa: card.ipa, meaning: card.ko, example: mineOf(card), sentence: mineOf(card), card, personal: true } : null;
  }
  const cut = id.lastIndexOf(":");
  const c = contentById(id.slice(0, cut));
  const n = Number(id.slice(cut + 1));
  const e = c?.expressions?.[n];
  if (!e) return null;
  const mine = mineOf(Review.getCards().find((k) => k.id === id));
  const s = c.sentences[e.sentence];          // 기본 표현은 표현 자리가 표시된 원래 문장으로 묻는다
  return { id, text: e.text, meaning: e.meaning_ko, example: mine ?? e.examples?.[0],
    sentence: mine ?? (s && { en: s.en, ko: s.ko, match: e.match }),
    card: { id, content_id: c.id, expr: n, text: e.text } };
}

// personal: 내 예문은 기기 안 음성으로만 읽는다 (AC-20)
const mineOf = (card) => (card?.mine ? { en: card.mine, ko: card.mine_ko, match: Words.findIn(card.mine, card.text), personal: true } : null);

// 문장으로 물을 수 있는지: 예문의 뜻이나 빈칸 문장 가운데 하나는 있어야 한다
const usable = (s) => Boolean(s && (s.ko || Words.blank(s.en, s.match)));
const hasSentence = (id) => usable(itemOf(id)?.sentence);

// 섞어 복습에 쓸 예문들 (AC-71): 처음 것은 평소 문장 문제와 같다. 기본 표현은 콘텐츠의 예문도 쓴다
function sentencesOf(item) {
  if (!item) return [];
  const e = item.card?.content_id ? contentById(item.card.content_id)?.expressions?.[item.card.expr] : null;
  const more = (e?.examples ?? []).map((x) => ({ en: x.en, ko: x.ko, match: Words.findIn(x.en, item.text) }));
  const seen = new Set();
  return [item.sentence, ...more].filter((s) => usable(s) && !seen.has(s.en) && seen.add(s.en));
}
// 이번 단계에 보여 줄 단어. 섞어 복습이면 고른 예문으로 바꾼다
function stepItem(st) {
  const item = st && itemOf(st.id);
  if (!item || st.kind !== "mix") return item;
  const list = sentencesOf(item);
  return { ...item, sentence: list[st.ex] ?? list[0] ?? item.sentence };
}

// 섞어 복습에 넣을 수 있는 단어 (AC-66, AC-70): 한 번이라도 떠올렸고, 오늘 차례가 아니고, 예문이 있는 것
// 오래 안 본 것이 앞에 오게 넘긴다
function mixPool() {
  const due = new Set(Review.due(Review.getCards()).map((k) => k.id));
  return Review.getCards()
    .map((c) => ({ c, rec: Review.get(c.id) }))
    .filter(({ c, rec }) => rec?.history.length > 0 && !due.has(c.id))
    .sort((a, b) => a.rec.last_at.localeCompare(b.rec.last_at))
    .map(({ c, rec }) => ({ id: c.id, day: rec.first_at ?? c.added_at, n: sentencesOf(itemOf(c.id)).length }))
    .filter((w) => w.n > 0);
}
const pickMix = () => Slide.chooseMix(mixPool());
// '섞어서 더 하기' 버튼. 섞을 단어가 없으면 그리지 않는다 (replaceChildren에 바로 넣으므로 null 대신 빈 글자)
function mixButton(primary = false) {
  if (!mixPool().length) return "";
  return h("div", {},
    h("button", { class: `btn wide${primary ? " primary" : ""}`, type: "button", onclick: () => {
      if (Review.getSettings().slide_sound) speech.unlock();
      if ((location.hash || "#/") === "#/commute/mix") route(); else location.hash = "#/commute/mix";
    } }, ...withIcon("both", t("mix.go"))),
    h("p", { class: "muted small center" }, t("mix.desc")));
}

// 지금 할 수 있는 단어: 오늘 몫의 복습(due)과 새 단어(fresh), 그리고 오늘 남은 새 단어 수(newLeft).
// 새 단어는 붙여 넣은 것 먼저, 그다음 아직 카드가 없는 표현 (콘텐츠 고르기 화면의 순서)
function wordPool() {
  const cards = Review.getCards();
  const day = Review.dayPlan(cards.filter((k) => itemOf(k.id)));
  const mine = cards.map((k) => k.id).filter((id) => Review.isUntried(id) && itemOf(id));
  // '내 단어만 외우기'(AC-59)는 여기서만 거른다. 이미 외운 기본 표현은 카드가 있어 day.due에 남는다
  const exprs = Review.getSettings().mine_only ? [] : sortedContents().flatMap((c) => (c.expressions ?? []).map((_, n) => `${c.id}:${n}`))
    .filter((id) => !Review.get(id));
  // 결과를 아직 안 누른 새 단어도 오늘 몫에 든다
  const waiting = Slide.pending().filter((p) => p.kind === "new").length;
  return { due: day.due.map((k) => k.id), later: day.later, rest: day.rest, waiting,
    newLeft: Math.max(day.newLeft - waiting, 0), fresh: [...mine, ...exprs] };
}
// 오늘 몫의 복습 먼저, 다 끝났으면 오늘 몫의 새 단어. 몫을 마쳤으면 null
// more: '새 단어 n개 더'를 눌렀다 (AC-113)
function pickBundle(more = false) {
  const { due, fresh, newLeft } = wordPool();
  return Slide.choose(due, fresh.slice(0, newLeft || (more ? Review.newPerDay() : 0)), undefined, hasSentence);
}

// 홈의 진행 링: 오늘 떠올린 단어 수 / 오늘 할 단어 수
//   오늘 몫 = 남은 복습(40개까지) + 남은 새 단어. 몫을 마치면 꽉 찬다
function wordsToday() {
  const { due, fresh, newLeft, waiting, later, rest } = wordPool();
  const done = Review.getToday().seen.length;
  const left = Math.min(newLeft, fresh.length);
  return { done, total: Math.max(done + due.length + left + waiting, 1), due: due.length, fresh: left, waiting, later, rest, more: fresh.length > 0 };
}

// 클로드에 알려 줄 오늘 단어의 글자 (AC-43): 오늘 떠올린 단어 + 남은 복습. 둘 다 없으면 새 단어 한 묶음
function todayWords() {
  const { due, fresh } = wordPool();
  const today = [...Review.getToday().seen, ...due];
  const ids = today.length ? today : fresh.slice(0, Review.newPerDay());
  return [...new Set(ids.map((id) => itemOf(id)?.text).filter(Boolean))];
}

/* ---------- 화면 켜 두기 (Wake Lock API) ---------- */
// 화면이 꺼지면 브라우저가 읽기를 멈춘다. 도는 동안에만 켜 두고, 거절되면 화면에 알린다 (AC-10, AC-11)
async function keepScreenOn(on) {
  commuteView.wantLock = on;
  if (!on) {
    commuteView.lock?.release().catch(() => {});
    commuteView.lock = null;
    return;
  }
  if (commuteView.lock) return;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (!commuteView.wantLock || commuteView.lock) { lock.release().catch(() => {}); return; }   // 기다리는 사이 멈췄다
    commuteView.lock = lock;
    lock.addEventListener("release", () => { if (commuteView.lock === lock) commuteView.lock = null; });
  } catch {
    commuteView.lockRefused = true;       // 지원하지 않거나(wakeLock 없음) 배터리 절약 모드로 거절
    const note = document.querySelector(".slide-note");
    if (note) note.hidden = false;
  }
}

// 다른 앱으로 가거나 화면이 꺼지면 멈춘다. 돌아와도 저절로 소리가 나지 않고 '이어 하기'를 기다린다 (AC-12)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && commuteView.playing) pauseCommute();
});

/* ---------- 시작과 멈춤 ---------- */
// 홈의 '이동 중' 버튼. 아이폰은 버튼을 누른 순간에만 소리 잠금이 풀린다
function openCommute() {
  if (Review.getSettings().slide_sound) speech.unlock();
  location.hash = "#/commute";
}

// mix: '섞어서 더 하기'로, more: '새 단어 n개 더'로 왔다. 멈춘 묶음이 있으면 그것부터 (버리지 않는다)
function renderCommute(mix = false, more = false) {
  renderTopbar(false);
  commuteView.box = h("section", { class: "card slide", "aria-live": "off" });
  app.replaceChildren(h("h2", {}, t("slide.title")), commuteView.box);
  if (Slide.session()) drawPaused();
  else startBundle(mix, more);
}

function startBundle(mix = Slide.session()?.kind === "mix", more = false) {
  startedMix = mix;
  const bundle = mix ? pickMix() : pickBundle(more);
  if (!bundle) { drawEmpty(); return; }
  Slide.start(bundle);
  playCommute();
}

function pauseCommute() {
  haltCommute();
  if (commuteView.box) drawPaused();
}

function playCommute() {
  haltCommute();
  commuteView.playing = true;
  keepScreenOn(true);
  runStep(commuteView.token);
}

// 한 단어: 앞면 → 기다림 → 뒷면 → 다음 단어
async function runStep(token) {
  const alive = () => token === commuteView.token;
  while (alive()) {
    const st = Slide.step();
    if (!st) { haltCommute(); drawResults(); return; }
    const item = stepItem(st);
    if (item) {                                   // 콘텐츠에서 빠진 표현은 건너뛴다
      const ms = st.front === "cloze" && item.sentence?.en ? Slide.sentenceMs(item.sentence.en) : st;   // 문장은 길이에 맞춘다
      drawStep(st, item, st.front);
      await phase(st.front, item, ms.frontMs);
      if (!alive()) return;
      if (st.back) {
        drawStep(st, item, st.back === "sentence" ? "sentence" : "both", st.back);
        await phase(st.back, item, ms.backMs, st.readExample);
        if (!alive()) return;
      }
    }
    Slide.advance();
  }
}

// 정한 시간과 읽기가 둘 다 끝나면 넘어간다. 소리를 꺼도 같은 시간표다 (AC-09)
function phase(side, item, ms, readExample = false) {
  const timer = new Promise((done) => { commuteView.timer = setTimeout(done, ms); });
  if (!speech.supported || !Review.getSettings().slide_sound) return timer;
  const word = { text: Slide.sayEn(item.text), lang: "en-US", local: item.personal };
  const meaning = { text: Slide.sayKo(item.meaning), lang: "ko-KR", local: item.personal };
  const s = item.sentence;
  const parts = {
    word: [word],
    meaning: [meaning],
    both: [word, { pause: 400 }, meaning],
    cloze: s && [s.ko ? { text: s.ko, lang: "ko-KR", local: s.personal } : meaning],
    sentence: s && [{ text: s.en, lang: "en-US", local: s.personal }],
  }[side] ?? [word];
  if (readExample && item.example) parts.push({ pause: 400 }, { text: item.example.en, lang: "en-US", local: item.example.personal });
  const voice = new Promise((done) => {
    commuteView.skipVoice = done;
    speech.start("commute", parts, done);
  });
  return Promise.all([timer, voice]);
}

function toggleSound() {
  const on = !Review.getSettings().slide_sound;
  Review.setSettings({ slide_sound: on });
  if (on) speech.unlock();
  else { speech.stop(); commuteView.skipVoice?.(); }
  return on;
}

/* ---------- 그리기 ---------- */
function soundButton() {
  const btn = h("button", { class: "btn", type: "button", onclick: () => { toggleSound(); draw(); } });
  const draw = () => {
    const on = Review.getSettings().slide_sound;
    btn.setAttribute("aria-pressed", String(on));
    btn.replaceChildren(...withIcon(on ? "speaker" : "mute", t(on ? "slide.sound.on" : "slide.sound.off")));
  };
  draw();
  return btn;
}

// 문장으로 물을 때의 면. 예문 뜻과 문장의 자리는 답이 나와도 그대로 둔다
function sentenceFace(item, solved) {
  const s = item.sentence;
  if (!s) return h("div", { class: "slide-face" }, h("p", { class: "slide-meaning" }, item.meaning), solved && h("p", { class: "slide-word", lang: "en" }, item.text));
  const blank = Words.blank(s.en, s.match);
  return h("div", { class: "slide-face" },
    h("p", { class: "slide-meaning" }, s.ko || item.meaning),
    h("p", { class: "slide-sentence", lang: "en" }, solved ? (s.match ? markText(s.en, s.match) : s.en)
      : blank ?? h("span", { class: "slide-blank" }, "?")),
    h("div", { class: `slide-example${solved ? "" : " slide-hidden"}`, "aria-hidden": !solved && "true" },
      h("p", { lang: "en" }, h("b", {}, item.text), " ", item.ipa && h("span", { class: "muted small" }, item.ipa)),
      h("p", { class: "muted small" }, item.meaning)));
}

// side: 지금 보이는 면(word / meaning / both / cloze / sentence), revealed: 방금 나온 면
function drawStep(st, item, side, revealed = null) {
  const showWord = side !== "meaning", showMeaning = side !== "word";
  const ask = revealed ? "slide.ask.check" : { both: "slide.ask.both", word: "slide.ask.word", cloze: "slide.ask.cloze" }[side] ?? "slide.ask.meaning";
  fill(commuteView.box,
    slideHead(st),
    side === "cloze" || side === "sentence" ? sentenceFace(item, side === "sentence") : h("div", { class: "slide-face" },
      h("p", { class: "slide-word", lang: "en" }, showWord ? item.text : h("span", { class: "slide-blank" }, "?")),
      side === "both" && item.ipa && h("p", { class: "muted" }, item.ipa),
      h("p", { class: "slide-meaning" }, showMeaning ? item.meaning : h("span", { class: "slide-blank" }, "?")),
      // 예문은 답이 다 보일 때만 (먼저 보이면 떠올리기 전에 답을 알게 된다)
      side === "both" && item.example && h("div", { class: "slide-example" },
        h("p", { lang: "en" }, item.example.en), item.example.ko && h("p", { class: "muted small" }, item.example.ko))),
    h("p", { class: "slide-ask" }, t(ask)),
    h("div", { class: "slide-controls" },
      h("button", { class: "btn primary", type: "button", onclick: pauseCommute }, ...withIcon("pause", t("slide.pause"))),
      soundButton()),
    silentNote(item),
    wakeNote());
}

// 붙여 넣은 단어인데 기기 안 음성이 없으면 글자로만 보인다고 알린다
const silentNote = (item) => (item.personal || item.sentence?.personal) && Review.getSettings().slide_sound
  && !(speech.voiceFor("en-US", true) && speech.voiceFor("ko-KR", true))
  && h("p", { class: "warn-line small" }, t("slide.nolocal"));

const slideHead = (st) => h("p", { class: "muted small slide-head" },
  h("b", {}, t(`slide.kind.${st.kind}`)),
  h("span", {}, t("slide.where", { lap: st.lap, laps: st.laps, n: st.n, total: st.total })));

const wakeNote = () => h("p", { class: "warn-line small slide-note", hidden: !commuteView.lockRefused && "hidden" }, t("slide.wake"));

function drawPaused() {
  const st = Slide.step();
  const item = stepItem(st);
  commuteView.box.replaceChildren(
    slideHead(st),
    st.front === "cloze" && item ? sentenceFace(item, false) : h("div", { class: "slide-face" },
      item && h("p", { class: st.front === "meaning" ? "slide-meaning" : "slide-word", lang: st.front === "meaning" ? "ko" : "en" },
        st.front === "meaning" ? item.meaning : item.text)),
    h("p", { class: "slide-ask" }, t("slide.paused")),
    h("div", { class: "slide-controls" },
      h("button", { class: "btn primary", type: "button", onclick: () => {
        if (Review.getSettings().slide_sound) speech.unlock();
        playCommute();
      } }, ...withIcon("play", t("slide.resume"))),
      soundButton()),
    h("p", { class: "center small" },
      h("button", { class: "text-btn", type: "button", onclick: () => { Slide.abandon(); startBundle(st.kind === "mix", st.kind === "new"); } }, t("slide.restart"))));
}

// 오늘 몫을 마친 뒤에 고를 것: 섞어서 더 하기, 새 단어 n개 더 (AC-113). 넘어간 복습과 쉬는 까닭도 알린다
function afterToday() {
  const { later, rest, fresh } = wordPool();
  return h("div", {},
    rest && h("p", { class: "muted small center" }, later ? t("day.later", { n: later, max: Review.DAY_REVIEWS }) : t("day.rest", { max: Review.DAY_REVIEWS })),
    mixButton(true),
    fresh.length > 0 && h("button", { class: "btn wide", type: "button", onclick: () => {
      if (Review.getSettings().slide_sound) speech.unlock();
      if (location.hash === "#/commute/more") route(); else location.hash = "#/commute/more";
    } }, ...withIcon("arrow", t("day.more", { n: Math.min(Review.newPerDay(), fresh.length) }))));
}

function drawEmpty() {
  const { later, fresh } = wordPool();
  if (later || fresh.length) {
    commuteView.box.replaceChildren(h("p", {}, t("day.done")), afterToday(), h("a", { class: "btn wide", href: "#/" }, t("back")));
    return;
  }
  const mineOnly = Review.getSettings().mine_only;
  commuteView.box.replaceChildren(
    h("p", {}, t(mineOnly ? "slide.empty.mine" : "slide.empty")),
    mixButton(true),
    mineOnly ? h("a", { class: "btn wide", href: "#/words" }, t("mywords.title"))
      : h("a", { class: "btn wide", href: "#/library" }, t("home.library")));
}

// 묶음이 끝났다: 단어마다 '나왔다 / 안 나왔다' (AC-13). 누르지 않고 떠나면 홈에서 다시 보여 준다 (AC-15)
let startedMix = false;      // 결과 없이 끝난 섞어 복습도 '한 묶음 더'가 섞어 복습이 되게
function drawResults() {
  if (!Slide.pending().some((p) => itemOf(p.id))) { renderBundleDone(0, false, startedMix); return; }
  commuteView.box.replaceChildren(resultList(), h("p", { class: "muted small" }, t("slide.result.later")));
  window.scrollTo(0, 0);
}

// 맞춰 보기의 틀린 뜻을 뽑을 단어들: 내가 모은 단어와 쫑긋의 표현 전체
const meaningPool = () => [
  ...Review.getCards().map((c) => itemOf(c.id)).filter(Boolean).map((x) => ({ text: x.text, ko: x.meaning })),
  ...allExpressions(),
];

// 결과를 안 누른 단어 목록. 이동 중 화면과 홈이 함께 쓴다. 모두 누르면 마침 화면으로
function resultList() {
  const waiting = Slide.pending();
  const rows = waiting.map((p) => itemOf(p.id)).filter(Boolean);
  let left = rows.length;
  let bundle = false;          // 이번에 누른 것으로 한 묶음이 끝났는지
  const mix = waiting.length > 0 && waiting.every((p) => p.kind === "mix");
  const row = (item) => {
    const li = h("li", {});
    const word = (open) => h("div", { class: "result-word" }, h("b", { lang: "en" }, item.text),
      open && h("span", { class: "muted small" }, item.meaning));
    // pick: 맞춰 보기에서 고른 뜻이 맞았는지. 묻지 않았으면 없다
    const save = (ok, pick) => {
      const before = Review.bundlesToday();
      const rec = Slide.answer(item.id, ok, item.card, pick);
      if (Review.bundlesToday() > before) bundle = true;
      const kind = waiting.find((p) => p.id === item.id)?.kind;
      const after = kind === "mix" ? t(ok ? "mix.kept" : "mix.soon") : rec && t("review.in", { d: Review.intervalFor(rec.box) });
      const missed = pick === false;
      fill(li, word(!missed),
        h("span", { class: "result-saved small", role: "status" }, icon(ok ? "check" : "repeat"),
          t(ok ? "slide.yes" : "slide.no"), after && ` · ${after}`),
        missed && h("p", { class: "result-right" }, t("check.wrong"), " ", h("b", {}, item.meaning)));
      left -= 1;
      // 마지막 결과를 볼 틈. 틀렸으면 맞는 뜻을 읽을 만큼 더 둔다
      if (left === 0) setTimeout(() => { if (li.isConnected) renderBundleDone(rows.length, bundle, mix); }, missed ? 3000 : 700);
    };
    // '나왔다'를 누르면 뜻을 한 번 고르게 한다 (AC-75, AC-78). 보기를 못 만들면 그대로 기록한다 (AC-79)
    const check = () => {
      const options = Words.choices({ text: item.text, ko: item.meaning }, meaningPool());
      if (!options) { save(true); return; }
      const s = item.sentence?.en ? item.sentence : item.example;
      const first = h("p", { class: "result-ask", tabindex: "-1" }, t("check.ask"));
      fill(li, word(false),
        s?.en && h("p", { class: "result-example", lang: "en" }, s.match ? markText(s.en, s.match) : s.en),
        first,
        h("div", { class: "result-options" }, options.map((o) =>
          h("button", { class: "btn", type: "button", onclick: () => save(o.correct, o.correct) }, o.ko))));
      first.focus({ preventScroll: true });
      li.scrollIntoView({ block: "nearest" });
    };
    // 뜻은 누른 뒤에 보여 준다. 먼저 보이면 맞춰 보기의 답이 된다
    fill(li, word(false), h("div", { class: "result-buttons" }, [true, false].map((ok) =>
      h("button", { class: "btn small", type: "button", "aria-label": `${item.text}: ${t(ok ? "slide.yes" : "slide.no")}`,
        onclick: () => (ok ? check() : save(false)) }, t(ok ? "slide.yes" : "slide.no")))));
    return li;
  };
  return h("div", {}, h("h3", {}, t("slide.result.ask")),
    h("p", { class: "muted small" }, t("check.desc")),
    waiting.some((p) => p.kind === "sentence" || p.kind === "mix") && h("p", { class: "muted small" }, t("slide.result.sentence")),
    h("ul", { class: "result-list" }, rows.map(row)));
}

// 마침 화면: 한 묶음을 마치면 토끼가 간식을 먹고(AC-34), 하루 목표를 처음 이루면 축하한다
// mix: 섞어 복습을 마쳤다. '한 묶음 더'도 섞어 복습으로
function renderBundleDone(n, bundle, mix = false) {
  renderTopbar(false);
  const met = Review.goalMet(Review.getCards());
  const firstGoal = met && Review.getSettings().celebrated_on !== Review.today();
  if (firstGoal) Review.setSettings({ celebrated_on: Review.today() });
  const dayDone = !mix && !pickBundle();        // 오늘 몫이 더 없다
  rabbitNext = bundle;
  const occ = todayOccasion();
  const { art, note } = rabbitMoment(occ);
  // 같은 주소에 머문 채로도 다시 그려야 하므로 주소가 같으면 route를 바로 부른다
  const go = (hash) => () => { if ((location.hash || "#/") === hash) route(); else location.hash = hash; };
  app.replaceChildren(
    h("section", { class: "card welcome" }, art,
      h("h2", {}, t(met ? "done.goal" : "slide.done.title")),
      note,
      n > 0 && h("p", {}, t("slide.done", { n })),
      h("p", { class: "muted small" }, t("slide.done.desc"))),
    dayDone ? afterToday() : h("button", { class: "btn primary wide", type: "button", onclick: () => {
      if (Review.getSettings().slide_sound) speech.unlock();
      go(mix ? "#/commute/mix" : "#/commute")();
    } }, ...withIcon("arrow", t(mix ? "mix.more" : "slide.more"))),
    mix || dayDone ? "" : mixButton(),
    h("button", { class: "btn wide", type: "button", onclick: go("#/") }, t("back")));
  window.scrollTo(0, 0);
  if (firstGoal && !occ?.solemn) requestAnimationFrame(() => confetti(art, occ?.confetti));
}

// 홈 맨 위: 지난 묶음에서 누르지 않은 결과
function pendingSection() {
  if (!Slide.pending().some((p) => itemOf(p.id))) return null;
  return h("section", { class: "card" }, h("p", { class: "muted small" }, t("slide.result.left")), resultList());
}

/* ---------- 정보 화면의 설정 ---------- */
function slideSettings() {
  const size = h("select", { class: "rate-select", id: "slide-size",
    onchange: (ev) => Review.setSettings({ slide_size: Slide.clampSize(ev.currentTarget.value) }) });
  for (let n = Slide.MIN_SIZE; n <= Slide.MAX_SIZE; n++) {
    size.append(h("option", { value: n, selected: n === Slide.clampSize(Review.getSettings().slide_size) && "selected" }, t("slide.size.n", { n })));
  }
  const fresh = h("select", { class: "rate-select", id: "new-per-day",
    onchange: (ev) => Review.setSettings({ new_per_day: Number(ev.currentTarget.value) }) });
  for (let n = Review.NEW_MIN; n <= Review.NEW_MAX; n++) {
    fresh.append(h("option", { value: n, selected: n === Review.newPerDay() && "selected" }, t("slide.size.n", { n })));
  }
  return h("section", { class: "card" },
    h("h3", {}, t("slide.title")),
    h("p", { class: "rate-row" }, h("label", { for: "new-per-day" }, t("day.new")), fresh),
    h("p", { class: "muted small" }, t("day.new.desc", { max: Review.DAY_REVIEWS })),
    h("p", { class: "rate-row" }, h("label", { for: "slide-size" }, t("slide.size")), size),
    h("p", { class: "muted small" }, t("slide.size.desc")),
    h("label", { class: "check-line" },
      h("input", { type: "checkbox", checked: Review.getSettings().mine_only && "checked",
        onchange: (ev) => {
          Review.setSettings({ mine_only: ev.currentTarget.checked });
          // 멈춰 둔 묶음에 아직 안 외운 기본 표현이 있으면 그 묶음은 버린다
          if (ev.currentTarget.checked && Slide.session()?.ids.some((id) => !Review.hasCard(id))) Slide.abandon();
        } }),
      h("span", {}, h("b", {}, t("slide.mine")), h("br"), h("span", { class: "muted small" }, t("slide.mine.desc")))));
}
