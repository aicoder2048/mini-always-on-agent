// 小帮手：口味小结。同一种打分攒够 3 个新的，就让它看看是不是同一类，问你要不要记住。
// 代码负责数，大模型负责看是不是同一类，你负责点头。看过哪些、问过什么，记在 home/smalltalk-asked.md
import { appendFileSync, readFileSync } from "node:fs";
import { addTask, file, lines, oneLine, taskName, today } from "./files.ts";
import { chatted, lastRate } from "./hot.ts";

const ENOUGH = 3; // 攒够几个新的才看
const WAIT = 5_000; // 你停手 5 秒再看，按错了还来得及取消
const FROM = "打分";
const VERBS: Record<string, string> = { "👍": "👍 赞过的，都是我爱看的", "👎": "👎 踩过的，都是我不爱看的" }; // 说清楚，它有时会把“踩过”看反
let looked = 0; // 看到第几次打分了

// 每秒看一眼，不花钱。只在你刚打完分时问，那时你一定在
export function noticeTaste() {
  if (looked === lastRate.count || Date.now() - lastRate.at < WAIT) return;
  looked = lastRate.count;
  const seen = new Set(lines("smalltalk-asked.md").map((line) => line.slice("- 2026-12-30 ".length)));
  for (const mark of Object.keys(VERBS)) {
    const fresh = [...new Set(chatted().filter((topic) => topic.mark === mark).map(({ title }) => `${mark} ${title}`))].filter((line) => !seen.has(line));
    if (fresh.length < ENOUGH) continue;
    for (const line of fresh) keep(line);
    addTask(FROM, `口味小结 ${mark}`);
  }
}
const keep = (words: string) => appendFileSync(file("smalltalk-asked.md"), `- ${today()} ${words}\n`);

// 是口味小结，就返回要看哪一种打分
export const tasteMark = (task: string) => taskName(task).match(/^打分｜口味小结 (👍|👎)$/u)?.[1];
export function tastePrompt(mark: string) {
  const list = (all: string[]) => all.map((line) => `- ${line}`).join("\n") || "（还没有）";
  const parts: Record<string, string> = {
    verb: VERBS[mark],
    rated: list(chatted().filter((topic) => topic.mark === mark).slice(-10).map(({ title }) => title)),
    asked: list(lines("smalltalk-asked.md").flatMap((line) => line.split(" ❓ ")[1] ?? []).slice(-5)),
  };
  return readFileSync("four-corners/prompts/taste.user.md", "utf8").trim().replace(/\{\{(\w+)\}\}/g, (all, name) => parts[name] ?? all);
}
// 它真的问了，就把这句话记下来，同一类以后不再问
export function keepQuestion(messages: any[]) {
  const last = messages.findLast((message) => message.role === "assistant");
  const said = oneLine((last?.content ?? []).map((part: any) => part.text ?? "").join(" "));
  if (last?.stopReason !== "stop" || !said.includes("要我记住吗")) return false;
  keep(`❓ ${said}`);
  return true;
}
