// 쫑긋이 부르는 주소 시험. AC 번호는 docs/requirements.md의 수용 기준이다
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { PAGE, saveWords } from "../src/inbox.js";
import { fingerprint, newCode, tidyCode } from "../src/keys.js";
import { addPerson, call, fakeD1, rows } from "./helper.js";

const SITE = "https://githubleejungah.github.io";
const ask = (db, method, path, { key, body, origin = SITE, base = "https://inbox.test" } = {}) => call(db, {
  method, headers: { ...(origin && { origin }), ...(key && { authorization: `Bearer ${key}` }) },
  body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
}, base + path);
const count = (db, table) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
async function addCode(db, personId, expires = Date.now() + 60_000) {
  const code = newCode();
  db.raw.prepare("INSERT OR REPLACE INTO codes VALUES (?, ?, ?)").run(await fingerprint(code), personId, expires);
  return code;
}
async function phone(db, me) {
  const r = await ask(db, "POST", "/api/pair", { body: { code: await addCode(db, me.id) } });
  assert.equal(r.status, 200);
  return (await r.json()).key;
}
const WORDS = [{ word: "packed", ipa: "/pækt/", ko: "꽉 찬", en: "It was packed.", en_ko: "꽉 찼어요." }, { word: "late", ko: "늦은" }];

test("AC-50: 연결 번호는 8자리이고, 헷갈리는 글자가 없고, 소문자와 빈칸으로 쳐도 된다", () => {
  const many = Array.from({ length: 300 }, newCode);
  for (const c of many) assert.match(c, /^[2-9A-HJKMNP-Z]{8}$/);
  assert.equal(new Set(many).size, 300);
  assert.equal(tidyCode(" abcd-23 45 "), "ABCD2345");
  for (const bad of ["", "ABCD234", "ABCD23456", "ABCD2340", null, 5, {}]) assert.equal(tidyCode(bad), null);
});

test("AC-50: 번호는 한 번만 된다. 서버에는 번호와 열쇠의 지문만 남는다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const code = await addCode(db, me.id);
  const first = await ask(db, "POST", "/api/pair", { body: { code: `${code.slice(0, 4)} ${code.slice(4).toLowerCase()}` } });
  const { key } = await first.json();
  assert.match(key, /^jga_[A-Za-z0-9_-]{43}$/);
  assert.equal(count(db, "codes"), 0);
  assert.equal((await ask(db, "POST", "/api/pair", { body: { code } })).status, 401);
  assert.equal(JSON.stringify(db.raw.prepare("SELECT * FROM keys").all()).includes(key), false);
});

test("AC-50: 10분이 지난 번호와 틀린 번호는 안 된다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const late = await addCode(db, me.id, Date.now() - 1);
  assert.equal((await ask(db, "POST", "/api/pair", { body: { code: late } })).status, 401);
  await addCode(db, me.id);
  for (const body of [{ code: "22222222" }, {}, { code: { a: 1 } }, null, []]) {
    assert.equal((await ask(db, "POST", "/api/pair", { body })).status, 401, JSON.stringify(body));
  }
  assert.equal((await ask(db, "POST", "/api/pair", { body: "{" })).status, 400);
  assert.equal((await ask(db, "POST", "/api/pair", { body: "x".repeat(70 * 1024) })).status, 413);
  assert.equal(count(db, "keys"), 1);
});

test("AC-46: 다시 이으면 예전 기기의 열쇠는 안 되고, 클로드용 열쇠는 그대로다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const old = await phone(db, me), now = await phone(db, me);
  assert.equal((await ask(db, "GET", "/api/inbox", { key: old })).status, 401);
  assert.equal((await ask(db, "GET", "/api/inbox", { key: now })).status, 200);
  assert.deepEqual(db.raw.prepare("SELECT kind FROM keys ORDER BY kind").all().map((r) => r.kind), ["app", "claude"]);
});

test("AC-39: 받은 뒤 확인한 단어만 지운다", async () => {
  const db = fakeD1(); const me = await addPerson(db); const key = await phone(db, me);
  await saveWords(db, me.id, WORDS);
  const { words } = await (await ask(db, "GET", "/api/inbox", { key })).json();
  assert.deepEqual(words.map(({ id, ...w }) => w), [{ ...WORDS[0], auto: 0 }, { word: "late", ipa: "", ko: "늦은", en: "", en_ko: "", auto: 0 }]);
  assert.equal(rows(db).length, 2);                                        // 주기만 해서는 지우지 않는다
  assert.equal((await ask(db, "POST", "/api/inbox/ack", { key, body: { ids: [words[0].id] } })).status, 200);
  assert.deepEqual(rows(db).map((r) => r.word), ["late"]);
});

