// 클로드 연결 시험. 이름 앞의 AC 번호는 docs/requirements.md의 수용 기준이다.
// 실행: node --test tests/link.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const Review = require("../site/js/review.js");
const Link = require("../site/js/link.js");

const KEY = "app-key-for-test";
const EXPRS = [{ id: "c:0", content_id: "c", expr: 0, text: "give out" }];
const W = (id, word, more = {}) => ({ id, word, ipa: "", ko: "뜻", en: `I say ${word}.`, en_ko: "예문 뜻", ...more });

// 가짜 기기와 가짜 서버. server.down이면 닿지 않고, room이 차면 더 저장되지 않는다
function setup({ linked = true, words = [] } = {}) {
  const mem = new Map(), phone = { full: false };
  const store = { get: (k) => mem.get(k) ?? null, set: (k, v) => { if (!phone.full) mem.set(k, v); }, remove: (k) => mem.delete(k), keys: () => [...mem.keys()] };
  Review.useStore(store); Link.useStore(store);
  Review.useClock(() => new Date(2026, 11, 21, 9, 0));
  if (linked) mem.set("jg:link", JSON.stringify({ key: KEY, since: "2026-12-21" }));
  const server = { words, key: KEY, code: "ABCD2345", down: false, ackDown: false, calls: [] };
  Link.useFetch(async (url, init) => {
    const path = new URL(url).pathname;
    server.calls.push({ path, url, ...init });
    if (server.down || (server.ackDown && path.endsWith("/ack"))) throw new TypeError("Failed to fetch");
    const answer = (status, data) => new Response(JSON.stringify(data), { status });
    const body = init.body && JSON.parse(init.body);
    if (path === "/api/pair") return body.code === server.code ? answer(200, { key: server.key }) : answer(401, {});
    if (init.headers.authorization !== `Bearer ${server.key}`) return answer(401, {});
    if (path === "/api/today") { server.today = body; return answer(server.todayStatus ?? 200, {}); }
    if (path === "/api/inbox/ack") server.words = server.words.filter((w) => !body.ids.includes(w.id));
    if (path === "/api/me") { server.words = []; server.key = null; }
    return answer(200, { words: server.words });
  });
  return { mem, phone, server };
}

test("AC-45: 연결하지 않으면 서버에 0번 묻는다", async () => {
  const { server } = setup({ linked: false, words: [W(1, "packed")] });
  assert.equal((await Link.receive(EXPRS)).state, "off");
  assert.equal(server.calls.length, 0);
});

test("AC-37, AC-39: 저절로 담고, 담은 단어만 서버에서 지운다. 첫 복습은 1일 뒤", async () => {
  const { mem, server } = setup({ words: [W(1, "packed"), W(2, "crowded")] });
  assert.deepEqual(await Link.receive(EXPRS), { state: "ok", words: ["packed", "crowded"] });
  assert.deepEqual(server.words, []);
  assert.equal(Review.get("w:packed").next_review_at, "2026-12-22");
  assert.equal(Review.getCards()[0].mine, "I say packed.");
  assert.equal(Review.isUntried("w:packed"), true);
  assert.equal(mem.has("jg:v1:today"), false);                 // 공부한 것으로 세지 않는다
});

test("AC-42: 닿지 못하면 조용히 넘어가고, 다음에 1번 물어 받는다", async () => {
  const { server } = setup({ words: [W(1, "packed")] });
  server.down = true;
  assert.deepEqual(await Link.receive(EXPRS), { state: "offline", words: [] });
  assert.equal(server.calls.length, 1);
  assert.equal(Link.isOn(), true);
  server.down = false;
  assert.deepEqual((await Link.receive(EXPRS)).words, ["packed"]);
});

test("받았다는 말이 끊겨도 다음에 두 번 담기지 않는다", async () => {
  const { server } = setup({ words: [W(1, "packed")] });
  server.ackDown = true;
  assert.deepEqual((await Link.receive(EXPRS)).words, ["packed"]);
  assert.equal(server.words.length, 1);
  server.ackDown = false;
  assert.deepEqual(await Link.receive(EXPRS), { state: "ok", words: [] });      // 새 단어라고 또 알리지 않는다
  assert.equal(server.words.length, 0);
  assert.equal(Review.getCards().length, 1);
});

