import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import { KEEP_MS, MINE_EVERY_MS, MAX_IN_BOX, saveWords } from "../src/inbox.js";
import { setToday } from "../src/today.js";
import { addPerson, call, connect, fakeD1, rows, URL_MCP } from "./helper.js";

const PACKED = { word: "packed", ipa: "/pækt/", ko: "꽉 찬", en: "The subway is packed today.", en_ko: "오늘 지하철이 꽉 찼어요." };
const save = (client, words) => client.callTool({ name: "save_words", arguments: { words } });
const textOf = (r) => r.content.map((c) => c.text).join("\n");
const rpc = (key, body) => ({ method: "POST", body: JSON.stringify(body),
  headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" } });
const LIST = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };

test("AC-35: 클로드가 저장하면 다섯 칸이 우편함에 담긴다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name), ["save_words", "get_today_words"]);
  assert.deepEqual(tools[0].inputSchema.properties.words.items.required.sort(), ["ko", "word"]);
  const r = await save(client, [PACKED]);
  assert.match(textOf(r), /1개 저장함: packed/);
  const [row] = rows(db);
  assert.deepEqual({ word: row.word, ipa: row.ipa, ko: row.ko, en: row.en, en_ko: row.en_ko }, PACKED);
  assert.equal(row.person_id, me.id);
});

test("AC-62~64: 클로드에게 표현 채우기 순서를 알려 준다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  const guide = client.getInstructions();
  for (const must of ["[내 말]", "[자주 쓰는 표현]", "지어내지 않는다", "많아도 50개", "고르기 전에는 하나도 저장하지 않는다", "회사 이름"]) {
    assert.ok(guide.includes(must), must);
  }
  const { tools } = await client.listTools();
  assert.match(tools.find((t) => t.name === "save_words").description, /고른 것만 저장/);
});

test("2025년 방식으로 말하는 클라이언트도 된다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  for (const v of ["2025-03-26", "2025-06-18", "2025-11-25"]) {
    const init = await call(db, rpc(me.key, { jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: v, capabilities: {}, clientInfo: { name: "c", version: "1" } } }));
    assert.equal(init.status, 200, v);
    assert.match(await init.text(), new RegExp(v));
    const r = await call(db, rpc(me.key, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "save_words", arguments: { words: [PACKED] } } }));
    assert.match(await r.text(), /1개 저장함/);
  }
});

test("AC-36: 단어나 뜻이 빠진 것은 담지 않고 이유를 알려 준다. 나머지는 담는다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  const r = await save(client, [{ word: "late", ko: " " }, { word: "", ko: "뜻" }, { word: "한글", ko: "뜻" }, { word: "a".repeat(81), ko: "뜻" }, PACKED]);
  assert.match(textOf(r), /late \(뜻 칸이 비었음\)/);
  assert.match(textOf(r), /단어 칸이 비었음/);
  assert.match(textOf(r), /영어가 없음/);
  assert.match(textOf(r), /80자를 넘음/);
  assert.deepEqual(rows(db).map((x) => x.word), ["packed"]);
  const missing = await save(client, [{ word: "late" }]).catch((e) => ({ isError: true, content: [{ text: e.message }] }));
  assert.equal(missing.isError, true);
  assert.match(textOf(missing), /뜻 칸이 비었음/);
  assert.equal(rows(db).length, 1);
});

test("AC-47: 열쇠가 없거나 틀리거나 쫑긋용이면 0건", async () => {
  const db = fakeD1(); const me = await addPerson(db); const app = await addPerson(db, "app");
  const body = { ...LIST, method: "tools/call", params: { name: "save_words", arguments: { words: [PACKED] } } };
  const wrong = me.key.slice(0, -2) + (me.key.endsWith("AA") ? "BB" : "AA");
  for (const key of ["", "x", wrong, app.key, `${me.key}x`, "jgc_' OR 1=1 --", me.key.toUpperCase()]) {
    const r = await call(db, rpc(key, body));
    assert.equal(r.status, 401, key);
  }
  assert.equal((await call(db, { method: "POST", body: "{}" })).status, 401);
  assert.equal((await call(db, { ...rpc("", body) }, `${URL_MCP}?key=${me.key}&authorization=${me.key}`)).status, 401);   // 주소에 든 열쇠는 안 본다
  assert.equal(rows(db).length, 0);
});

