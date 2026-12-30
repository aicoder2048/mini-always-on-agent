// 小帮手：读写文件，各个工具和各个版本共用。可以先跳过不看。
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

export const NAME = readFileSync("four-corners/prompts/persona.system.md", "utf8").match(/「(.+?)」/)?.[1] ?? "阿灯";

// 把一句话包装成工具结果
export function reply(text: string, details = {}) {
  return { content: [{ type: "text" as const, text }], details }; // details 只给代码用，大模型看不到
}

// ── 读写文件的小帮手 ────────────────────────────
export type Alarm = { at: number; what: string; topic?: string; asked?: boolean }; // topic 只有闲聊才有；asked 是你约的，不是它自己约的
export const MEMORY = "four-corners/context/memory.md"; // 记忆属于上下文
export const file = (name: string) => `home/${name}`; // 其他东西都放在 home/
export const openHome = () => mkdirSync("home", { recursive: true });
export const memories = () => (existsSync(MEMORY) ? readFileSync(MEMORY, "utf8") : "").split("\n").filter((line) => line.startsWith("- "));
export const read = (name: string) => (existsSync(file(name)) ? readFileSync(file(name), "utf8") : "");
export const loadAlarms = (): Alarm[] => JSON.parse(read("alarms.json") || "[]");
export const saveAlarms = (alarms: Alarm[]) => writeFileSync(file("alarms.json"), JSON.stringify(alarms, null, 2));
export const clock = (time: number) => new Date(time).toLocaleTimeString("zh-CN");
export const today = () => new Date().toLocaleDateString("sv-SE"); // 2026-12-30，瑞典就是这么写日期的
export const howLong = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} 秒` : `${Math.round(ms / 60_000)} 分钟`);
export const late = (at: number) =>
  Date.now() - at > 30_000 ? `（原定 ${clock(at)}，晚了 ${howLong(Date.now() - at)}）` : "";
// ── 闲聊：把主题填进模板的 {{topic}}。用到才读文件，改完马上有用 ──
const SMALLTALK = "four-corners/prompts/smalltalk.user.md";
const TOPICS = "four-corners/prompts/topics.txt";
export const CURIOUS = "一个你好奇的问题"; // 没有主题时用它
export const smalltalk = (topic: string) =>
  oneLine(readFileSync(SMALLTALK, "utf8").replaceAll("{{topic}}", () => topic.trim() || CURIOUS));
export const howTo = ({ topic }: Alarm) => (topic === undefined ? "" : `。${smalltalk(topic)}`); // 有 topic 就是约了闲聊
export const topicList = () => readFileSync(TOPICS, "utf8").split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
export const randomTopic = () => {
  const topics = topicList();
  return topics[Math.floor(Math.random() * topics.length)] ?? CURIOUS;
};

// ── 闹钟：隔几分钟闲聊一次，写在 home/timer.txt。没有就 1 分钟，0 是关掉 ──
export const chatMinutes = () => {
  const minutes = Number(read("timer.txt").trim() || 1);
  if (minutes === 0) return Infinity;
  return minutes > 0 ? Math.max(0.1, minutes) : 1; // 看不懂就按 1 分钟；最快 6 秒
};

// ── v2 的任务列表：[ ] 等待，[~] 在做，[x] 做完 ──
export const tasks = (state: string) => lines("inbox.md").filter((line) => line.startsWith(`- [${state}] `));
export const addTask = (from: string, what: string) => addNote(`${clock(Date.now())} ${from}｜${what}`);
export const mark = (task: string, from: string, to: string, extra = "") => {
  const marked = task.replace(`- [${from}]`, `- [${to}]`) + extra;
  const all = read("inbox.md").split("\n");
  const index = all.indexOf(task);
  if (index >= 0) all[index] = marked; // 找不到，说明有人把这行删了
  writeFileSync(file("inbox.md"), all.join("\n"));
  return marked;
};
export const taskName = (task: string) => task.replace(/^- \[.\] /, "").replace(/^\d+:\d+:\d+ /, "");
export const chatWaiting = () => tasks(" ").some((task) => task.includes("闹钟｜闲聊")); // 有定时闲聊在排队吗
export const alarmFrom = ({ asked }: Alarm) => (asked ? "你约的" : "闹钟");
export const fromPerson = (task: string) => !taskName(task).startsWith("闹钟｜"); // 纸条，或者你约的事
const TURN = "轮到收件箱里的这件事：";
// 是闲聊就返回主题：“闲聊：恐龙”是恐龙，只写“闲聊”是空的。不是闲聊就没有
export const chatTopic = (task: string) => {
  const chat = taskName(task).match(/^(?:.{1,4}｜)?闲聊(?:[：:](.*))?$/);
  return chat ? (chat[1]?.trim() ?? "") : undefined;
};
export const taskPrompt = (task: string) => {
  const topic = chatTopic(task);
  return topic !== undefined ? smalltalk(topic || randomTopic()) : `${TURN}${taskName(task)}`;
};
// 这一轮是人引起的吗：你说的话，或者一张纸条。闹钟叫醒的不算，不然它能一直给自己约下去
export const askedByPerson = (messages: any[]) => {
  const why = messages.findLast((message) => message.role === "user" || message.customType === "叫醒");
  if (why?.role === "user") return true;
  const task = String(why?.content ?? "").split(TURN)[1];
  return task !== undefined && !/^(闹钟|你约的)｜/.test(task);
};

export const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
export const lines = (name: string) => read(name).split("\n").filter((line) => line.trim());
export const addNote = (text: string) => appendFileSync(file("inbox.md"), `- [ ] ${oneLine(text)}\n`);
