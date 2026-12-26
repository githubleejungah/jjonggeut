// 내 단어 넣기 시험. 이름 앞의 AC 번호는 docs/requirements.md의 수용 기준이다.
// 실행: node --test tests/words.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const Review = require("../site/js/review.js");
const Slide = require("../site/js/slide.js");
const Words = require("../site/js/words.js");

function setDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  Review.useClock(() => new Date(y, m - 1, d, 9, 0));
}
function fresh(date = "2026-12-20") {
  const mem = new Map();
  Review.useStore({ get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] });
  setDate(date);
  return mem;
}
const LINE = "delayed | /dɪˈleɪd/ | 늦어진 | My train was delayed this morning. | 오늘 아침 기차가 늦어졌어요.";
const EXPRS = [{ id: "c:0", content_id: "c", expr: 0, text: "give out" }];
const paste = (text) => Words.save(Words.sort(Words.parse(text), EXPRS));

test("AC-16: 한 줄을 다섯 칸으로 나눈다", () => {
  assert.deepEqual(Words.parse(LINE), [{ line: 1, word: "delayed", ipa: "/dɪˈleɪd/", ko: "늦어진",
    en: "My train was delayed this morning.", en_ko: "오늘 아침 기차가 늦어졌어요.", missing: [] }]);
});

test("클로드가 표, 번호, 굵은 글씨로 답해도 읽는다", () => {
  const rows = Words.parse(["```", "| 단어 | 발음 기호 | 뜻 | 예문 | 예문 뜻 |", "|---|:---:|---|---|---|",
    "| **commute** | /kəˈmjuːt/ | 통근하다 | I commute by subway. | 지하철로 통근해요. |", "```", "",
    "1. run late | | 늦다", "- pick up\t\t사 오다"].join("\r\n"));
  assert.deepEqual(rows.map((r) => [r.word, r.ko, r.en_ko]),
    [["commute", "통근하다", "지하철로 통근해요."], ["run late", "늦다", ""], ["pick up", "사 오다", ""]]);
});

test("AC-18: 단어나 뜻이 없는 줄은 담지 않고 빠진 칸을 알려 준다", () => {
  fresh();
  const rows = Words.sort(Words.parse("delayed | /x/ | | a | b\n123 | /x/ | 늦어진\n오늘의 단어장이에요"), EXPRS);
  assert.deepEqual(rows.map((r) => [r.state, r.missing]), [["bad", ["meaning"]], ["bad", ["word"]], ["bad", ["word", "meaning"]]]);
  assert.deepEqual(Words.save(rows), { added: 0, filled: 0 });
  assert.equal(Review.getCards().length, 0);
});

test("AC-17: 첫 복습은 1일 뒤. 담기만 해서는 오늘 공부한 것으로 세지 않는다", () => {
  const mem = fresh();
  assert.deepEqual(paste(LINE), { added: 1, filled: 0 });
  assert.equal(Review.get("w:delayed").next_review_at, "2026-12-21");
  assert.equal(Review.isUntried("w:delayed"), true);
  assert.equal(mem.has("jg:v1:today"), false);
  assert.equal(mem.has("jg:v1:log"), false);
});

test("12개를 담아도 그날 복습이 그대로 나온다", () => {
  fresh();
  Review.addCard({ ...EXPRS[0] }, "knew");
  setDate("2026-12-21");
  paste(Array.from({ length: 12 }, (_, i) => `word${String.fromCharCode(97 + i)} | | 뜻`).join("\n"));
  assert.deepEqual(Review.dayPlan(Review.getCards()).due.map((c) => c.id), ["c:0"]);
});

test("AC-19: 이미 담은 단어는 새 카드 0장 (대소문자·빈칸 차이, 같은 글 안에서도)", () => {
  fresh();
  paste(LINE);
  assert.deepEqual(paste(" Delayed  | | 늦은 | Other. | 다른 문장"), { added: 0, filled: 0 });
  assert.deepEqual(paste("on time | | 제시간에\nOn  Time | | 제시간에 맞춰"), { added: 1, filled: 0 });
  assert.equal(Review.getCards().length, 2);
  assert.equal(Review.getCards()[0].mine, "My train was delayed this morning.");
});

