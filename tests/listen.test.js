// 틀어 놓기와 계속 듣기 시험. 이름 앞의 AC 번호는 docs/requirements.md의 수용 기준이다.
// 실행: node --test tests/listen.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// 가짜 음성: 말하면 곧바로 시작과 끝을 알린다. voices를 비우면 음성이 없는 기기가 된다
const synth = { voices: [], mute: false, said: [], speaking: false, pending: false, getVoices() { return this.voices; }, resume() {}, cancel() {},
  speak(u) { if (this.mute) { queueMicrotask(() => u.onerror?.({ error: "synthesis-failed" })); return; }
    this.said.push(u.text); queueMicrotask(() => { u.onstart?.(); u.onend?.(); }); } };
global.window = { speechSynthesis: synth };
global.speechSynthesis = synth;
global.SpeechSynthesisUtterance = function (text) { this.text = text; };
const { speech } = require("../site/js/speech.js");
delete global.window;
const Review = require("../site/js/review.js");
const Listen = require("../site/js/listen.js");
const Slide = require("../site/js/slide.js");

function fresh() {
  const mem = new Map();
  Review.useStore({ get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k), keys: () => [...mem.keys()] });
  Review.useClock(() => new Date(2026, 11, 24, 9, 0));
  return mem;
}
const same = () => 0.999;          // 섞지 않은 것과 같게
const play = (parts) => new Promise((done) => speech.start("t", parts, done));

test("AC-103: 표현, 뜻, 예문, 예문 뜻, 예문 순서. 예문이 없으면 표현, 뜻, 표현", () => {
  const texts = (x) => Listen.parts(x).filter((p) => p.text).map((p) => p.text);
  const x = { word: "no rush", meaning: "급하지 않아요", en: "No rush.", ko: "천천히 하세요.", local: true };
  assert.deepEqual(texts(x), ["no rush", "급하지 않아요", "No rush.", "천천히 하세요.", "No rush."]);
  assert.deepEqual(texts({ ...x, ko: undefined }), ["no rush", "급하지 않아요", "No rush.", "No rush."]);
  assert.deepEqual(texts({ word: "late", meaning: "늦은" }), ["late", "늦은", "late"]);
  assert.ok(Listen.parts(x).at(-1).pause > 0);
});

test("AC-20: 내 단어와 내 예문은 기기 안 음성으로만. 기본 표현에 붙은 내 예문도 그렇다", () => {
  const local = (x) => Listen.parts(x).filter((p) => p.text).map((p) => p.local);
  const x = { word: "a", meaning: "b", en: "c", ko: "d" };
  assert.deepEqual(local({ ...x, local: true }), [true, true, true, true, true]);
  assert.deepEqual(local({ ...x, local: false, exampleLocal: true }), [false, false, true, true, true]);
});

test("AC-104: 마지막까지 들으면 처음으로. 한 바퀴에 표현마다 한 번", () => {
  fresh();
  const ids = ["a", "b", "c"], seen = [];
  for (let k = 0; k < 6; k++) { const { order, pos } = Listen.sync(ids); seen.push(order[pos]); Listen.advance(); }
  assert.deepEqual([...seen.slice(0, 3)].sort(), ids);
  assert.deepEqual(seen.slice(3), seen.slice(0, 3));
});

test("AC-107: 다시 열어도 멈춘 표현부터. 새로 들을 수 있는 표현은 그 다음에 나온다", () => {
  fresh();
  Review.save("listen", { order: ["a", "b", "c"], pos: 1 });
  assert.deepEqual(Listen.sync(["a", "b", "c", "new"], same), { order: ["a", "b", "new", "c"], pos: 1 });
});

test("AC-105: 듣는 도중에 오늘 차례가 된 표현은 빠지고 자리는 밀리지 않는다", () => {
  fresh();
  const at = (order, pos, ids) => { Review.save("listen", { order, pos }); const r = Listen.sync(ids, same); return r.order[r.pos]; };
  assert.equal(at(["a", "b", "c"], 2, ["b", "c"]), "c");       // 앞의 것이 빠져도 듣던 것 그대로
  assert.equal(at(["a", "b", "c"], 1, ["a", "c"]), "c");       // 듣던 것이 빠지면 그다음
  assert.equal(at(["a", "b", "c"], 2, ["a", "b"]), "a");       // 마지막이 빠지면 처음
  assert.deepEqual(Listen.sync([], same), { order: [], pos: 0 });
});

test("표현을 지우면 듣는 순서에서도 빠지고 자리는 그대로다", () => {
  fresh();
  Review.addWords(["a", "b", "c"].map((x) => ({ id: `w:${x}`, text: x, ko: "뜻" })));
  Review.save("listen", { order: ["w:a", "w:b", "w:c"], pos: 2 });
  Review.removeCard("w:a");
  assert.deepEqual(Review.load("listen", {}), { order: ["w:b", "w:c"], pos: 1 });
});

test("AC-106: 듣기만 하면 복습 기록, 오늘 기록, 하루 목표, 멈춰 둔 묶음이 그대로다", () => {
  const mem = fresh();
  Review.addCard({ id: "c:0", content_id: "c", expr: 0, text: "give out" }, "close");
  Slide.start({ kind: "new", ids: ["c:1", "c:2"] });
  const snap = () => JSON.stringify([...mem].filter(([k]) => !k.endsWith(":listen")));
  const before = snap();
  for (let k = 0; k < 5; k++) { Listen.sync(["c:0"]); Listen.advance(); }
  assert.equal(snap(), before);
});

test("AC-108: 정말 소리 낸 문장만 센다. 음성이 없거나 실패하면 세지 않는다", async () => {
  const mine = [{ text: "Hello there.", lang: "en-US", local: true }];
  let n = speech.spoken;
  await play(mine);
  assert.equal(speech.spoken, n);                               // 기기 안 음성이 없다
  synth.voices = [{ name: "Samantha", lang: "en-US", localService: true }];
  await play([{ text: "Hello there. How are you?", lang: "en-US", local: true }]);
  assert.equal(speech.spoken, n + 2);
  n = speech.spoken;
  synth.mute = true;
  await play(mine);
  assert.equal(speech.spoken, n);                               // 읽기가 실패했다
  synth.mute = false;
});

test("AC-102: 홈에 '틀어 놓기' 줄 1개. 화면을 옮기면 세 가지 재생을 모두 멈춘다", () => {
  const js = fs.readFileSync(path.join(__dirname, "../site/js/app.js"), "utf8");
  const home = js.slice(0, js.indexOf("function renderAbout()"));
  assert.equal(home.split('linkRow("#/listen"').length - 1, 1);
  const route = js.slice(js.indexOf("function route()"), js.indexOf("function inAppNotice()"));
  for (const f of ["speech.stop()", "cleanupCommute()", "cleanupSpeak()", "cleanupListen()"]) assert.ok(route.includes(f), f);
});
