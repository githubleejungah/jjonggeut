// 토끼의 당근밭 시험. 이름 앞의 AC 번호는 docs/requirements.md의 수용 기준이다.
// 실행: node --test tests/garden.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const Review = require("../site/js/review.js");
const Garden = require("../site/js/garden.js");

let now = "2026-12-24";
function fresh() {
  const mem = new Map();
  Review.useStore({ get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] });
  Review.useClock(() => { const [y, m, d] = now.split("-").map(Number); return new Date(y, m - 1, d, 9, 0); });
  now = "2026-12-24";
}
const word = (id) => ({ id: `w:${id}`, text: id, ko: "뜻" });
const right = (id) => Review.record(id, { confidence: "sure", correct: true });

test("AC-97: 담기만 하면 씨앗, 맞힐 때마다 새싹, 잎, 당근으로 자란다. 첫 당근은 25일 뒤다", () => {
  fresh();
  Review.addWords([word("late")]);
  assert.equal(Garden.stageOf("w:late"), "seed");
  Review.record("w:late", { confidence: "unsure", correct: true });
  const seen = [];
  for (let day = 0; day <= 60; day++) {
    if (day && Review.get("w:late").next_review_at === now) right("w:late");
    seen.push(Garden.stageOf("w:late"));
    now = Review.addDays(now, 1);
  }
  assert.equal(seen.indexOf("sprout"), 0);
  assert.equal(seen.indexOf("leaf"), 4);
  assert.equal(seen.indexOf("carrot"), 25);
  assert.equal(seen.at(-1), "carrot");
});

test("AC-97: 간격 1, 3일은 새싹, 7, 14일은 잎, 30일부터는 당근", () => {
  fresh();
  const got = [1, 2, 3, 4, 5, 6, 7].map((box) => {
    Review.save("review:x", { box, history: [{}] });
    return [Review.intervalFor(box), Garden.stageOf("x")];
  });
  assert.deepEqual(got.map((x) => x[1]), ["sprout", "sprout", "leaf", "leaf", "carrot", "carrot", "carrot"]);
  assert.deepEqual(got.slice(0, 5).map((x) => x[0]), [1, 3, 7, 14, 30]);
});

test("틀리면 작아진다: 첫 당근은 잎으로, 새싹 아래로는 내려가지 않는다", () => {
  fresh();
  Review.save("review:x", { box: 5, lapses: 0, history: [{}] });
  Review.record("x", { confidence: "unsure", correct: false });
  assert.equal(Garden.stageOf("x"), "leaf");
  for (const [box, stage] of [[6, "leaf"], [7, "carrot"]]) {           // 두 칸 내려가므로 120일짜리만 당근으로 남는다
    Review.save("review:y", { box, lapses: 0, history: [{}] });
    Review.record("y", { confidence: "unsure", correct: false });
    assert.equal(Garden.stageOf("y"), stage);
  }
  for (let k = 0; k < 4; k++) Review.record("x", { confidence: "unsure", correct: false });
  assert.equal(Garden.stageOf("x"), "sprout");
});

test("AC-98: 네 단계의 수를 더하면 모은 표현의 수와 같다. 없으면 모두 0", () => {
  fresh();
  assert.deepEqual(Garden.count([]), { seed: 0, sprout: 0, leaf: 0, carrot: 0 });
  Review.addWords(["a", "b", "c", "d", "e"].map(word));
  right("w:a");
  Review.save("review:w:b", { box: 4, history: [{}] });
  Review.save("review:w:c", { box: 7, history: [{}] });
  assert.deepEqual(Garden.count(Review.getCards()), { seed: 2, sprout: 1, leaf: 1, carrot: 1 });
});
