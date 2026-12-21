// 클로드용 열쇠 만들기(new), 바꾸기(rotate), 휴대폰 연결 번호 만들기(pair), 서버의 단어와 열쇠 모두 지우기(forget)
// 열쇠는 화면에 찍지 않고 바로 복사한다. 서버에는 지문만 보낸다
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { CODE_MINUTES, fingerprint, newCode, newKey } from "../src/keys.js";
import { sql } from "./wrangler.mjs";

const [what, ...flags] = process.argv.slice(2);
const where = flags.includes("--local") ? "--local" : "--remote";

function copy(text) {
  const [cmd, ...args] = { win32: ["clip"], darwin: ["pbcopy"] }[process.platform] ?? ["xclip", "-selection", "clipboard"];
  return spawnSync(cmd, args, { input: text }).status === 0;
}

function handOver(key) {
  if (flags.includes("--show")) { console.log(`\n${key}\n`); return; }
  if (!copy(key)) { console.log("복사하지 못했어요. npm run rekey -- --show 로 다시 만들면 화면에 보여 드려요."); return; }
  console.log("\n클로드용 열쇠를 복사해 뒀어요. 화면에는 보이지 않아요.");
  console.log("클로드의 커넥터 설정에 바로 붙여 넣고, 다른 곳에는 적지 마세요.");
}

const people = () => sql("SELECT id FROM people", where);
const claudeKey = async () => {
  const key = newKey("claude");
  return { key, hash: await fingerprint(key) };
};

if (what === "new") {
  if (people().length) throw new Error("이미 열쇠가 있어요. 새로 바꾸려면 npm run rekey");
  const { key, hash } = await claudeKey();
  const now = Date.now();
  sql(`INSERT INTO people (created_at) VALUES (${now}); INSERT INTO keys (hash, person_id, kind, created_at) SELECT '${hash}', MAX(id), 'claude', ${now} FROM people`, where);
  handOver(key);
} else if (what === "rotate") {
  const all = people();
  if (all.length !== 1) throw new Error(all.length ? "쓰는 사람이 여럿이라 바꾸지 않았어요" : "아직 열쇠가 없어요. npm run key");
  const { key, hash } = await claudeKey();
  sql(`DELETE FROM keys WHERE kind = 'claude'; INSERT INTO keys (hash, person_id, kind, created_at) VALUES ('${hash}', ${all[0].id}, 'claude', ${Date.now()})`, where);
  console.log("예전 열쇠는 이제 안 돼요.");
  handOver(key);
} else if (what === "pair") {
  const all = people();
  if (all.length !== 1) throw new Error(all.length ? "쓰는 사람이 여럿이라 만들지 않았어요" : "아직 열쇠가 없어요. npm run key");
  const code = newCode();
  // 때는 서버 시계로 정한다. 이 컴퓨터의 시계가 틀려도 10분이 지켜진다
  sql(`INSERT OR REPLACE INTO codes (hash, person_id, expires_at) VALUES ('${await fingerprint(code)}', ${all[0].id}, (unixepoch() + ${CODE_MINUTES * 60}) * 1000)`, where);
  console.log(`\n연결 번호: ${code.slice(0, 4)} ${code.slice(4)}\n`);
  console.log(`${CODE_MINUTES}분 안에 휴대폰의 쫑긋에 넣어 주세요 (정보 > 클로드 연결). 한 번만 쓸 수 있어요.`);
} else if (what === "forget") {
  if (!flags.includes("--yes")) {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question("서버의 단어와 열쇠를 모두 지울까요? 쫑긋에 담은 단어는 그대로 남아요. 지우려면 '지우기'를 입력하세요: ");
    ask.close();
    if (answer.trim() !== "지우기") { console.log("지우지 않았어요."); process.exit(0); }
  }
  sql("DELETE FROM inbox; DELETE FROM today; DELETE FROM codes; DELETE FROM keys; DELETE FROM people", where);
  console.log("모두 지웠어요. D1 복구 기능에는 7일 동안 남아요.");
} else {
  throw new Error("new, rotate, pair, forget 가운데 하나를 적어 주세요");
}
