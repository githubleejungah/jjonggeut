// 이동 중 슬라이드 규칙 시험. 이름 앞의 AC 번호는 docs/requirements.md의 수용 기준이다.
// 실행: node --test tests/slide.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const Review = require("../site/js/review.js");
const Slide = require("../site/js/slide.js");

function setDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  Review.useClock(() => new Date(y, m - 1, d, 9, 0));
}
function fresh(date = "2026-12-20") {
  const mem = new Map();
  Review.useStore({ get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), keys: () => [...mem.keys()] });
  setDate(date);
  return mem;
}
const ids = (n) => Array.from({ length: n }, (_, i) => `c:${i}`);
const card = (id) => ({ id, content_id: "c", expr: Number(id.split(":")[1]), text: id });
function runAll() { const seen = []; while (Slide.session()) { seen.push(Slide.step()); Slide.advance(); } return seen; }

test("AC-01·02: 묶음은 5~10개, 고르지 않으면 8개", () => {
  fresh();
  assert.equal(Slide.choose([], ids(20)).ids.length, 8);
  assert.equal(Slide.choose([], ids(20), 3).ids.length, 5);
  assert.equal(Slide.choose([], ids(20), 99).ids.length, 10);
  Review.setSettings({ slide_size: 6 });
  assert.equal(Slide.choose([], ids(20)).ids.length, 6);
});

test("AC-28: 남은 단어가 5개보다 적으면 남은 만큼만, 없으면 묶음이 없다", () => {
  fresh();
  assert.deepEqual(Slide.choose(ids(3), ids(20)), { kind: "review", ids: ids(3) });
  assert.equal(Slide.choose([], []), null);
});

test("AC-04~06: 새 단어는 함께 2번, 단어→뜻 2번(3초), 뜻→단어 3번(4초)", () => {
  fresh();
  Slide.start({ kind: "new", ids: ids(5) });
  const laps = runAll().filter((s) => s.n === 1);
  assert.deepEqual(laps.map((s) => s.front), ["both", "both", "word", "word", "meaning", "meaning", "meaning"]);
  assert.deepEqual(laps.map((s) => s.frontMs), [5000, 5000, 3000, 3000, 4000, 4000, 4000]);
  assert.equal(laps.some((s) => s.readExample), false);
});

test("AC-08: 복습 묶음은 함께 보여 주는 바퀴가 0번", () => {
  fresh();
  Slide.start({ kind: "review", ids: ids(5) });
  const steps = runAll();
  assert.equal(steps.filter((s) => s.front === "both").length, 0);
  assert.equal(steps.length, 15);              // 5개 × 3바퀴 (AC-114)
});

test("AC-07: 한 바퀴에 한 번씩, 바퀴가 바뀔 때도 같은 단어가 이어지지 않는다", () => {
  for (let n = 2; n <= 10; n++) for (let t = 0; t < 200; t++) {
    const orders = Slide.makeOrders(n, 7);
    for (const o of orders) assert.equal(new Set(o).size, n);
    const flat = orders.flat();
    assert.ok(flat.every((x, i) => i === 0 || x !== flat[i - 1]));
  }
  assert.deepEqual(Slide.makeOrders(1, 2), [[0], [0]]);
});

test("AC-12: 멈춘 자리가 저장되어 다시 열어도 그 단어부터", () => {
  const mem = fresh();
  Slide.start({ kind: "new", ids: ids(5) });
  for (let i = 0; i < 7; i++) Slide.advance();
  const before = Slide.step();
  const saved = new Map(mem);
  Review.useStore({ get: (k) => saved.get(k) ?? null, set: (k, v) => saved.set(k, v) });   // 앱을 새로 연 것처럼
  assert.deepEqual(Slide.step(), before);
  assert.equal(before.lap, 2);
  assert.equal(before.n, 3);
});

test("AC-14: 다 돌아도 누르기 전에는 복습 기록·카드·오늘 기록이 그대로", () => {
  const mem = fresh();
  Review.addCard(card("c:0"), "knew");
  setDate("2026-12-21");
  const others = () => JSON.stringify([...mem].filter(([k]) => k !== "jg:v1:slide"));
  const before = others();
  Slide.start({ kind: "review", ids: ["c:0"] }); runAll();
  Slide.start({ kind: "new", ids: ids(6).slice(1) }); runAll();
  assert.equal(others(), before);
});