test("이미 모은 표현이면 빈 예문만 채우고, 복습 기록은 그대로", () => {
  fresh();
  Review.addCard({ ...EXPRS[0] }, "knew");
  const before = Review.get("c:0");
  assert.deepEqual(paste("give out | | 나눠 주다 | I gave out flyers. | 전단을 나눠 줬어요."), { added: 0, filled: 1 });
  assert.equal(Review.getCards()[0].mine_ko, "전단을 나눠 줬어요.");
  assert.deepEqual(Review.get("c:0"), before);
});

test("콘텐츠에 있는 표현과 같으면 그 표현으로 담는다", () => {
  fresh();
  paste("Give out | | 나눠 주다 | I gave out flyers. | 전단을 나눠 줬어요.");
  const [card] = Review.getCards();
  assert.equal(card.id, "c:0");
  assert.equal(card.mine, "I gave out flyers.");
});

test("붙여 넣은 단어도 결과를 누르기 전에는 그대로, 누르면 1일 뒤", () => {
  fresh();
  paste(`${LINE}\non time | | 제시간에`);
  setDate("2026-12-21");
  Slide.start({ kind: "new", ids: ["w:delayed", "w:on time"] });
  while (Slide.advance());
  assert.equal(Slide.pending().length, 2);
  assert.equal(Slide.answer("w:delayed", true).next_review_at, "2026-12-22");
  assert.equal(Slide.answer("w:on time", false).next_review_at, "2026-12-22");
  assert.equal(Slide.pending().length, 0);
  assert.equal(Review.isUntried("w:delayed"), false);
  assert.equal(Review.getCards().length, 2);
  assert.deepEqual(Review.getLog()["2026-12-21"].new, ["w:delayed", "w:on time"]);
});

test("AC-21: 백업에 단어와 예문이 모두 들어가고, 가져오면 돌아온다", () => {
  fresh();
  paste(LINE);
  const backup = JSON.parse(JSON.stringify(Review.exportAll()));
  const cards = Review.getCards();
  fresh();
  Review.importAll(backup);
  assert.deepEqual(Review.getCards(), cards);
  assert.equal(Review.isUntried("w:delayed"), true);
});

test("지우기: 카드, 복습 기록, 슬라이드, 일지 어디에도 남지 않는다", () => {
  const mem = fresh();
  paste(`${LINE}\non time | | 제시간에`);
  Slide.start({ kind: "new", ids: ["w:delayed"] }); while (Slide.advance());
  Slide.answer("w:delayed", true);
  Slide.start({ kind: "new", ids: ["w:delayed", "w:on time"] });
  Slide.forget("w:delayed"); Review.removeCard("w:delayed");
  assert.equal(JSON.stringify([...mem]).includes("delayed"), false);
  assert.deepEqual(Review.studyDays(), ["2026-12-20"]);    // 글자는 지워도 공부한 날은 남는다
  assert.equal(Slide.session(), null);
  assert.deepEqual(Review.getCards().map((c) => c.id), ["w:on time"]);
});

test("예문 속 단어 찾기: 끝이 바뀐 꼴까지, 못 찾으면 null", () => {
  assert.equal(Words.findIn("My train was delayed.", "delay"), "delayed");
  assert.equal(Words.findIn("I'm Running late again.", "run late"), "Running late");
  assert.equal(Words.findIn("She picks up lunch.", "pick up"), "picks up");
  assert.equal(Words.findIn("I gave out flyers.", "give out"), null);
  assert.equal(Words.findIn("Let's share (it).", "share (it)"), "share (it)");   // 괄호가 있어도 오류가 나지 않는다
});

test("똑같은 글자를 먼저 찾는다", () => {
  assert.equal(Words.findIn("The article is about art.", "art"), "art");
  assert.equal(Words.findIn("The later train is late.", "late"), "late");
  assert.equal(Words.findIn("Late again!", "late"), "Late");
});

