// Cloudflare D1 흉내: Node에 든 SQLite로 진짜 SQL을 돌린다
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import worker from "../src/index.js";
import { fingerprint, newKey } from "../src/keys.js";

export const URL_MCP = "https://inbox.test/mcp";

export function fakeD1() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) raw.exec(readFileSync(new URL(f, dir), "utf8"));
  const db = { raw, reads: 0, prepare: (text) => ({ bind: (...args) => ({
    first: async () => { db.reads += 1; return raw.prepare(text).get(...args) ?? null; },
    all: async () => { db.reads += 1; return { results: raw.prepare(text).all(...args) }; },
    run: async () => raw.prepare(text).run(...args),
  }) }),
  async batch(list) {
    raw.exec("BEGIN");
    try { const out = []; for (const s of list) out.push(await s.run()); raw.exec("COMMIT"); return out; }
    catch (e) { raw.exec("ROLLBACK"); throw e; }
  } };
  return db;
}

export async function addPerson(db, kind = "claude") {
  const key = newKey(kind);
  const id = Number(db.raw.prepare("INSERT INTO people (created_at) VALUES (0)").run().lastInsertRowid);
  db.raw.prepare("INSERT INTO keys VALUES (?, ?, ?, 0)").run(await fingerprint(key), id, kind);
  return { key, id };
}

export const call = (db, init, url = URL_MCP) => worker.fetch(new Request(url, init), { DB: db });
export const rows = (db) => db.raw.prepare("SELECT * FROM inbox ORDER BY id").all();

// 클로드 자리에 공식 클라이언트를 세운다
export async function connect(db, key, options = {}) {
  const client = new Client({ name: "test", version: "1" }, options);
  await client.connect(new StreamableHTTPClientTransport(new URL(URL_MCP), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
    fetch: (url, init) => worker.fetch(new Request(url, init), { DB: db }),
  }));
  return client;
}
