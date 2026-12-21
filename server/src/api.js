// 쫑긋이 부르는 주소. 쫑긋용 열쇠로만 열리고, 연결 번호를 바꾸는 /api/pair만 열쇠 없이 받는다
import { readBody } from "./body.js";
import { received, waiting } from "./inbox.js";
import { forget, pair, personFor } from "./keys.js";
import { setToday } from "./today.js";

const APP = "https://githubleejungah.github.io";
const LOCAL = ["http://127.0.0.1:8010", "http://localhost:8010"];       // 이 컴퓨터에서 시험할 때만
export const isLocal = (url) => ["localhost", "127.0.0.1"].includes(url.hostname);

const ROUTES = { "/api/pair": "POST", "/api/inbox": "GET", "/api/inbox/ack": "POST", "/api/today": "PUT", "/api/me": "DELETE" };
export const isApi = (path) => Object.hasOwn(ROUTES, path);

export async function api(request, db) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const known = origin === APP || (isLocal(url) && LOCAL.includes(origin));
  // 쫑긋 화면만 답을 읽을 수 있게 한다. 오류일 때도 붙여야 쫑긋이 '끊김'과 '인터넷 안 됨'을 가린다
  const headers = { "cache-control": "no-store", vary: "origin", ...(known && { "access-control-allow-origin": origin }) };
  const answer = (status, body) => Response.json(body, { status, headers });

  if (origin && !known) return answer(403, { error: "쫑긋에서만 부를 수 있어요" });
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...headers, "access-control-allow-methods": "GET, POST, PUT, DELETE",
      "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "86400" } });
  }
  if (request.method !== ROUTES[url.pathname]) return answer(405, { error: "부르는 방법이 달라요" });

  try {
    const isPair = url.pathname === "/api/pair";
    const personId = isPair ? null : await personFor(request, db, "app");
    if (!isPair && personId === null) return answer(401, { error: "열쇠가 맞지 않아요" });
    if (request.method === "GET") return answer(200, { words: await waiting(db, personId) });
    if (request.method === "DELETE") { await forget(db, personId); return answer(200, { ok: true }); }

    const body = await readBody(request);
    if (body === null) return answer(413, { error: "요청이 너무 커요" });
    let data;
    try { data = JSON.parse(body); } catch { return answer(400, { error: "읽을 수 없는 요청이에요" }); }
    if (isPair) {
      const key = await pair(db, data?.code);
      return key ? answer(200, { key }) : answer(401, { error: "번호가 맞지 않거나 시간이 지났어요" });
    }
    if (url.pathname === "/api/today") {
      return (await setToday(db, personId, data?.words)) ? answer(200, { ok: true }) : answer(400, { error: "단어 목록이 아니에요" });
    }
    return (await received(db, personId, data?.ids)) ? answer(200, { ok: true }) : answer(400, { error: "번호 목록이 아니에요" });
  } catch {
    return answer(500, { error: "잠시 뒤에 다시 해 주세요" });          // 오류 내용은 밖으로 보내지 않는다
  }
}