test("AC-57: 빈칸 문장. 여러 번 나오면 모두 가리고, 못 찾으면 만들지 않는다", () => {
  assert.equal(Words.blank("My train was delayed.", "delayed"), "My train was ____.");
  assert.equal(Words.blank("So packed, too packed.", "packed"), "So ____, too ____.");
  assert.equal(Words.blank("I gave out flyers.", Words.findIn("I gave out flyers.", "give out")), null);
  assert.equal(Words.blank("Hello.", undefined), null);
  assert.equal(Words.blank("Packed again. It's packed!", "Packed"), "____ again. It's ____!");
  assert.equal(Words.blank("The article is about art.", "art"), "The article is about ____.");
});

/* ---------- 글자는 같고 뜻이 다른 단어 (AC-72) ---------- */
const TEAR = [{ id: "c:1", content_id: "c", expr: 1, text: "tear up", ko: "(종이를) 찢어 버리다" }];

test("AS-32: 괄호 풀이와 흔한 끝말을 빼고 한글 글자가 하나라도 같으면 같은 뜻", () => {
  assert.equal(Words.sameSense("찢다", "(종이를) 찢어 버리다"), true);
  assert.equal(Words.sameSense("눈물이 핑 돌다", "(종이를) 찢어 버리다"), false);
  assert.equal(Words.sameSense("나눠 주다", "(여러 사람에게) 나눠 주다"), true);
  assert.equal(Words.sameSense("(기계가) 고장 나다", "(여러 사람에게) 나눠 주다"), false);
  assert.equal(Words.sameSense("늦은", "늦어진"), true);
  assert.equal(Words.sameSense("", "찢다"), true);                    // 견줄 글자가 없으면 같은 뜻으로
});

test("AC-72: 뜻이 다르면 기존 카드에 예문을 붙이지 않고 새 카드를 만든다", () => {
  fresh();
  Review.addCard({ ...TEAR[0] }, "close");
  const cry = "tear up | | 눈물이 핑 돌다 | I might tear up at the photos. | 사진을 보면 눈물이 날지도 몰라요.";
  assert.deepEqual(Words.save(Words.sort(Words.parse(cry), TEAR)), { added: 1, filled: 0 });
  const cards = Review.getCards();
  assert.equal(cards.find((c) => c.id === "c:1").mine, undefined);       // 찢다 카드는 그대로
  const mine = cards.find((c) => c.id === "w:tear up");
  assert.equal(mine.ko, "눈물이 핑 돌다");
  assert.equal(mine.mine, "I might tear up at the photos.");
  // 같은 뜻이면 예전처럼 예문만 채운다
  assert.deepEqual(Words.save(Words.sort(Words.parse("tear up | | 찢다 | He tore up the note."), TEAR)), { added: 0, filled: 1 });
  assert.equal(Review.getCards().find((c) => c.id === "c:1").mine, "He tore up the note.");
  // 다시 와도 두 번 담지 않는다
  assert.deepEqual(Words.save(Words.sort(Words.parse(cry), TEAR)), { added: 0, filled: 0 });
});

test("AC-72: 아직 카드가 아닌 기본 표현과 뜻이 다르면 내 단어로, 같은 글에 두 뜻이 있으면 둘 다 담는다", () => {
  fresh();
  const rows = Words.sort(Words.parse("tear up | | 눈물이 핑 돌다\ntear up | | 찢다\ntear up | | 울컥하다"), TEAR);
  assert.deepEqual(rows.map((r) => [r.state, r.card?.id]), [["new", "w:tear up"], ["new", "c:1"], ["new", "w:tear up|울컥하다"]]);
  assert.equal(rows[1].card.ko, undefined);                           // 기본 표현의 뜻은 콘텐츠가 정본
});

