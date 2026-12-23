// 문장으로 말하기 시험. 이름 앞의 AC 번호는 docs/requirements.md의 수용 기준이다.
// 실행: node --test tests/speak.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Review = require("../site/js/review.js");
const Speak = require("../site/js/speak.js");

function fresh(date = "2026-12-23") {
  const mem = new Map();
  Review.useStore({ get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] });
  setDate(date);
}
function setDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  Review.useClock(() => new Date(y, m - 1, d, 9, 0));
}
const w = (id, n = 1, due = false) => ({ id, n, due });
const ids = (list) => list.map((x) => x.id);
const read = (f) => fs.readFileSync(path.join(__dirname, "../site", f), "utf8");

test("AC-90: 최대 5문장. 예문이 없는 단어는 넣지 않고, 같은 단어를 두 번 뽑지 않는다", () => {
  fresh();
  const got = Speak.choose([..."abcdefgh"].map((id) => w(id)).concat(w("none", 0)));
  assert.equal(got.length, 5);
  assert.equal(new Set(ids(got)).size, 5);
  assert.deepEqual(ids(Speak.choose([w("a"), w("none", 0)])), ["a"]);
  assert.deepEqual(Speak.choose([w("none", 0)]), []);                 // AC-95
});

test("AS-36: 오늘 차례인 복습 단어는 뒤로, 말해 본 지 오래된 단어를 먼저 낸다", () => {
  fresh();
  const pool = [w("due", 1, true), ..."abcdef".split("").map((id) => w(id))];
  for (let k = 0; k < 20; k++) assert.ok(!ids(Speak.choose(pool)).includes("due"));
  assert.deepEqual(ids(Speak.choose([w("due", 1, true), w("a")])), ["a", "due"]);
  Speak.answer(Speak.start([{ id: "a", ex: 0 }]), true);
  setDate("2026-12-24");
  Speak.answer(Speak.start([{ id: "b", ex: 0 }]), true);
  assert.deepEqual(ids(Speak.choose([w("b"), w("a"), w("c")])), ["c", "a", "b"]);
});

test("예문이 여럿이면 다음에는 다른 예문을 낸다. 답을 안 누른 단어는 기록하지 않는다", () => {
  fresh();
  const first = Speak.choose([w("a", 2)]);
  assert.equal(first[0].ex, 0);
  assert.equal(Speak.choose([w("a", 2)])[0].ex, 0);
  Speak.answer(Speak.start(first), true);
  assert.equal(Speak.choose([w("a", 2)])[0].ex, 1);
  assert.equal(Speak.choose([w("a", 1)])[0].ex, 0);                   // 예문이 줄어도 있는 번호만
});

test("AC-93: 못 한 문장은 묶음 끝에 1번만 더 낸다. 바로 말한 것만 센다", () => {
  fresh();
  let run = Speak.start([{ id: "a", ex: 0 }, { id: "b", ex: 0 }]);
  const seen = [];
  for (const ok of [false, true, false]) { seen.push(Speak.current(run).id); run = Speak.answer(run, ok); }
  assert.deepEqual(seen, ["a", "b", "a"]);
  assert.equal(Speak.current(run), null);
  assert.equal(run.ok, 1);
  assert.equal(run.total, 2);
  run = Speak.start([{ id: "a", ex: 0 }]);
  run = Speak.answer(Speak.answer(run, false), true);
  assert.equal(run.ok, 0);                                            // 두 번째에 말한 것은 '바로'가 아니다
});

test("AC-94: 복습 기록, 오늘 기록, 하루 목표를 바꾸지 않는다", () => {
  fresh();
  Review.addCard({ id: "c:0", content_id: "c", expr: 0, text: "give out" }, "close");
  const before = JSON.stringify([Review.get("c:0"), Review.getToday(), Review.getLog(), Review.goalMet(Review.getCards())]);
  Speak.answer(Speak.answer(Speak.start([{ id: "c:0", ex: 0 }]), false), false);
  assert.equal(JSON.stringify([Review.get("c:0"), Review.getToday(), Review.getLog(), Review.goalMet(Review.getCards())]), before);
});

test("단어를 지우면 말하기와 섞어 복습에 나온 기록도 지운다", () => {
  fresh();
  Review.addWords([{ id: "w:late", text: "late", ko: "늦은" }, { id: "w:pack", text: "pack", ko: "싸다" }]);
  for (const k of ["speak", "mix"]) Review.save(k, { "w:late": { at: "2026-12-23", ex: 0 }, "w:pack": { at: "2026-12-23", ex: 0 } });
  Review.removeCard("w:late");
  for (const k of ["speak", "mix"]) assert.deepEqual(Object.keys(Review.load(k, {})), ["w:pack"]);
});

test("AC-88, AC-89: 홈에는 '문장으로 말하기' 1개, '내 단어 넣기'는 정보 화면에 1개", () => {
  const js = read("js/app.js");
  const at = js.indexOf("function renderAbout()");
  const count = (s, x) => s.split(`linkRow("${x}"`).length - 1;
  assert.equal(count(js.slice(0, at), "#/speak"), 1);
  assert.equal(count(js.slice(0, at), "#/words"), 0);
  assert.equal(count(js.slice(at), "#/words"), 1);
});
