// 열쇠: "jgc_"(클로드용) 또는 "jga_"(쫑긋용) + 무작위 32바이트. 서버에는 지문만 둔다
const SHAPE = /^jg([ca])_[A-Za-z0-9_-]{43}$/;
const KIND = { c: "claude", a: "app" };

export const newKey = (kind) => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `jg${kind[0]}_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
};

export const kindOf = (key) => KIND[SHAPE.exec(key)?.[1]] ?? null;

export async function fingerprint(key) {
  const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 열쇠는 머리글로만 받는다. 주소에 든 것은 보지 않는다
function keyFrom(request) {
  const auth = request.headers.get("authorization") ?? "";
  return (auth.replace(/^Bearer\s+/i, "") || (request.headers.get("x-api-key") ?? "")).trim();
}

// 맞는 열쇠면 사람 번호, 아니면 null (AC-47). 모양이 틀리면 데이터베이스를 보지 않는다
export async function personFor(request, db, kind) {
  const key = keyFrom(request);
  if (kindOf(key) !== kind) return null;
  const row = await db.prepare("SELECT person_id FROM keys WHERE hash = ? AND kind = ?")
    .bind(await fingerprint(key), kind).first();
  return row?.person_id ?? null;
}

// ----- 연결 번호 (AC-50) -----
// 헷갈리는 글자(0과 O, 1과 I와 L)를 뺀 31자에서 8자리. 10분 동안 한 번만 쓴다
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 8;
export const CODE_MINUTES = 10;

export function newCode() {
  let code = "";
  while (code.length < CODE_LENGTH) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < LETTERS.length * 8) code += LETTERS[n % LETTERS.length];     // 앞쪽 글자가 더 자주 나오지 않게 남는 수는 버린다
  }
  return code;
}

// 사람이 친 것을 고친다: 소문자, 빈칸, 줄표. 모양이 틀리면 null
export function tidyCode(text) {
  const code = typeof text === "string" ? text.toUpperCase().replace(/[\s-]/g, "") : "";
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

// 맞는 번호면 그 자리에서 지우고 쫑긋용 열쇠를 새로 준다. 예전 쫑긋용 열쇠는 안 된다 (기기 한 대, AC-46)
export async function pair(db, text, now = Date.now()) {
  const code = tidyCode(text);
  if (!code) return null;
  const row = await db.prepare("DELETE FROM codes WHERE hash = ? AND expires_at > ? RETURNING person_id")
    .bind(await fingerprint(code), now).first();
  if (!row) return null;
  const key = newKey("app");
  await db.batch([
    db.prepare("DELETE FROM keys WHERE person_id = ? AND kind = 'app'").bind(row.person_id),
    db.prepare("INSERT INTO keys (hash, person_id, kind, created_at) VALUES (?, ?, 'app', ?)").bind(await fingerprint(key), row.person_id, now),
  ]);
  return key;
}

// 연결 끊기: 그 사람의 단어, 번호, 열쇠를 모두 지운다 (AC-48)
export const forget = (db, personId) => db.batch([
  ...["inbox", "today", "codes", "keys"].map((table) => db.prepare(`DELETE FROM ${table} WHERE person_id = ?`).bind(personId)),
  db.prepare("DELETE FROM people WHERE id = ?").bind(personId),
]);
