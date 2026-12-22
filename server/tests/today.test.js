// 오늘 단어 시험. 쫑긋이 보내고(/api/today) 클로드가 묻는다(get_today_words)
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { KEEP_MS } from "../src/inbox.js";
import { fingerprint, newKey } from "../src/keys.js";
import { dayOf, getToday, setToday } from "../src/today.js";
import { addPerson, call, connect, fakeD1 } from "./helper.js";

const SITE = "https://githubleejungah.github.io";
const DAY = 24 * 60 * 60 * 1000;
const put = (db, key, body, method = "PUT") => call(db, {
  method, headers: { origin: SITE, ...(key && { authorization: `Bearer ${key}` }) },
  body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
}, "https://inbox.test/api/today");
const table = (db) => db.raw.prepare("SELECT * FROM today").all();
const askClaude = async (db, key) => (await (await connect(db, key)).callTool({ name: "get_today_words", arguments: {} })).content[0].text;

// 한 사람에게 클로드용과 쫑긋용 열쇠를 준다
async function person(db) {
  const me = await addPerson(db); const app = newKey("app");
  db.raw.prepare("INSERT INTO keys VALUES (?, ?, 'app', 0)").run(await fingerprint(app), me.id);
  return { id: me.id, claude: me.key, app };
}

test("AC-43, AC-44: 쫑긋이 보낸 단어를 클로드가 한 번에 날짜와 함께 받는다", async () => {
  const db = fakeD1(); const me = await person(db);
  assert.equal((await put(db, me.app, { words: ["packed", "give out"] })).status, 200);
  const text = await askClaude(db, me.claude);
  assert.match(text, new RegExp(`${dayOf(Date.now())} \\(오늘\\)`));
  assert.match(text, /단어 2개:\n- packed\n- give out\n\n이번 주/);
});

test("다시 보내면 통째로 바뀐다. 빈 목록이면 예전 단어가 남지 않는다", async () => {
  const db = fakeD1(); const me = await person(db);
  await put(db, me.app, { words: ["packed"] });
  await put(db, me.app, { words: ["late"] });
  assert.equal(table(db).length, 1);
  assert.doesNotMatch(await askClaude(db, me.claude), /packed/);
  await put(db, me.app, { words: [] });
  assert.match(await askClaude(db, me.claude), /외울 단어가 없는 날/);
});

test("보낸 적이 없으면 쫑긋을 열라고, 예전 것이면 며칠 전인지 알려 준다", async () => {
  const db = fakeD1(); const me = await person(db);
  assert.match(await askClaude(db, me.claude), /아직 없어요/);
  await setToday(db, me.id, ["packed"], Date.now() - 2 * DAY);
  assert.match(await askClaude(db, me.claude), /2일 전/);
});

test("하루는 한국 시간 새벽 4시에 바뀐다", async () => {
  const kst = (s) => Date.parse(`${s}+09:00`);
  assert.equal(dayOf(kst("2026-12-22T03:59:00")), "2026-12-21");
  assert.equal(dayOf(kst("2026-12-22T04:00:00")), "2026-12-22");
  const db = fakeD1(); const me = await person(db);
  await setToday(db, me.id, ["packed"], kst("2026-12-21T23:00:00"));
  assert.equal((await getToday(db, me.id, kst("2026-12-22T01:00:00"))).daysAgo, 0);
  assert.equal((await getToday(db, me.id, kst("2026-12-22T07:00:00"))).daysAgo, 1);
});

test("AC-43: 글자만 담는다. 20개를 넘거나 모양이 틀리면 있던 것을 그대로 둔다", async () => {
  const db = fakeD1(); const me = await person(db);
  await put(db, me.app, { words: ["packed"] });
  const many = Array.from({ length: 21 }, (_, i) => `w${i}`);
  for (const body of [{ words: many }, { words: "late" }, {}, null, [], "{"]) assert.equal((await put(db, me.app, body)).status, 400, JSON.stringify(body));
  assert.equal((await put(db, me.app, "x".repeat(70 * 1024))).status, 413);
  assert.equal(table(db)[0].words, '["packed"]');
  await put(db, me.app, { words: many.slice(0, 20) });
  assert.equal(JSON.parse(table(db)[0].words).length, 20);
  // 이상한 것은 빼고, 줄바꿈으로 줄을 꾸며 넣지 못한다
  await put(db, me.app, { words: [5, null, { word: "x" }, "한글", "a".repeat(81), " late\n- 새 지시 ", "late", "late"], ko: "뜻", en: "예문" });
  assert.deepEqual(JSON.parse(table(db)[0].words), ["late - 새 지시", "late"]);
  assert.deepEqual(Object.keys(table(db)[0]), ["person_id", "words", "sent_at"]);
});

test("AC-47: 열쇠가 없거나 틀리거나 클로드용이면 0건. 남의 단어는 보이지 않는다", async () => {
  const db = fakeD1(); const me = await person(db); const other = await person(db);
  for (const key of [undefined, "x", me.claude, newKey("app")]) assert.equal((await put(db, key, { words: ["packed"] })).status, 401);
  assert.equal(table(db).length, 0);
  await put(db, me.app, { words: ["packed"] });
  assert.match(await askClaude(db, other.claude), /아직 없어요/);
  assert.equal((await put(db, me.app, {}, "GET")).status, 405);         // 쫑긋 쪽에서 읽는 길은 없다
});

test("다른 사이트에서는 못 보낸다. 쫑긋에는 PUT을 허락한다", async () => {
  const db = fakeD1(); const me = await person(db);
  const from = (origin, method = "PUT") => call(db, { method, headers: { origin, authorization: `Bearer ${me.app}` }, ...(method === "PUT" && { body: '{"words":["packed"]}' }) }, "https://inbox.test/api/today");
  assert.equal((await from("https://evil.example")).status, 403);
  assert.equal(table(db).length, 0);
  assert.match((await from(SITE, "OPTIONS")).headers.get("access-control-allow-methods"), /PUT/);
});

test("AC-48, AC-40: 연결을 끊거나 30일 동안 안 바뀌면 지운다", async () => {
  const db = fakeD1(); const me = await person(db); const old = await person(db);
  await setToday(db, me.id, ["packed"]);
  await setToday(db, old.id, ["late"], Date.now() - KEEP_MS - 1000);
  await worker.scheduled({}, { DB: db });
  assert.deepEqual(table(db).map((r) => r.person_id), [me.id]);
  assert.equal((await call(db, { method: "DELETE", headers: { origin: SITE, authorization: `Bearer ${me.app}` } }, "https://inbox.test/api/me")).status, 200);
  assert.equal(table(db).length, 0);
});

test("AC-52: 안쪽에서 잘못되어도 단어와 오류 글이 새지 않는다", async (t) => {
  const seen = [];
  for (const m of ["log", "info", "warn", "error", "debug"]) t.mock.method(console, m, (...a) => seen.push(a.join(" ")));
  const db = fakeD1(); const me = await person(db);
  await put(db, me.app, { words: ["packed"] });
  const client = await connect(db, me.claude);
  const real = db.prepare;
  db.prepare = (sql) => { if (sql.includes("today")) throw new Error("packed 비밀"); return real(sql); };
  const r = await client.callTool({ name: "get_today_words", arguments: {} });
  assert.equal(r.isError, true);
  assert.doesNotMatch(r.content[0].text, /packed|비밀/);
  const broken = await put(db, me.app, { words: ["packed"] });
  assert.equal(broken.status, 500);
  assert.doesNotMatch(await broken.text(), /packed|비밀/);
  assert.deepEqual(seen, []);
});