test("모양이 틀린 열쇠는 데이터베이스를 보지 않고 거절한다", async () => {
  const db = fakeD1();
  await call(db, rpc("garbage", LIST));
  assert.equal(db.reads, 0);
});

test("열쇠를 Bearer 없이, 또는 x-api-key로 보내도 된다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  for (const name of ["authorization", "x-api-key"]) {
    const init = rpc("", LIST); delete init.headers.authorization; init.headers[name] = me.key;
    assert.equal((await call(db, init)).status, 200, name);
  }
});

test("사람이 다르면 우편함도 다르다", async () => {
  const db = fakeD1(); const a = await addPerson(db), b = await addPerson(db);
  await save(await connect(db, a.key), [PACKED]);
  await save(await connect(db, b.key), [{ ...PACKED, en: "B의 예문 packed" }]);
  assert.deepEqual(rows(db).map((r) => r.person_id), [a.id, b.id]);
  assert.equal(rows(db)[0].en, PACKED.en);
});

test("같은 단어가 다시 오면 한 줄만 두고 새 번호를 준다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  await save(client, [PACKED]); const old = rows(db)[0].id;
  await save(client, [{ ...PACKED, word: " PACKED ", en: "A packed bus." }]);
  assert.equal(rows(db).length, 1);
  assert.equal(rows(db)[0].en, "A packed bus.");
  assert.ok(rows(db)[0].id > old);
  db.raw.prepare("DELETE FROM inbox WHERE id = ?").run(old);        // 늦게 온 '받았음'
  assert.equal(rows(db).length, 1);
});

test("AC-51: 한 번에 20개, 우편함 500개, 요청 64KB를 넘으면 0건", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  const many = (n, p = "w") => Array.from({ length: n }, (_, i) => ({ word: `${p}${i}`, ko: "뜻" }));
  const over = await save(client, many(21)).catch(() => ({ isError: true }));
  assert.equal(over.isError, true);
  assert.equal(rows(db).length, 0);
  for (let i = 0; i < MAX_IN_BOX / 20; i++) await saveWords(db, me.id, many(20, `p${i}x`));
  assert.equal(rows(db).length, MAX_IN_BOX);
  const full = await save(client, [PACKED]);
  assert.equal(full.isError, true);
  assert.match(textOf(full), /가득/);
  assert.equal(rows(db).length, MAX_IN_BOX);
  const big = await call(db, rpc(me.key, { ...LIST, params: { pad: "x".repeat(70 * 1024) } }));
  assert.equal(big.status, 413);
});

test("SQL이나 HTML이 들어와도 글자로만 담긴다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const evil = "a'); DROP TABLE inbox;--", html = "<img src=x onerror=alert(1)>";
  await save(await connect(db, me.key), [{ word: evil, ko: html, en: "줄\n바꿈\u0000\u202e 글" }]);
  const [row] = rows(db);
  assert.equal(row.word, evil); assert.equal(row.ko, html); assert.equal(row.en, "줄 바꿈 글");
});

test("AC-40: 30일 지난 단어만 예약 작업이 지운다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  await saveWords(db, me.id, [{ word: "old", ko: "뜻" }], Date.now() - KEEP_MS - 1000);
  await saveWords(db, me.id, [{ word: "new", ko: "뜻" }], Date.now() - KEEP_MS + 60_000);
  await worker.scheduled({}, { DB: db });
  assert.deepEqual(rows(db).map((r) => r.word), ["new"]);
});

test("AC-52: 잘된 때도, 잘못된 때도 작동 기록에 아무것도 남기지 않는다", async (t) => {
  const seen = [];
  for (const m of ["log", "info", "warn", "error", "debug"]) t.mock.method(console, m, (...a) => seen.push(a.join(" ")));
  const db = fakeD1(); const me = await addPerson(db);
  await save(await connect(db, me.key), [PACKED]);
  await call(db, { ...rpc(me.key, {}), body: "{packed" });
  await call(db, rpc("bad", LIST));
  db.batch = async () => { throw new Error("packed 저장 실패"); };
  const r = await save(await connect(db, me.key), [PACKED]).catch((e) => ({ content: [{ text: e.message }] }));
  assert.doesNotMatch(textOf(r), /packed/);                          // 안쪽 오류 글을 밖으로 보내지 않는다
  db.prepare = () => { throw new Error("db 비밀"); };
  const broken = await call(db, rpc(me.key, LIST));
  assert.equal(broken.status, 500);
  assert.doesNotMatch(await broken.text(), /비밀/);
  assert.deepEqual(seen, []);
});

