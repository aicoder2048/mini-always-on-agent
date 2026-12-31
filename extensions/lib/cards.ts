// 小帮手：闹钟、收件箱、记忆这几张卡片，和它们浮窗里的内容。可以先跳过不看。
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type Card, COLORS, clip } from "./bento.ts";
import { MEMORY, chatMinutes, chatWaiting, clock, loadAlarms, howLong, memories, oneLine, taskName, tasks } from "./files.ts";
import { chatted, hotTopics, loadBoard } from "./hot.ts";

const countdown = (at: number) => `${Math.max(0, Math.ceil((at - Date.now()) / 1000))} 秒后`;
const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n") || "（没有）";

const SHOW = 3; // 约好的事最多列几件，免得看板太高
export function alarmCard(nextChat: number, tired: boolean): Card {
  const alarms = loadAlarms().sort((a, b) => a.at - b.at); // 先到的排前面
  const when = (at: number) => (tired && at <= Date.now() ? "歇着，等你说话" : countdown(at)); // 累了，过了点也不会响
  const chat = nextChat === Infinity ? "闲聊：关着" : `每 ${chatMinutes()} 分钟闲聊：${tired ? "歇着，等你说话" : countdown(nextChat)}`;
  const promises = alarms.slice(0, SHOW).map(({ at, what }) => `⏰ ${when(at)}：${clip(oneLine(what), 20)}`);
  if (alarms.length > SHOW) promises.push(`还有 ${alarms.length - SHOW} 件`);
  const body = [chat, ...(promises.length ? promises : ["约好的事：没有"])];
  const page = () => `## 定时闲聊\n\n${chat}\n\n改快慢：\`just timer 0.5\`，写在 \`home/timer.txt\`\n\n## 约好的事\n\n${list(
    alarms.map(({ at, what, topic }) => `**${clock(at)}**（${when(at)}）${oneLine(what)}${topic ? `，聊聊${topic}` : ""}`),
  )}`;
  return { title: "闹钟", file: "home/alarms.json", color: COLORS.timer, body: body.join("\n"), rows: body.length, page };
}

export function inboxCard(skipped: number): Card {
  const [waiting, doing, done] = [tasks(" "), tasks("~"), tasks("x")];
  const now = doing[0] ? `在做：${taskName(doing[0])}` : waiting[0] ? `下一件：${taskName(waiting[0])}` : "没有任务在等";
  const skip = skipped && chatWaiting() ? `闲聊已在排队，后来 ${skipped} 次跳过` : ""; // 不重复放，但要让人看得见
  const show = (group: string[]) => list(group.map((task) => task.replace(/^- \[.\] /, "").replace(/^(\d+:\d+:\d+)/, "**$1**")));
  const page = () => `## 🔄 在做 ${doing.length}\n\n${show(doing)}\n\n## ⏳ 等待 ${waiting.length}\n\n${show(waiting)}${skip && `\n\n${skip}`}\n\n## ✅ 做完 ${done.length}\n\n${show(done)}`;
  return { title: "收件箱", file: "home/inbox.md", color: COLORS.inbox, body: (width) => [`等待 ${waiting.length} · 在做 ${doing.length} · 做完 ${done.length}`, skip ? clip(now, width) : now, skip].join("\n"), rows: skip ? 3 : 2, page };
}

// 记忆真的装进系统提示词了，才算数。Pi 把它放在 <addendum> 里
export const loaded = (ctx: ExtensionContext) =>
  (ctx.getSystemPrompt().match(/<addendum>\n([\s\S]*)\n<\/addendum>/)?.[1] ?? "").split("\n").filter((line) => line.startsWith("- "));

export function memoryCard(ctx: ExtensionContext): Card {
  const inFile = memories();
  const known = loaded(ctx);
  const fresh = inFile.filter((line) => !known.includes(line)).length;
  const page = () => `## 记忆文件里有 ${inFile.length} 条\n\n${
    inFile.map((line) => (known.includes(line) ? line : `${line} 🆕`)).join("\n") || "（还是空的）"
  }\n\n---\n\n开机装进了 ${known.length} 条。${fresh ? "🆕 是还没装进去的，输入 `/reload` 就装进去。" : ""}`;
  return { title: "Memory 记忆", file: MEMORY.replace("four-corners/", ""), color: COLORS.memory, body: `文件里 ${inFile.length} 条 · 开机装进 ${known.length} 条`, page };
}

// v4：/aoa:hot-topics 的浮窗。热榜拿到了几条，哪个没拿到，聊过哪些。卡片和闲聊合在一起，见 smalltalk.ts
export function hotCard(): Card {
  const { triedAt, sources } = loadBoard();
  const failed = Object.keys(sources).filter((name) => !sources[name].ok);
  const count = hotTopics().flat().length;
  const past = chatted();
  const age = triedAt ? `${howLong(Date.now() - triedAt)}前看的` : "正在拿热榜";
  const news = [`${count} 条热门`, age, failed.length ? `没拿到：${failed.join("、")}` : ""].filter(Boolean).join(" · ");
  const page = () => `${news}\n\n## 聊过的 ${past.length} 条\n\n${list(past.slice(-20).reverse().map(({ day, style, title, mark }) => `**${day}** ${style}：${title} ${mark}`.trim()))}\n\n${Object.entries(sources)
    .map(([name, { ok, topics }]) => `## ${name}${ok ? "" : "（这次没拿到，下面是上次的）"}\n\n${list(topics.map(({ title }) => title))}`).join("\n\n")}`;
  return { title: "热门话题", file: "home/hot.json", color: COLORS.hot, body: "", page };
}

// 空着的一格，留给学生
export const reservedCard = (): Card => ({
  title: "RESERVED", file: "", color: COLORS.reserved, body: "空着，留给你来设计",
  page: () => "## 这一格留给你\n\n1. 打开 `extensions/v3.ts`，找到 `cards`。\n2. 把 `reserved` 换成你起的名字，它就是新命令。\n3. 照着 `extensions/lib/cards.ts` 里的 `reservedCard` 写一张自己的卡片。\n4. 输入 `/reload`，看看你的卡片。",
});
