// 오늘 단어: 쫑긋이 글자만 보내고(AC-43) 클로드가 묻는다(AC-44)
import { MAX_AT_ONCE, wordOf } from "./inbox.js";

const HOUR = 60 * 60 * 1000;
// 쫑긋의 하루는 한국 시간 새벽 4시에 바뀐다 (한국은 9시간 빠르다)
export const dayOf = (ms) => new Date(ms + (9 - 4) * HOUR).toISOString().slice(0, 10);

// 통째로 바꾼다. 모양이 틀리거나 20개를 넘으면 아무것도 바꾸지 않고 false
export async function setToday(db, personId, words, now = Date.now()) {
  if (!Array.isArray(words) || words.length > MAX_AT_ONCE) return false;
  const good = [...new Set(words.map(wordOf).filter(Boolean))];
  await db.prepare("INSERT OR REPLACE INTO today (person_id, words, sent_at) VALUES (?, ?, ?)")
    .bind(personId, JSON.stringify(good), now).run();
  return true;
}

// { words, day, daysAgo } 또는 보낸 적이 없으면 null
export async function getToday(db, personId, now = Date.now()) {
  const row = await db.prepare("SELECT words, sent_at FROM today WHERE person_id = ?").bind(personId).first();
  if (!row) return null;
  const day = dayOf(row.sent_at);
  return { words: JSON.parse(row.words), day, daysAgo: Math.round((Date.parse(dayOf(now)) - Date.parse(day)) / (24 * HOUR)) };
}