test("설정: 작동 기록과 버전별 공개 주소가 꺼져 있다", () => {
  const raw = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const c = JSON.parse(raw);
  assert.equal(c.observability.enabled, false);
  assert.equal(c.observability.logs.enabled, false);
  assert.equal(c.preview_urls, false);
  assert.equal(c.triggers.crons.length, 1);
});

test("정한 주소 말고는 없는 주소다", async () => {
  for (const p of ["/", "/api", "/api/today/", "/api/inbox/", "/.well-known/oauth-authorization-server"]) {
    assert.equal((await call(fakeD1(), {}, `https://inbox.test${p}`)).status, 404);
  }
});

test("새 약속(2026-07-28)으로 먼저 말을 거는 공식 클라이언트도 예전 약속으로 이어진다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key, { versionNegotiation: { mode: "auto" } });
  await save(client, [PACKED]);
  assert.equal(rows(db).length, 1);
});

test("모양이 이상한 요청에도 무너지지 않고, 아무것도 담지 않는다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const status = async (body, extra = {}) => (await call(db, { ...rpc(me.key, {}), body, ...extra })).status;
  assert.equal(await status("{"), 400);
  assert.equal(await status("null"), 400);
  assert.equal(await status("[]"), 400);
  assert.equal(await status('{"jsonrpc":"2.0","method":"notifications/initialized"}'), 202);
  const tool = async (args, name = "save_words") =>
    (await (await call(db, rpc(me.key, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }))).json());
  for (const a of [undefined, null, {}, { words: "packed" }, { words: [] }, { words: [null] }, { words: [{ word: { a: 1 }, ko: 5 }] }]) {
    assert.equal((await tool(a)).result.isError, true, JSON.stringify(a));
  }
  assert.equal((await tool({}, "drop_all")).error.code, -32602);
  for (const method of ["GET", "DELETE", "PUT"]) {
    assert.equal((await call(db, { method, headers: { authorization: `Bearer ${me.key}` } })).status, 405);
  }
  // 크기를 속이고 나눠 보내도 64KB에서 끊는다
  let sent = 0;
  const endless = new ReadableStream({ pull(c) { sent += 1; if (sent > 100) c.close(); else c.enqueue(new Uint8Array(16 * 1024)); } });
  assert.equal(await status(endless, { duplex: "half" }), 413);
  assert.ok(sent < 10);
  assert.equal(rows(db).length, 0);
});

test("암호화하지 않는 http로 오면 맞는 열쇠여도 받지 않는다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  assert.equal((await call(db, rpc(me.key, LIST), URL_MCP.replace("https", "http"))).status, 403);
  assert.equal(db.reads, 0);
});

const DAY_MS = 24 * 60 * 60 * 1000;
const some = (n, p) => Array.from({ length: n }, (_, i) => ({ word: `${p}${i}`, ko: "뜻" }));

test("AC-80, AC-81: 자동 채우기는 묻지 않고 40개까지 담고, 자동이라고 표시한다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  await setToday(db, me.id, ["late"]);
  const { tools } = await client.listTools();
  assert.equal(tools[0].inputSchema.properties.auto.type, "boolean");
  assert.ok(!tools[0].inputSchema.required.includes("auto"));
  assert.match(client.getInstructions(), /자동 채우기'일 때만 5번을 건너뛴다/);
  const fill = (words) => client.callTool({ name: "save_words", arguments: { words, auto: true } });
  await save(client, [PACKED]);
  assert.match(textOf(await fill([...some(19, "a"), { ...PACKED, ko: "붐비는" }])), /19개 저장함.*\n저장 안 함: packed \(우편함에 이미 있음\)/);
  assert.equal(rows(db).find((r) => r.word === "packed").ko, PACKED.ko);          // 직접 저장한 것을 덮어쓰지 않는다
  await fill(some(20, "b"));
  const last = await fill(some(20, "c"));
  assert.match(textOf(last), /1개 저장함: c0/);
  assert.match(textOf(last), /한 번에 40개까지/);
  assert.equal((await fill(some(3, "d"))).isError, true);
  assert.deepEqual([0, 1].map((a) => rows(db).filter((r) => r.auto === a).length), [1, 40]);
  await save(client, [{ word: "a0", ko: "새 뜻" }]);                              // 직접 저장하면 자동 표시가 없어진다
  assert.equal(rows(db).find((r) => r.word === "a0").auto, 0);
});

