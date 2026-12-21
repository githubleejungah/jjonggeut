// 쫑긋 우편함 서버. /mcp는 클로드가, /api/는 쫑긋이 부른다. 설계는 docs/architecture.md 8절
import { api, isApi, isLocal } from "./api.js";
import { personFor } from "./keys.js";
import { purge } from "./inbox.js";
import { mcp } from "./mcp.js";

const json = (status, error) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== "https:" && !isLocal(url)) return json(403, "https로만 받아요");   // 열쇠가 암호화되지 않은 길로 다니지 않게
    if (isApi(url.pathname)) return api(request, env.DB);
    if (url.pathname !== "/mcp") return json(404, "없는 주소예요");
    try {
      const personId = await personFor(request, env.DB, "claude");
      if (personId === null) return json(401, "열쇠가 맞지 않아요");
      return await mcp(request, { db: env.DB, personId });
    } catch {
      return json(500, "잠시 뒤에 다시 해 주세요");     // 오류 내용은 밖으로 보내지 않는다
    }
  },
  async scheduled(_event, env) { await purge(env.DB); },
};