test("AC-15: 누르지 않은 단어는 모두 남고, 누른 것만 빠진다. 다시 묶음에 넣지 않는다", () => {
  fresh();
  Slide.start({ kind: "new", ids: ids(5) }); runAll();
  Slide.answer("c:1", true, card("c:1"));
  setDate("2026-12-23");
  assert.deepEqual(Slide.pending().map((p) => p.id), ["c:0", "c:2", "c:3", "c:4"]);
  assert.deepEqual(Slide.choose([], ids(7)).ids, ["c:1", "c:5", "c:6"]);
});

test("새 단어는 나왔든 안 나왔든 1일 뒤", () => {
  fresh();
  Slide.start({ kind: "new", ids: ids(2) }); runAll();
  assert.equal(Slide.answer("c:0", true, card("c:0")).next_review_at, "2026-12-21");
  assert.equal(Slide.answer("c:1", false, card("c:1")).next_review_at, "2026-12-21");
  assert.equal(Review.get("c:1").status, "confused");
  assert.equal(Review.getCards().length, 2);
});

test("복습은 나왔으면 다음 간격, 안 나왔으면 1일 뒤. 두 번 눌러도 한 번만 기록", () => {
  fresh();
  Review.addCard(card("c:0"), "close"); Review.addCard(card("c:1"), "close");
  setDate("2026-12-21");
  Slide.start({ kind: "review", ids: ids(2) }); runAll();
  assert.equal(Slide.answer("c:0", true).next_review_at, "2026-12-24");
  assert.equal(Slide.answer("c:1", false).next_review_at, "2026-12-22");
  assert.equal(Slide.answer("c:0", true), null);
  assert.equal(Review.get("c:0").history.length, 2);
});

test("그사이 다른 화면에서 기록한 단어는 남은 결과에서 빠진다", () => {
  fresh();
  Review.addCard(card("c:0"), "close");
  setDate("2026-12-21");
  Slide.start({ kind: "review", ids: ["c:0"] }); runAll();
  Slide.start({ kind: "new", ids: ["c:1"] }); runAll();
  assert.equal(Slide.pending().length, 2);
  Review.record("c:0", { confidence: "sure", correct: true });
  Review.addCard(card("c:1"), "knew");
  assert.deepEqual(Slide.pending(), []);
});

test("복습 차례: 차례가 된 것을 모두 주고, 급한 것부터", () => {
  fresh();
  for (const id of ids(12)) Review.addCard(card(id), id === "c:7" ? "no" : "knew");
  setDate("2026-12-21");
  const due = Review.due(Review.getCards());
  assert.equal(due.length, 12);
  assert.equal(due[0].id, "c:7");
});

test("백업에 멈춘 묶음과 남은 결과가 들어간다", () => {
  fresh();
  Slide.start({ kind: "new", ids: ids(5) });
  assert.ok("jg:v1:slide" in Review.exportAll().data);
});

test("읽을 글자: 자리 표시와 괄호 풀이는 읽지 않는다", () => {
  assert.equal(Slide.sayEn("be good at + ~ing"), "be good at doing");
  assert.equal(Slide.sayEn("What do you mean (by) ~?"), "What do you mean (by)?");
  assert.equal(Slide.sayEn("형용사 + enough to ~"), "enough to");
  assert.equal(Slide.sayEn("stay with (사람) / stay at (장소)"), "stay with / stay at");
  assert.equal(Slide.sayEn("Here's ~."), "Here's.");
  assert.equal(Slide.sayKo("(여러 사람에게) 나눠 주다"), "나눠 주다");
  assert.equal(Slide.sayKo("~을 잘하다"), "을 잘하다");
});

test("AC-31: 단어 결과를 하나라도 누른 날은 공부한 날, 틀어 놓기만 한 날은 아니다", () => {
  fresh();
  Slide.start({ kind: "new", ids: ids(3) }); runAll();
  assert.deepEqual(Review.studyDays(), []);
  Slide.answer("c:0", true, card("c:0"));
  assert.deepEqual(Review.studyDays(), ["2026-12-20"]);
  setDate("2026-12-21");
  Review.markLoopStep("a/0", "listen");          // 대화만 한 날도 이어진다
  assert.equal(Review.studyStreak(), 2);
});

test("AC-32: 한 묶음의 결과를 모두 눌러야 하루 목표. 묶음이 둘 남아 있어도 묶음마다 센다", () => {
  fresh();
  const met = () => Review.goalMet(Review.getCards());
  Slide.start({ kind: "new", ids: ["c:0", "c:1"] }); runAll();
  Slide.start({ kind: "new", ids: ["c:2", "c:3"] }); runAll();
  Slide.answer("c:0", true, card("c:0")); Slide.answer("c:2", true, card("c:2"));
  assert.equal(met(), false);
  Slide.answer("c:1", false, card("c:1"));
  assert.equal(Review.bundlesToday(), 1);
  assert.equal(met(), true);
  Slide.answer("c:3", true, card("c:3"));
  assert.equal(Review.bundlesToday(), 2);
  setDate("2026-12-21");
  assert.equal(met(), false);                    // 다음 날은 복습 4개가 남았다
  Slide.start({ kind: "review", ids: ids(4) }); runAll();
  ids(4).slice(0, 3).forEach((id) => Slide.answer(id, true));
  assert.equal(met(), false);
  Slide.answer("c:3", true);
  assert.equal(met(), true);
});