test("저장 공간이 없으면 서버에 그대로 두고, 자리가 나면 온전히 담는다", async () => {
  const { phone, server } = setup({ words: [W(1, "packed")] });
  phone.full = true;
  assert.deepEqual(await Link.receive(EXPRS), { state: "full", words: [] });
  assert.equal(server.words.length, 1);
  assert.equal(server.calls.some((c) => c.path.endsWith("/ack")), false);
  phone.full = false;
  assert.deepEqual((await Link.receive(EXPRS)).words, ["packed"]);
  assert.equal(Review.get("w:packed").box, 1);
});

test("중간에 저장 공간이 차면 복습 기록 없는 카드가 생기지 않는다", async () => {
  const { mem, phone, server } = setup({ words: [W(1, "packed")] });
  const set = (k, v) => { if (!phone.full) mem.set(k, v); if (k.startsWith("jg:v1:review:")) phone.full = true; };
  Review.useStore({ get: (k) => mem.get(k) ?? null, set, remove: (k) => mem.delete(k), keys: () => [...mem.keys()] });
  assert.equal((await Link.receive(EXPRS)).state, "full");
  assert.equal(Review.getCards().length, 0);
  assert.equal(server.words.length, 1);
});

test("AC-19: 이미 있는 단어는 빈 예문만 채우고 복습 기록은 그대로", async () => {
  setup({ words: [W(1, "Give out", { en: "I gave out flyers." }), W(2, "late", { ko: "늦은" })] });
  Review.addCard({ ...EXPRS[0] }, "knew");
  Review.addWords([{ id: "w:late", text: "late", ko: "늦은", mine: "내 예문 late." }]);
  const before = Review.get("c:0");
  assert.deepEqual((await Link.receive(EXPRS)).words, ["Give out"]);
  assert.deepEqual(Review.get("c:0"), before);
  assert.deepEqual(Review.getCards().map((c) => c.mine), ["I gave out flyers.", "내 예문 late."]);
});

test("AC-47: 열쇠가 안 맞으면 0건. 끊김으로 적고 더 묻지 않는다", async () => {
  const { server } = setup({ words: [W(1, "packed")] });
  server.key = "other";
  assert.equal((await Link.receive(EXPRS)).state, "cut");
  assert.equal(Link.isCut(), true);
  assert.equal((await Link.receive(EXPRS)).state, "off");
  assert.equal(server.calls.length, 1);
  assert.equal(Review.getCards().length, 0);
});

test("AC-50: 번호가 맞으면 잇는다. 틀림, 못 닿음, 저장 안 됨을 가려 알려 준다", async () => {
  const { mem, phone, server } = setup({ linked: false });
  assert.equal(await Link.pair("WRONG234"), "wrong");
  server.down = true;
  assert.equal(await Link.pair("ABCD2345"), "offline");
  assert.equal(mem.has("jg:link"), false);
  server.down = false; phone.full = true;
  const before = server.calls.length;
  assert.equal(await Link.pair("ABCD2345"), "storage");
  assert.equal(server.calls.length, before);                  // 한 번뿐인 번호를 헛되이 쓰지 않는다
  phone.full = false;
  assert.equal(await Link.pair("ABCD2345"), "ok");
  assert.equal(Link.isOn(), true);
  assert.equal(Link.since(), "2026-12-21");
});

test("AC-48: 연결을 끊으면 기기의 열쇠도 지우고 단어는 남긴다. 못 닿으면 끊지 않는다", async () => {
  const { mem, server } = setup({ words: [W(1, "packed")] });
  await Link.receive(EXPRS);
  server.down = true;
  assert.equal(await Link.disconnect(), false);
  assert.equal(Link.isOn(), true);
  server.down = false;
  assert.equal(await Link.disconnect(), true);
  assert.equal(mem.has("jg:link"), false);
  assert.equal(Review.getCards().length, 1);
});

test("열쇠는 머리글로만 가고 백업에 없다. 단어와 예문은 서버로 가지 않는다", async () => {
  const { server } = setup({ words: [W(1, "packed")] });
  await Link.receive(EXPRS);
  await Link.disconnect();
  setup();
  assert.equal(JSON.stringify(Review.exportAll()).includes(KEY), false);
  for (const c of server.calls) {
    assert.equal(c.url.includes(KEY), false);
    assert.doesNotMatch(c.body ?? "", /packed|뜻/);
    assert.equal(c.credentials, "omit");
  }
});

