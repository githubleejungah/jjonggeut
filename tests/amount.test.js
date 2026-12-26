// 하루 분량 시험 (AC-110~AC-116). 실행: node --test tests/amount.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Review = require("../site/js/review.js");
const Slide = require("../site/js/slide.js");

let day;
function fresh() {
  const mem = new Map();
  day = 20;
  Review.useStore({ get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] });
  Review.useClock(() => new Date(2026, 11, day, 9, 0));
  return mem;
}
const cards = () => Review.getCards();
const plan = () => { const p = Review.dayPlan(cards()); return { ...p, due: p.due.map((c) => c.id) }; };
const add = (n, tag = "a") => { Review.addWords(Array.from({ length: n }, (_, i) => ({ id: `w:${tag}${i}`, text: `${tag}${i}`, ko: "뜻" }))); };
const learn = (n, tag = "a") => { for (let i = 0; i < n; i++) Review.record(`w:${tag}${i}`, { confidence: "unsure", correct: true }); };
const review = (ids, ok = true) => ids.forEach((id) => Review.record(id, { confidence: ok ? "sure" : "unsure", correct: ok }));

test("AC-110: 복습이 75개여도 오늘은 40개. 35개는 다음 날로 넘어가고 사라지지 않는다", () => {
  fresh(); add(75); learn(75);
  day = 21;
  assert.equal(plan().due.length, 40);
  assert.equal(plan().later, 35);
  const first = plan().due;
  review(first.slice(0, 12));
  assert.deepEqual([plan().due.length, plan().later], [28, 35]);      // 마친 만큼만 준다
  review(plan().due);
  assert.deepEqual([plan().due.length, plan().later], [0, 35]);
  day = 22;
  assert.equal(plan().due.length, 35);
  assert.ok(plan().due.every((id) => !first.includes(id)));
});

test("AC-110: 틀렸던 단어가 먼저 나온다", () => {
  fresh(); add(50); learn(50);
  day = 21; review(["w:a48", "w:a49"], false);
  day = 22;
  assert.deepEqual(plan().due.slice(0, 2).sort(), ["w:a48", "w:a49"]);
});

test("AC-111: 새 단어는 하루 5개. 3~10개로 바꿀 수 있고 다음 날 다시 5개", () => {
  fresh(); add(30);
  assert.equal(plan().newLeft, 5);
  learn(2);
  assert.equal(plan().newLeft, 3);
  learn(5);
  assert.equal(plan().newLeft, 0);
  day = 21;
  assert.equal(plan().newLeft, 5);
  for (const [v, want] of [[8, 8], [1, 3], [99, 10], ["x", 5]]) { Review.setSettings({ new_per_day: v }); assert.equal(Review.newPerDay(), want); }
});

test("담기만 한 단어는 복습 수에 들지 않는다", () => {
  fresh(); add(60);
  day = 21;
  assert.deepEqual(plan(), { due: [], later: 0, rest: false, newLeft: 5 });
});

test("AC-112: 41개면 새 단어를 쉰다. 도중에 줄어도 그날은 다시 나오지 않는다. 40개면 쉬지 않는다", () => {
  fresh(); add(41); learn(41);
  day = 21;
  assert.deepEqual([plan().rest, plan().newLeft], [true, 0]);
  review(plan().due);
  assert.deepEqual([plan().rest, plan().newLeft], [true, 0]);
  fresh(); add(40); learn(40);
  day = 21;
  assert.deepEqual([plan().rest, plan().newLeft, plan().due.length], [false, 5, 40]);
});

test("AC-116, AC-32: 쉬는 날은 40개만 마쳐도 하루 목표. 쉬지 않는 날은 한 묶음이 더 있어야 한다", () => {
  fresh(); add(75); learn(75);
  day = 21;
  review(plan().due.slice(0, 39));
  assert.equal(Review.goalMet(cards()), false);
  review(plan().due);
  assert.equal(Review.goalMet(cards()), true);
  fresh(); add(10); learn(10);
  day = 21;
  review(plan().due);
  assert.equal(Review.goalMet(cards()), false);
  Review.markBundle();
  assert.equal(Review.goalMet(cards()), true);
});

test("섞어 복습과 새 단어는 40개에 세지 않는다", () => {
  fresh(); add(60); learn(50);
  day = 21;
  Review.practice("w:a59", true);
  learn(0); Review.record("w:a55", { confidence: "unsure", correct: true });
  assert.equal(plan().due.length, 40);
});