const POOL = [
  { text: "take on", ko: "(일·책임을) 맡다" }, { text: "throw away", ko: "버리다" }, { text: "find out", ko: "알아내다, 확인하다" },
  { text: "check in", ko: "투숙 절차를 밟다" }, { text: "boarding pass", ko: "탑승권" }, { text: "I knew it!", ko: "그럴 줄 알았어!" },
  { text: "Here you go.", ko: "여기 있어요." }, { text: "That sounds great.", ko: "좋네요." }, { text: "What should I do?", ko: "어떻게 해야 하죠?" },
];
const many = (word, pool) => Array.from({ length: 200 }, () => Words.choices(word, pool));

test("AC-75: 보기는 4개, 맞는 뜻은 그 가운데 1개, 겹치는 보기는 없다", () => {
  const word = { text: "give out", ko: "(여러 사람에게) 나눠 주다" };
  const places = new Set();
  for (const list of many(word, POOL)) {
    assert.equal(list.length, 4);
    assert.deepEqual(list.filter((o) => o.correct).map((o) => o.ko), [word.ko]);
    assert.equal(new Set(list.map((o) => o.ko)).size, 4);
    places.add(list.findIndex((o) => o.correct));
  }
  assert.equal(places.size, 4);                       // 맞는 뜻의 자리가 고정되지 않는다
});

test("AC-77: 글자가 같은 다른 뜻과, 뜻이 겹치는 단어는 오답 보기에 없다", () => {
  const word = { text: "tear up", ko: "(종이를) 찢어 버리다" };
  const pool = [...POOL, { text: "Tear  up", ko: "눈물이 핑 돌다" }, { text: "rip", ko: "찢다" }];
  for (const list of many(word, pool)) {
    const wrong = list.filter((o) => !o.correct).map((o) => o.ko);
    assert.equal(wrong.length, 3);
    for (const ko of ["눈물이 핑 돌다", "찢다", "버리다"]) assert.ok(!wrong.includes(ko), ko);
  }
});

test("AS-33: 오답은 같은 종류에서 먼저 뽑고, 모자라면 나머지에서 채운다", () => {
  const sentences = ["그럴 줄 알았어!", "여기 있어요.", "좋네요.", "어떻게 해야 하죠?"];
  for (const list of many({ text: "Wish me luck.", ko: "행운을 빌어 줘요." }, POOL)) {
    assert.ok(list.every((o) => o.correct || sentences.includes(o.ko)));
  }
  assert.equal(Words.choices({ text: "reservation number", ko: "예약 번호" }, POOL).length, 4);   // 같은 종류는 탑승권 하나뿐
});

test("AC-79: 오답으로 쓸 뜻이 모자라면 있는 만큼만, 없으면 묻지 않는다", () => {
  const word = { text: "give out", ko: "나눠 주다" };
  assert.equal(Words.choices(word, POOL.slice(0, 2)).length, 3);
  assert.equal(Words.choices(word, [word]), null);
  assert.equal(Words.choices(word, []), null);
});

test("AC-85: 자동으로 온 표현은 뜻을 다르게 적었어도 글자가 같으면 담지 않는다", () => {
  fresh();
  const exprs = [{ ...EXPRS[0], ko: "나눠 주다" }];
  const row = (word, ko, auto = true) => ({ word, ko, ipa: "", en: `I ${word}.`, en_ko: "", missing: [], auto });
  const put = (...rows) => { const s = Words.sort(rows, exprs); Words.save(s); return s.map((r) => r.state); };
  assert.deepEqual(put(row("deal with", "처리하다"), row("figure out", "알아내다")), ["new", "new"]);
  assert.deepEqual(put(row("Deal  with", "다루다"), row("figure out", "파악하다")), ["have", "have"]);
  assert.deepEqual(put(row("give out", "고장 나다")), ["have"]);               // 아직 안 담은 기본 표현과 글자가 같다
  assert.equal(Review.getCards().length, 2);
  assert.deepEqual(put(row("deal with", "거래하다", false)), ["new"]);         // 직접 저장하면 뜻이 다를 때 따로 담는다 (AC-72)
});