test("다른 사람의 단어는 보이지도 지워지지도 않는다", async () => {
  const db = fakeD1(); const a = await addPerson(db), b = await addPerson(db);
  const keyA = await phone(db, a);
  await saveWords(db, b.id, WORDS);
  assert.deepEqual((await (await ask(db, "GET", "/api/inbox", { key: keyA })).json()).words, []);
  await ask(db, "POST", "/api/inbox/ack", { key: keyA, body: { ids: rows(db).map((r) => r.id) } });
  await ask(db, "DELETE", "/api/me", { key: keyA });
  assert.equal(rows(db).length, 2);
  assert.deepEqual(db.raw.prepare("SELECT id FROM people").all().map((r) => r.id), [b.id]);
});

test("AC-47: 열쇠가 없거나 틀리거나 클로드용이면 0건", async () => {
  const db = fakeD1(); const me = await addPerson(db); await saveWords(db, me.id, WORDS);
  for (const key of [undefined, "x", me.key, `jga_${"A".repeat(43)}`]) {
    for (const [method, path, body] of [["GET", "/api/inbox"], ["POST", "/api/inbox/ack", { ids: [1, 2] }], ["DELETE", "/api/me"]]) {
      const r = await ask(db, method, path, { key, body });
      assert.equal(r.status, 401);
      assert.doesNotMatch(await r.text(), /packed/);
    }
  }
  assert.equal(rows(db).length, 2);
});

test("AC-48: 연결을 끊으면 단어, 번호, 열쇠 2개가 모두 사라진다", async () => {
  const db = fakeD1(); const me = await addPerson(db); const key = await phone(db, me);
  await saveWords(db, me.id, WORDS); await addCode(db, me.id);
  assert.equal((await ask(db, "DELETE", "/api/me", { key })).status, 200);
  for (const table of ["inbox", "codes", "keys", "people"]) assert.equal(count(db, table), 0, table);
  assert.equal((await ask(db, "GET", "/api/inbox", { key })).status, 401);
});

test("받았다는 번호 목록이 이상하면 아무것도 지우지 않는다", async () => {
  const db = fakeD1(); const me = await addPerson(db); const key = await phone(db, me);
  await saveWords(db, me.id, WORDS);
  for (const body of [null, {}, { ids: "1" }, { ids: ["1 OR 1=1"] }, { ids: [1.5] }, { ids: Array(PAGE + 1).fill(1) }]) {
    assert.equal((await ask(db, "POST", "/api/inbox/ack", { key, body })).status, 400);
  }
  assert.equal(rows(db).length, 2);
});

test("쫑긋 주소에서만 답을 읽을 수 있다. 끊김(401)도 읽을 수 있다", async () => {
  const db = fakeD1();
  const pre = await ask(db, "OPTIONS", "/api/inbox");
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), SITE);
  assert.match(pre.headers.get("access-control-allow-headers"), /authorization/);
  const cut = await ask(db, "GET", "/api/inbox");
  assert.equal(cut.status, 401);
  assert.equal(cut.headers.get("access-control-allow-origin"), SITE);
  for (const origin of ["https://evil.example", "null", "http://127.0.0.1:8010", `${SITE}.evil.example`]) {
    const r = await ask(db, "GET", "/api/inbox", { origin });
    assert.equal(r.status, 403, origin);
    assert.equal(r.headers.get("access-control-allow-origin"), null);
  }
  const dev = await ask(db, "GET", "/api/inbox", { origin: "http://127.0.0.1:8010", base: "http://127.0.0.1:8787" });
  assert.equal(dev.headers.get("access-control-allow-origin"), "http://127.0.0.1:8010");
});

test("http는 받지 않고, 부르는 방법이 다르면 405", async () => {
  const db = fakeD1(); const me = await addPerson(db); const key = await phone(db, me);
  assert.equal((await ask(db, "GET", "/api/inbox", { key, base: "http://inbox.test" })).status, 403);
  assert.equal((await ask(db, "DELETE", "/api/inbox", { key })).status, 405);
  assert.equal((await ask(db, "GET", "/api/pair", { key })).status, 405);
});

test("예약 작업이 때 지난 연결 번호도 지운다", async () => {
  const db = fakeD1(); const a = await addPerson(db), b = await addPerson(db);
  await addCode(db, a.id, Date.now() - 1000); await addCode(db, b.id);
  await worker.scheduled({}, { DB: db });
  assert.deepEqual(db.raw.prepare("SELECT person_id FROM codes").all().map((r) => r.person_id), [b.id]);
});

test("AC-52: 고장이 나도 안쪽 오류를 내보내거나 작동 기록에 남기지 않는다", async (t) => {
  const seen = [];
  for (const m of ["log", "info", "warn", "error", "debug"]) t.mock.method(console, m, (...a) => seen.push(a.join(" ")));
  const db = fakeD1(); const me = await addPerson(db); const key = await phone(db, me);
  db.prepare = () => { throw new Error("db 비밀"); };
  const r = await ask(db, "GET", "/api/inbox", { key });
  assert.equal(r.status, 500);
  assert.doesNotMatch(await r.text(), /비밀/);
  assert.equal(r.headers.get("access-control-allow-origin"), SITE);
  assert.deepEqual(seen, []);
});