test("AC-82: 쫑긋을 연 지 7일이 지났거나 연 적이 없으면 자동 채우기는 0개, 직접 저장은 된다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const now = Date.now();
  assert.match((await saveWords(db, me.id, [PACKED], now, "auto")).error, /쉬어요/);
  await setToday(db, me.id, [], now - 7 * DAY_MS);
  assert.match((await saveWords(db, me.id, [PACKED], now, "auto")).error, /쉬어요/);
  assert.equal(rows(db).length, 0);
  await setToday(db, me.id, [], now - 7 * DAY_MS + 1000);
  assert.deepEqual((await saveWords(db, me.id, [PACKED], now, "auto")).saved, ["packed"]);
  const other = await addPerson(db);
  assert.deepEqual((await saveWords(db, other.id, [PACKED], now)).saved, ["packed"]);
});

test("AC-86, AC-87: 대화할 때 [내 말]을 7일에 한 번, 10개까지 담는다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const client = await connect(db, me.key);
  const today = async () => textOf(await client.callTool({ name: "get_today_words", arguments: {} }));
  const mine = (words) => client.callTool({ name: "save_words", arguments: { words, mine: true } });
  assert.doesNotMatch(await today(), /아직 0개/);                                 // 쫑긋을 연 적이 없으면 채우라고 하지 않는다
  assert.match(textOf(await mine(some(1, "x"))), /쉬어요/);
  await setToday(db, me.id, ["late"]);
  assert.match(await today(), /이번 주 \[내 말\]은 아직 0개/);
  assert.match(textOf(await save(client, [PACKED])), /1개 저장함: packed[^]*아직 0개/);
  for (const p of ["a", "b"]) await client.callTool({ name: "save_words", arguments: { words: some(20, p), auto: true } });
  const r = textOf(await mine([PACKED, ...some(12, "m")]));                       // 자동으로 온 40개가 차 있어도 [내 말]은 들어간다
  assert.match(r, /10개 저장함: m0/);
  assert.match(r, /m10 \(한 번에 10개까지\)/);
  assert.doesNotMatch(r, /아직 0개/);
  assert.equal(rows(db).filter((x) => x.word.startsWith("m") && x.auto === 1).length, 10);
  assert.doesNotMatch(await today(), /아직 0개/);
  assert.match(textOf(await mine(some(3, "n"))), /이미 채웠어요/);
  const now = Date.now();
  assert.equal((await saveWords(db, me.id, some(1, "n"), now + MINE_EVERY_MS - 60_000, "mine")).saved.length, 0);
  await setToday(db, me.id, ["late"], now + MINE_EVERY_MS);
  assert.deepEqual((await saveWords(db, me.id, some(1, "n"), now + MINE_EVERY_MS + 60_000, "mine")).saved, ["n0"]);
});

test("AC-83, AC-86: [내 말] 채우기 설명에 묻지 않기, 지어내지 않기, 회사 일 빼기가 있다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  const { tools } = await (await connect(db, me.key)).listTools();
  const { description } = tools[0].inputSchema.properties.mine;
  for (const must of ["최대 10개", "묻지 않는다", "지어내지 않는다", "회사 이름", "회사 안의 일", "검색할 수 없으면 하지 않는다"]) assert.ok(description.includes(must), must);
});

test("[내 말]을 물어보지 못해도 저장과 오늘 단어는 그대로 된다", async () => {
  const db = fakeD1(); const me = await addPerson(db);
  await setToday(db, me.id, ["late"]);
  const client = await connect(db, me.key);
  db.raw.exec("ALTER TABLE people DROP COLUMN mine_at");
  assert.match(textOf(await save(client, [PACKED])), /1개 저장함: packed$/);
  assert.match(textOf(await client.callTool({ name: "get_today_words", arguments: {} })), /- late$/);
});