test("같은 때 두 번 불러도 한 번만 묻는다. 이상한 답이 와도 무너지지 않는다", async () => {
  const { server } = setup({ words: [W(1, "packed")] });
  await Promise.all([Link.receive(EXPRS), Link.receive(EXPRS)]);
  assert.equal(server.calls.filter((c) => c.path === "/api/inbox").length, 1);
  server.words = [{ id: 9, word: 5, ko: null }, W(10, "late")];
  assert.deepEqual((await Link.receive(EXPRS)).words, ["late"]);
  Link.useFetch(async () => new Response("<html>"));
  assert.equal((await Link.receive(EXPRS)).state, "offline");
});

test("AC-43: 오늘 단어는 바뀌었거나 날이 바뀌었을 때만, 글자만, 20개까지 보낸다", async () => {
  const { mem, server } = setup();
  const many = Array.from({ length: 25 }, (_, i) => `w${i}`);
  assert.equal(await Link.sendToday(["packed", "late"]), true);
  assert.deepEqual(server.today, { words: ["packed", "late"] });
  assert.equal(await Link.sendToday(["packed", "late"]), false);
  assert.equal(server.calls.length, 1);
  assert.equal(server.calls[0].method, "PUT");
  assert.equal(await Link.sendToday(many), true);
  assert.equal(server.today.words.length, 20);
  Review.useClock(() => new Date(2026, 11, 22, 9, 0));
  assert.equal(await Link.sendToday(many), true);              // 단어가 같아도 새 날이면 다시 보낸다: 클로드가 '어제 것'으로 알지 않게
  assert.equal(server.calls.length, 3);
  assert.equal(JSON.stringify(Review.exportAll()).includes("w19"), false);
  assert.equal(JSON.parse(mem.get("jg:link")).since, "2026-12-21");
});

test("AC-43, AC-45: 연결하지 않으면 안 보낸다. 못 보냈으면 다음에 다시 보낸다", async () => {
  const off = setup({ linked: false });
  assert.equal(await Link.sendToday(["packed"]), false);
  assert.equal(off.server.calls.length, 0);
  const { server } = setup();
  server.down = true;
  assert.equal(await Link.sendToday(["packed"]), false);
  server.down = false; server.todayStatus = 404;               // 서버가 아직 예전 것일 때
  assert.equal(await Link.sendToday(["packed"]), false);
  server.todayStatus = 200;
  assert.equal(await Link.sendToday(["packed"]), true);
});

test("보내는 사이에 연결을 끊으면 열쇠가 되살아나지 않는다", async () => {
  const { mem } = setup();
  const sending = Link.sendToday(["packed"]);
  Link.clear();
  assert.equal(await sending, false);
  assert.equal(mem.has("jg:link"), false);
});

test("AC-72: 클로드가 뜻이 다른 같은 글자를 보내면 새 카드로 담고, 서버에서 지운다", async () => {
  const exprs = [{ ...EXPRS[0], ko: "(여러 사람에게) 나눠 주다" }];
  const { server } = setup({ words: [W(1, "give out", { ko: "(기계가) 고장 나다", en: "The old printer finally gave out." })] });
  Review.addCard({ ...EXPRS[0] }, "knew");
  assert.deepEqual((await Link.receive(exprs)).words, ["give out"]);
  assert.equal(Review.getCards().find((c) => c.id === "c:0").mine, undefined);
  assert.equal(Review.getCards().find((c) => c.id === "w:give out").ko, "(기계가) 고장 나다");
  assert.equal(server.words.length, 0);
});

test("AC-85: 자동으로 온 겹치는 표현은 새 카드 없이 서버에서 지우고, 새 단어라고 알리지 않는다", async () => {
  const { server } = setup({ words: [W(1, "deal with", { ko: "처리하다" })] });
  await Link.receive(EXPRS);
  server.words = [W(2, "deal with", { ko: "다루다", auto: 1 }), W(3, "wrap up", { ko: "마무리하다", auto: 1 })];
  assert.deepEqual(await Link.receive(EXPRS), { state: "ok", words: ["wrap up"] });
  assert.deepEqual(Review.getCards().map((c) => c.id), ["w:deal with", "w:wrap up"]);
  assert.equal(server.words.length, 0);
});