/* ---------- 문장으로 복습하기 (AC-54~58) ---------- */
// 상자를 정해 복습 차례로 만든다: 1=1일, 2=3일, 3=7일, 4=14일
const at = (id, box) => { if (!Review.hasCard(id)) Review.addCard(card(id), "close"); Review.save(`review:${id}`, { ...Review.get(id), box, last_at: "2026-12-01", next_review_at: "2026-12-20" }); };
const yes = () => true;

test("AC-54·58: 7일 간격부터 문장으로. 한 묶음에는 한 방식만, 가장 급한 단어의 방식부터", () => {
  fresh();
  at("c:0", 1); at("c:1", 2); at("c:2", 3); at("c:3", 7); at("c:4", 4);
  assert.deepEqual(Slide.choose(ids(5), [], 8, yes), { kind: "review", ids: ["c:0", "c:1"] });
  assert.deepEqual(Slide.choose(["c:4", ...ids(4)], [], 8, yes), { kind: "sentence", ids: ["c:4", "c:2", "c:3"] });
});

test("예문이 없는 단어는 간격이 길어도 단어로 묻는다", () => {
  fresh();
  at("c:0", 5); at("c:1", 5);
  assert.deepEqual(Slide.choose(ids(2), [], 8, (id) => id === "c:1"), { kind: "review", ids: ["c:0"] });
});

test("AC-56: 문장 묶음은 3바퀴 모두 빈칸 문장 → 문장 전체, 8개에 4분", () => {
  fresh();
  ids(8).forEach((id) => at(id, 3));
  Slide.start(Slide.choose(ids(8), [], 8, yes));
  const steps = runAll();
  assert.equal(steps.length, 24);
  assert.ok(steps.every((s) => s.front === "cloze" && s.back === "sentence" && s.laps === 3));
  assert.equal(steps.reduce((n, s) => n + s.frontMs + s.backMs, 0), 240_000);
});

test("AC-55: 단어로 묻는 복습은 마지막 바퀴에서만 예문을 읽는다", () => {
  fresh();
  Slide.start({ kind: "review", ids: ids(5) });
  const read = runAll().filter((s) => s.readExample);
  assert.equal(read.length, 5);
  assert.ok(read.every((s) => s.lap === 3));
});

test("문장 묶음의 결과: 나왔으면 다음 간격, 안 나왔으면 1일 뒤. 누르기 전에는 그대로", () => {
  fresh();
  at("c:0", 3); at("c:1", 3);
  const before = Review.get("c:0");
  Slide.start({ kind: "sentence", ids: ids(2) }); runAll();
  assert.deepEqual(Review.get("c:0"), before);
  assert.deepEqual(Slide.pending().map((p) => p.kind), ["sentence", "sentence"]);
  assert.equal(Slide.answer("c:0", true).next_review_at, "2027-01-03");
  assert.equal(Slide.answer("c:1", false).next_review_at, "2026-12-21");
  assert.equal(Review.get("c:0").history.at(-1).quiz, "sentence");
  assert.equal(Review.bundlesToday(), 1);
});

// 단어를 고르는 함수는 화면 파일에 있어, 그 함수만 꺼내 가짜 콘텐츠로 돌린다
const fromScreen = (...names) => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../site/js/commute.js"), "utf8");
  const body = names.map((n) => src.match(new RegExp(`^function ${n}\\(\\) \\{[\\s\\S]*?^\\}`, "m"))[0]).join("\n");
  return new Function("Review", "Slide", "itemOf", "sortedContents", `${body}; return ${names[0]}();`)(Review, Slide,
    (id) => (id === "w:" ? null : { text: `글자 ${id}` }), () => [{ id: "c", expressions: Array(6).fill({}) }]);
};
const wordPool = () => fromScreen("wordPool");
const todayWords = () => fromScreen("todayWords", "wordPool").map((s) => s.replace("글자 ", ""));

