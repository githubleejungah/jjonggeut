// 우편함 규칙. 쫑긋이 받을 때까지만 단어를 둔다
export const MAX_AT_ONCE = 20;
export const MAX_IN_BOX = 500;
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
// 매주 자동 채우기 (AC-80, AC-82)
export const AUTO_MAX = 40;
export const AUTO_REST_MS = 7 * 24 * 60 * 60 * 1000;
// 대화할 때 [내 말] 채우기 (AC-86, AC-87)
export const MINE_MAX = 10;
export const MINE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

const FIELDS = [
  { name: "word", label: "단어", max: 80, must: true },
  { name: "ipa", label: "발음 기호", max: 80 },
  { name: "ko", label: "뜻", max: 120, must: true },
  { name: "en", label: "예문", max: 300 },
  { name: "en_ko", label: "예문 뜻", max: 300 },
];

// 줄바꿈과 보이지 않는 글자를 빈칸으로 바꾸고 하나로 줄인다
const tidy = (s) => (typeof s === "string" ? s : "").normalize("NFC").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
const WORD_MAX = FIELDS[0].max;
const hasEnglish = (word) => /[A-Za-z]/.test(word);
// 단어 글자 하나만 볼 때 (오늘 단어). 담을 수 없는 것이면 null
export function wordOf(text) {
  const word = tidy(text);
  return hasEnglish(word) && word.length <= WORD_MAX ? word : null;
}
// 쫑긋의 Review.normalizeWord와 같은 규칙: 같은 단어인지 볼 때만 쓴다
const keyOf = (word) => word.replace(/[\u2018\u2019]/g, "'").toLowerCase();

export function check(item) {
  const row = Object.fromEntries(FIELDS.map((f) => [f.name, tidy(item?.[f.name])]));
  const problems = FIELDS.flatMap((f) => {
    if (f.must && !row[f.name]) return [`${f.label} 칸이 비었음`];
    return row[f.name].length > f.max ? [`${f.label} 칸이 ${f.max}자를 넘음`] : [];
  });
  if (row.word && !hasEnglish(row.word)) problems.push("단어 칸에 영어가 없음");
  return { row, problems };
}

// 쫑긋을 7일 안에 열었는지(open)와 [내 말]을 채울 때가 됐는지(mine)
export async function fillState(db, personId, now = Date.now()) {
  const row = await db.prepare("SELECT p.mine_at, t.sent_at FROM people p LEFT JOIN today t ON t.person_id = p.id WHERE p.id = ?")
    .bind(personId).first();
  const open = row?.sent_at != null && now - row.sent_at < AUTO_REST_MS;
  return { open, mine: open && (row.mine_at == null || now - row.mine_at >= MINE_EVERY_MS) };
}

