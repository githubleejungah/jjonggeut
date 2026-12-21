// wrangler(Cloudflare 명령 도구)를 부르는 작은 도우미
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BIN = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));

// capture: 결과를 읽어야 할 때. 아니면 화면에 그대로 보여 준다
export function wrangler(args, { capture = false } = {}) {
  const run = spawnSync(process.execPath, [BIN, ...args], {
    cwd: ROOT, encoding: "utf8", stdio: capture ? ["inherit", "pipe", "pipe"] : "inherit",
  });
  if (run.status !== 0) {
    if (capture) console.error(run.stderr || run.stdout);
    throw new Error(`명령이 실패했어요: wrangler ${args.slice(0, 3).join(" ")}`);
  }
  return run.stdout ?? "";
}

export function sql(command, where) {
  const out = wrangler(["d1", "execute", "jjonggeut-inbox", where, "--json", "--yes", "--command", command], { capture: true });
  return JSON.parse(out.slice(out.indexOf("["))).flatMap((r) => r.results ?? []);
}