test("AC-43: 클로드에 알릴 오늘 단어는 오늘 떠올린 것과 남은 복습. 둘 다 없으면 새 단어 한 묶음", () => {
  fresh();
  Review.setSettings({ slide_size: 5 });
  assert.deepEqual(todayWords(), ["c:0", "c:1", "c:2", "c:3", "c:4"]);
  at("c:0", 1); at("c:1", 1);
  Review.save("today", { ...Review.getToday(), seen: [] });
  assert.deepEqual(todayWords().sort(), ["c:0", "c:1"]);
  Review.record("c:1", { confidence: "sure", correct: true });
  assert.deepEqual(todayWords(), ["c:1", "c:0"]);
  Review.save("today", { ...Review.getToday(), seen: ["w:", "c:1"] });       // 지운 단어의 자리 표시는 뺀다
  assert.deepEqual(todayWords(), ["c:1", "c:0"]);
});

test("AC-59: 내 단어만 외우기를 켜면 안 외운 기본 표현만 빠지고, 외운 것은 복습과 하루 목표에 남는다", () => {
  fresh();
  Review.addCard(card("c:0"), "close"); Review.addCard(card("c:1"), "missed");      // 외운 기본 표현 (안 나왔다 포함)
  Review.addWords([{ id: "w:late", text: "late", ko: "늦은" }, card("c:2")]);         // 내 단어
  setDate("2026-12-21");
  assert.deepEqual(wordPool().fresh, ["w:late", "c:2", "c:3", "c:4", "c:5"]);
  const due = wordPool().due;
  assert.deepEqual([...due].sort(), ["c:0", "c:1"]);
  Review.setSettings({ mine_only: true });
  assert.deepEqual([wordPool().due, wordPool().fresh], [due, ["w:late", "c:2"]]);
  ["w:late", "c:2"].forEach((id) => Review.record(id, { confidence: "sure", correct: true }));
  Review.markBundle();
  assert.equal(Review.goalMet(Review.getCards()), false);      // 외운 기본 표현의 복습이 남았다
  ["c:0", "c:1"].forEach((id) => Review.record(id, { confidence: "sure", correct: true }));
  assert.equal(Review.goalMet(Review.getCards()), true);
  Review.setSettings({ mine_only: false });
  assert.deepEqual(wordPool().fresh, ["c:3", "c:4", "c:5"]);
});

test("묶음 종류마다 화면에 쓸 이름이 있다", () => {
  const text = require("../site/i18n/ko.json");
  for (const kind of Object.keys(Slide.LAPS)) assert.ok(text[`slide.kind.${kind}`], kind);
});

/* ---------- 섞어서 더 하기 (AC-65~71) ---------- */
const w = (id, day, n = 1) => ({ id, day, n });

test("AC-65: 배운 날마다 차례로 1개씩 뽑고, 날이 모자라면 한 바퀴 더 돈다", () => {
  fresh();
  const learned = [w("a1", "12-19"), w("a2", "12-19"), w("b1", "12-20"), w("c1", "12-21"), w("d1", "12-22"), w("e1", "12-23"), w("b2", "12-20")];
  assert.deepEqual(Slide.chooseMix(learned, 5).ids, ["a1", "b1", "c1", "d1", "e1"]);
  assert.deepEqual(Slide.chooseMix(learned.slice(0, 3), 5).ids, ["a1", "b1", "a2"]);
  assert.equal(Slide.chooseMix([], 5), null);
});

test("AC-70: 예문이 없는 단어는 넣지 않는다. AC-66은 부르는 쪽이 오늘 차례를 빼고 넘긴다", () => {
  fresh();
  assert.deepEqual(Slide.chooseMix([w("a", "12-19", 0), w("b", "12-20")], 5).ids, ["b"]);
  assert.equal(Slide.chooseMix([w("a", "12-19", 0)], 5), null);
});

test("AS-31, AC-71: 다음 섞어 복습은 안 나온 단어부터, 예문은 지난번과 다른 것", () => {
  fresh();
  const learned = [w("a1", "12-19", 3), w("a2", "12-19", 2), w("b1", "12-20", 1), w("b2", "12-20")];
  const first = Slide.chooseMix(learned, 5);
  assert.deepEqual(first.ex, { a1: 0, b1: 0, a2: 0, b2: 0 });
  Slide.start({ kind: "mix", ids: ["a1", "b1"], ex: { a1: 0, b1: 0 } });
  Slide.abandon();
  setDate("2026-12-21");
  const next = Slide.chooseMix(learned, 5);
  assert.deepEqual(next.ids.slice(0, 2), ["a2", "b2"]);           // 섞어 복습에 아직 안 나온 것이 먼저
  assert.equal(next.ex.a1, 1);                                     // 예문이 3개면 다음 것
  assert.equal(next.ex.b1, 0);                                     // 예문이 1개면 그대로
});