// 담을 수 있는 것만 담고, 못 담은 것은 이유를 돌려준다 (AC-35, AC-36, AC-51)
// kind가 "auto"나 "mine"이면 고르기 없이 온 것이다. 쫑긋이 글자만 같아도 거르게 둘 다 auto로 표시한다 (AC-85)
//   mine: 대화할 때 [내 말] 채우기. 7일에 한 번, 10개까지. 우편함에 자동으로 온 것이 차 있어도 담는다 ([내 말]이 먼저다)
// auto: 매주 자동 채우기. 직접 저장한 단어를 덮어쓰지 않고, 40개까지만, 쫑긋을 7일 안에 열었을 때만 담는다
export async function saveWords(db, personId, items, now = Date.now(), kind = "") {
  if (items.length > MAX_AT_ONCE) return { saved: [], refused: [], error: `한 번에 ${MAX_AT_ONCE}개까지 담을 수 있어요. 나눠서 보내 주세요.` };
  const checked = items.map(check);
  const good = new Map(checked.filter((c) => !c.problems.length).map((c) => [keyOf(c.row.word), c.row]));
  const refused = checked.filter((c) => c.problems.length).map((c) => ({ word: c.row.word, problems: c.problems }));
  if (!good.size) return { saved: [], refused };

  const auto = kind === "auto" || kind === "mine";
  if (auto) {
    const can = await fillState(db, personId, now);
    if (!can.open) {
      return { saved: [], refused: [], error: "쫑긋을 연 지 7일이 지나서 이번 주 자동 채우기는 쉬어요. 다시 시도하지 말고 여기서 끝내 주세요." };
    }
    if (kind === "mine" && !can.mine) {
      return { saved: [], refused: [], error: "[내 말]은 최근 7일 안에 이미 채웠어요. 다시 시도하지 말고 하던 대화를 이어 가 주세요." };
    }
    const { results } = await db.prepare("SELECT word_key, auto FROM inbox WHERE person_id = ?").bind(personId).all();
    for (const { word_key: key } of results) {
      if (good.has(key)) { refused.push({ word: good.get(key).word, problems: ["우편함에 이미 있음"] }); good.delete(key); }
    }
    const max = kind === "mine" ? MINE_MAX : AUTO_MAX;
    const room = kind === "mine" ? MINE_MAX : AUTO_MAX - results.filter((r) => r.auto).length;
    for (const key of [...good.keys()].slice(Math.max(room, 0))) {
      refused.push({ word: good.get(key).word, problems: [`한 번에 ${max}개까지`] }); good.delete(key);
    }
    if (!good.size) return { saved: [], refused };
  }

  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM inbox WHERE person_id = ?").bind(personId).first();
  if (n + good.size > MAX_IN_BOX) return { saved: [], refused: [], error: "우편함이 가득 찼어요. 쫑긋을 한 번 열면 비워져요." };

  // 같은 단어가 다시 오면 새 번호로 바꿔 넣는다. 쫑긋이 예전 번호를 지워도 새 예문은 남는다
  const put = db.prepare("INSERT OR REPLACE INTO inbox (person_id, word_key, word, ipa, ko, en, en_ko, created_at, auto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  await db.batch([
    ...[...good].map(([key, r]) => put.bind(personId, key, r.word, r.ipa, r.ko, r.en, r.en_ko, now, auto ? 1 : 0)),
    ...(kind === "mine" ? [db.prepare("UPDATE people SET mine_at = ? WHERE id = ?").bind(now, personId)] : []),
  ]);
  return { saved: [...good.values()].map((r) => r.word), refused };
}

// 쫑긋이 받아 간다. 지우는 것은 쫑긋이 기기에 담은 것을 확인한 뒤다
export const PAGE = 100;
export async function waiting(db, personId) {
  const { results } = await db.prepare("SELECT id, word, ipa, ko, en, en_ko, auto FROM inbox WHERE person_id = ? ORDER BY id LIMIT ?")
    .bind(personId, PAGE).all();
  return results;
}

// 받았다고 한 번호만 지운다 (AC-39). 다른 사람의 번호를 보내도 지워지지 않는다. 모양이 틀리면 false
export async function received(db, personId, ids) {
  if (!Array.isArray(ids) || ids.length > PAGE || !ids.every(Number.isSafeInteger)) return false;
  await db.prepare("DELETE FROM inbox WHERE person_id = ? AND id IN (SELECT value FROM json_each(?))").bind(personId, JSON.stringify(ids)).run();
  return true;
}

// 30일 동안 받아 가지 않은 단어(AC-40), 30일 동안 안 바뀐 오늘 단어, 때가 지난 연결 번호를 지운다
export const purge = (db, now = Date.now()) => db.batch([
  db.prepare("DELETE FROM inbox WHERE created_at < ?").bind(now - KEEP_MS),
  db.prepare("DELETE FROM today WHERE sent_at < ?").bind(now - KEEP_MS),
  db.prepare("DELETE FROM codes WHERE expires_at < ?").bind(now),
]);
