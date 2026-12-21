// 처음 한 번: 데이터베이스 만들기 → 표 만들기 → 서버 올리기. 다시 돌려도 있는 것을 또 만들지 않는다
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, wrangler } from "./wrangler.mjs";

const file = join(ROOT, "wrangler.jsonc");
const config = readFileSync(file, "utf8");
if (config.includes('"database_id": "local"')) {
  console.log("1. 데이터베이스를 만들어요");
  const list = JSON.parse(wrangler(["d1", "list", "--json"], { capture: true }));
  let id = list.find((d) => d.name === "jjonggeut-inbox")?.uuid;
  if (!id) {
    const out = wrangler(["d1", "create", "jjonggeut-inbox", "--location", "apac"], { capture: true });
    id = out.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/)?.[0];
  }
  if (!id) throw new Error("데이터베이스 번호를 찾지 못했어요");
  writeFileSync(file, config.replace('"database_id": "local"', `"database_id": "${id}"`));
}
console.log("2. 표를 만들어요");
wrangler(["d1", "migrations", "apply", "jjonggeut-inbox", "--remote"]);
console.log("3. 서버를 올려요");
wrangler(["deploy"]);
console.log("\n다 됐어요. 위에 나온 https://…workers.dev 주소 뒤에 /mcp 를 붙인 것이 클로드에 넣을 주소예요.");
