// 읽던 문장이 도중에 잘리지 않는지 시험한다 (2026-12-26 신고: 틀어 놓기의 두 번째 문장이 끝까지 안 나온다)
// 휴대폰 음성처럼 움직이는 가짜 엔진을 쓴다. 엔진이 주는 신호가 틀려도 소리는 끝까지 나야 한다.
// 실행: node --test tests/speech-cut.test.js
const test = require("node:test");
const assert = require("node:assert/strict");

const engine = {
  list: [], cur: null, done: [], cut: [], most: 0, opt: {},
  reset(opt = {}) { clearTimeout(this.cur?.timer); Object.assign(this, { list: [], cur: null, done: [], cut: [], most: 0, opt }); },
  getVoices: () => [{ name: "Samantha", lang: "en-US", localService: true }, { name: "Yuna", lang: "ko-KR", localService: true }],
  // 실제로 소리가 나는 시간: 영어는 글자마다 70ms, 한국어는 150ms
  ms: (u) => u.text.length * (u.lang?.startsWith("ko") ? 150 : 70) + 300,
  get speaking() { return this.cur ? !(this.opt.quietAfter && Date.now() - this.cur.at > this.opt.quietAfter) : false; },
  get pending() { return this.list.length > 0; },
  resume() {},
  speak(u) { if (u.text.trim()) { this.list.push(u); this.pump(); this.most = Math.max(this.most, this.list.length); } },
  pump() {
    if (this.cur || !this.list.length || this.opt.dead) return;
    const u = this.list.shift(), c = { u, at: Date.now() };
    this.cur = c;
    if (!this.opt.noEvents) u.onstart?.();
    if (this.opt.earlyEnd) setTimeout(() => u.onend?.(), Math.min(this.opt.earlyEnd, this.ms(u)));
    c.timer = setTimeout(() => { this.cur = null; this.done.push(u.text); if (!this.opt.noEvents && !this.opt.earlyEnd) u.onend?.(); this.pump(); }, this.ms(u));
  },
  cancel() { if (this.cur) { clearTimeout(this.cur.timer); this.cut.push(this.cur.u.text); this.cur = null; } this.list = []; },
};
global.window = { speechSynthesis: engine };
global.speechSynthesis = engine;
global.SpeechSynthesisUtterance = function (text) { this.text = text; };
const { speech } = require("../site/js/speech.js");
delete global.window;
const Listen = require("../site/js/listen.js");

const LONG = "I was wondering if we could move the meeting to Thursday afternoon because the train is running late again.";
const parts = Listen.parts({ word: "run late", meaning: "늦어지다", en: LONG, ko: "기차가 또 늦어서 회의를 목요일 오후로 옮길 수 있을지 궁금했어요.", local: true });

const run = (t, ms) => { for (let k = 0; k < ms; k += 50) t.mock.timers.tick(50); };

// 표현 하나를 loops번 되풀이해 읽는다
async function play(t, opt, loops = 3) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  engine.reset(opt);
  let left = loops;
  const go = () => { if (left-- > 0) speech.start("listen", parts, go); };
  go();
  for (let k = 0; k < 4000 && (left >= 0 || engine.cur); k++) t.mock.timers.tick(50);
  const r = { cut: engine.cut, long: engine.done.filter((x) => x === LONG).length, ended: left < 0, most: engine.most };
  speech.stop();
  t.mock.timers.reset();
  return r;
}
const whole = { cut: [], long: 6, ended: true, most: 0 };        // most: 화면이 소리보다 앞서가 뒤에 쌓인 말

test("신호가 제대로 오면 문장을 자르지 않는다", async (t) => assert.deepEqual(await play(t, {}), whole));
test("시작과 끝 신호를 잃어버려도 긴 문장을 끝까지 읽는다", async (t) => assert.deepEqual(await play(t, { noEvents: true }), whole));
test("읽는 중인데 쉬고 있다고 알려도 끝까지 읽는다", async (t) => {
  const r = await play(t, { quietAfter: 900 });
  assert.ok(r.most <= 1);                                              // 화면이 한 마디까지는 앞서갈 수 있다. 자꾸 쌓이지는 않는다
  assert.deepEqual({ ...r, most: 0 }, whole);
});
test("끝 신호가 너무 일찍 와도 끝까지 읽는다", async (t) => assert.deepEqual(await play(t, { earlyEnd: 3000 }), whole));

test("멈추면 읽던 소리가 바로 그친다", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  engine.reset();
  speech.start("listen", parts);
  run(t, 4000);
  assert.ok(engine.cur);
  speech.stop();
  assert.equal(engine.cur, null);
  speech.start("a", parts); run(t, 200);
  speech.start("b", [{ text: "Other one.", lang: "en-US" }]);          // 읽는 도중에 다른 것을 누르면 앞의 것을 끊는다
  assert.equal(engine.cur.u.text, "Other one.");
  speech.stop();
  t.mock.timers.reset();
});

test("엔진이 멎어 있으면 끝없이 기다리지 않고 넘어간다", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  engine.reset({ dead: true });
  let end = false;
  speech.start("x", [{ text: "Hello there.", lang: "en-US", local: true }], () => { end = true; });
  for (let k = 0; k < 200 && !end; k++) t.mock.timers.tick(50);
  assert.equal(end, true);
  assert.equal(engine.pending, false);                                 // 못 읽은 말이 뒤에 쌓이지 않는다
  t.mock.timers.reset();
});