test("고치기 전에 쓰던 오늘 기록도 이미 한 복습을 센다", () => {
  fresh(); add(60); learn(50);
  day = 21;
  review(plan().due.slice(0, 10));
  const { reviewed, ...old } = Review.getToday();
  Review.save("today", old);
  assert.equal(plan().due.length, 30);
  review(plan().due.slice(0, 1));
  assert.equal(plan().due.length, 29);
});

test("AC-114: 단어 복습은 3바퀴이고 마지막에 예문을 읽는다. 새 단어는 7바퀴 그대로", () => {
  assert.deepEqual(Slide.LAPS.review.map((l) => l.front), ["word", "meaning", "meaning"]);
  assert.equal(Slide.LAPS.review.at(-1).readExample, true);
  assert.equal(Slide.LAPS.new.length, 7);
});

test("5바퀴일 때 멈춰 둔 묶음도 이어서 끝까지 돈다", () => {
  for (const lap of [0, 2, 4]) {
    fresh(); add(5); learn(5);
    day = 21;
    const ids = plan().due;
    Slide.start({ kind: "review", ids });
    const s = Slide.session();
    Review.save("slide", { session: { ...s, orders: [...s.orders, [0, 1, 2, 3, 4], [4, 3, 2, 1, 0]], lap, pos: 3 }, pending: [] });
    let n = 0;
    for (; Slide.session() && n < 50; n++) { const st = Slide.step(); assert.ok(st.front && st.id && st.lap <= st.laps); Slide.advance(); }
    assert.ok(n > 0 && n < 50);
    assert.equal(Slide.pending().length, 5);
  }
});

// 화면 파일의 함수만 꺼내 가짜 콘텐츠로 돌린다
const src = fs.readFileSync(path.join(__dirname, "../site/js/commute.js"), "utf8");
const screen = (call, ...names) => new Function("Review", "Slide", "itemOf", "sortedContents", "hasSentence",
  `${names.map((n) => src.match(new RegExp(`^function ${n}\\([^)]*\\) \\{[\\s\\S]*?^\\}`, "m"))[0]).join("\n")}; return ${call};`)(
  Review, Slide, (id) => ({ text: id }), () => [], () => false);
const pick = (more = false) => screen(`pickBundle(${more})`, "pickBundle", "wordPool");
const ring = () => screen("wordsToday()", "wordsToday", "wordPool");

test("AC-111, AC-113: 새 단어 5개를 마치면 더 권하지 않고, 버튼을 누르면 5개 더", () => {
  fresh(); add(30);
  assert.deepEqual([pick().kind, pick().ids.length], ["new", 5]);
  assert.equal(ring().total, 5);
  Slide.start(pick()); while (Slide.session()) Slide.advance();
  assert.equal(pick(), null);                                         // 결과를 안 눌렀어도 또 내지 않는다
  assert.deepEqual([ring().done, ring().total, ring().waiting], [0, 5, 5]);
  Slide.pending().forEach((p) => Slide.answer(p.id, true));
  assert.equal(pick(), null);
  assert.deepEqual([ring().done, ring().total], [5, 5]);
  assert.deepEqual([pick(true).kind, pick(true).ids.length], ["new", 5]);
});

test("AC-110, AC-112: 이동 중 묶음도 40개까지만 돌고, 쉬는 날에는 새 단어를 권하지 않는다", () => {
  fresh(); add(75); learn(75); add(20, "b");
  day = 21;
  let done = 0;
  for (let b; (b = pick()) && done < 200;) { assert.equal(b.kind, "review"); Slide.start(b); while (Slide.session()) Slide.advance(); Slide.pending().forEach((p) => Slide.answer(p.id, true)); done += b.ids.length; }
  assert.equal(done, 40);
  assert.deepEqual([ring().done, ring().total, ring().later], [40, 40, 35]);
  assert.equal(pick(true).kind, "new");
});

test("AC-115: 홈과 복습 화면이 같은 몫을 쓴다", () => {
  const app = fs.readFileSync(path.join(__dirname, "../site/js/app.js"), "utf8");
  const home = app.slice(app.indexOf("function renderHome()"), app.indexOf("function renderHome()") + 3000);
  assert.ok(home.includes('t("home.words.due", { n: words.due })') && home.includes('t("home.review.desc", { n: words.due })'));
  assert.ok(fs.readFileSync(path.join(__dirname, "../site/js/cards.js"), "utf8").includes("Review.dayPlan("));
});