test("AC-69: 섞어 복습은 문장으로 3바퀴, 단계마다 고른 예문 번호를 준다", () => {
  fresh();
  Slide.start({ kind: "mix", ids: ["a", "b"], ex: { a: 1, b: 0 } });
  const seen = runAll();
  assert.equal(seen.length, 6);
  assert.ok(seen.every((s) => s.front === "cloze" && s.back === "sentence"));
  assert.ok(seen.filter((s) => s.id === "a").every((s) => s.ex === 1));
});

test("AC-67, AC-68: 나왔다는 날짜 그대로, 안 나왔다는 내일로 당긴다. 하루 목표의 한 묶음으로는 세지 않는다", () => {
  fresh();
  ["c:0", "c:1"].forEach((id) => Review.addCard(card(id), "close"));
  ["c:0", "c:1"].forEach((id) => Review.record(id, { confidence: "sure", correct: true }));
  const before = Review.get("c:0").next_review_at;
  assert.ok(before > Review.addDays(Review.today(), 1));
  Slide.start({ kind: "mix", ids: ["c:0", "c:1"], ex: {} });
  runAll();
  assert.equal(Slide.pending().length, 2);                          // 누르기 전에는 그대로 남는다
  const bundles = Review.bundlesToday();
  assert.equal(Slide.answer("c:0", true).next_review_at, before);
  assert.equal(Slide.answer("c:1", false).next_review_at, Review.addDays(Review.today(), 1));
  assert.equal(Review.get("c:1").box, Review.get("c:0").box);       // 상자는 그대로
  assert.equal(Review.bundlesToday(), bundles);
  assert.equal(Slide.pending().length, 0);
});

test("AC-73, AC-74: 문장 시간은 길이에 맞춘다. 문제 7~11초, 답 5~7초", () => {
  assert.deepEqual(Slide.sentenceMs("Hi."), { frontMs: 7000, backMs: 5000 });
  assert.deepEqual(Slide.sentenceMs("I am ready to take on anything she gives me."), { frontMs: 9000, backMs: 5000 });
  assert.deepEqual(Slide.sentenceMs("one two three four five six seven eight nine ten eleven twelve"), { frontMs: 9800, backMs: 5400 });
  assert.deepEqual(Slide.sentenceMs("a ".repeat(30)), { frontMs: 11000, backMs: 7000 });
});

test("AC-75·76: 맞춰 본 결과를 기록에 남기고, 틀리면 '안 나왔다'와 같다", () => {
  fresh("2026-12-01");
  Slide.start({ kind: "new", ids: ids(3) });
  runAll();
  Slide.answer("c:0", true, card("c:0"), true);
  Slide.answer("c:1", false, card("c:1"), false);
  Slide.answer("c:2", false, card("c:2"));                                // '안 나왔다'는 맞춰 보지 않는다
  assert.deepEqual(ids(3).map((id) => Review.get(id).history.at(-1).pick), [true, false, undefined]);
  assert.ok(!("pick" in Review.get("c:2").history.at(-1)));

  setDate("2026-12-02");
  Slide.start({ kind: "review", ids: ids(3) });
  runAll();
  Slide.answer("c:0", true, card("c:0"), true);
  Slide.answer("c:1", false, card("c:1"), false);
  Slide.answer("c:2", false, card("c:2"));
  const [right, wrong, no] = ids(3).map((id) => Review.get(id));
  assert.equal(right.next_review_at, "2026-12-05");
  assert.deepEqual([wrong.box, wrong.status, wrong.next_review_at], [no.box, no.status, no.next_review_at]);
  assert.deepEqual([right, wrong].map((r) => r.history.at(-1).pick), [true, false]);
});

test("AC-32: 담기만 하고 아직 외우지 않은 단어는 남은 복습으로 세지 않는다", () => {
  fresh("2026-12-20");
  Review.addWords(ids(40).map((id) => ({ id: `w:${id}`, text: id, ko: "뜻" })));
  setDate("2026-12-21");
  const met = () => Review.goalMet(Review.getCards());
  assert.equal(met(), false);
  const learn = (kind, list) => { Slide.start({ kind, ids: list }); runAll(); list.forEach((id) => Slide.answer(id, true)); };
  const all = Review.getCards().map((c) => c.id);
  learn("new", all.slice(0, 8));
  assert.equal(met(), true);
  setDate("2026-12-22");
  learn("new", all.slice(8, 16));
  assert.equal(met(), false);                    // 어제 외운 8개의 복습은 남아 있다
  learn("review", all.slice(0, 8));
  assert.equal(met(), true);
});
