// 小帮手：闲聊的正文。聊天窗一滚就过去了，卡片上一直留着最新一条，以前的在浮窗里翻。
import { writeFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";
import { getCapabilities, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { type Card, COLORS } from "./bento.ts";
import { file, howLong, read } from "./files.ts";
import { chatted, rate } from "./hot.ts";

type Chat = { at: number; style: string; title: string; source: string; url: string; text: string };
const KEEP = 50; // 只留最近几条

export const loadChats = (): Chat[] => JSON.parse(read("smalltalk.json") || "[]");

// 它说完了：挑过话题，或者这本来就是闲聊任务，就把正文记下来
export function keepChat(messages: any[], isChat: boolean) {
  const last = messages.findLast((message) => message.role === "assistant");
  const topic = messages.findLast((message) => message.role === "toolResult" && message.toolName === "pick_topic" && message.details?.title)?.details;
  const parts = Array.isArray(last?.content) ? last.content : [];
  const text = stripVTControlCharacters(parts.map((part: any) => (part.type === "text" ? part.text : "")).join("\n")).trim();
  if (last?.stopReason !== "stop" || !text || !(topic || isChat)) return;
  const chat = { at: Date.now(), style: "", title: "", source: "", url: "", ...topic, text };
  writeFileSync(file("smalltalk.json"), JSON.stringify([...loadChats(), chat].slice(-KEEP), null, 2));
}

// 原文链接由代码加，不让大模型抄：网址很长，容易抄错。B站热搜没有原文，只有搜索页
const link = ({ url, source }: Chat) =>
  /^https?:\/\/[^\s\x00-\x1f\x7f]+$/.test(url) ? { url, words: `🌐 ${source === "B站热搜" ? "去 B站搜这个话题" : "打开原文"}` } : undefined;

// 卡片：固定三行，话题、是什么事、问题，每样一行。全文在浮窗里
const MARKS = ["🔥", "💡", "❓"];
function body({ text, source }: Chat, width: number, link: string) {
  const parts = text.replaceAll("**", "").split("\n").map((line) => line.trim()).filter(Boolean);
  const main = MARKS.flatMap((mark) => parts.find((line) => line.startsWith(mark)) ?? []);
  const [first, ...rest] = main.length ? main : parts.slice(0, 3); // 没照格式写，就写前三行
  const topic = first.replace(`（${source}）`, "");
  const room = width - (link ? visibleWidth(link) + 1 : 0); // 链接靠右，和话题同一行
  return [`${truncateToWidth(topic, room, "…", true)}${link && ` ${link}`}`, ...rest.map((line) => truncateToWidth(line, width, "…"))].map(stripVTControlCharacters).join("\n");
}

const KEYS: Record<string, string> = { "+": "👍", "=": "👍", "-": "👎" }; // = 和 + 是同一个键，不用按 Shift

// 闲聊和热门话题合成一张：卡片上是最新一条；/aoa:smalltalk 翻以前的，一次一条；/aoa:hot-topics 看热榜
export function chatCard(): Card {
  const chats = loadChats();
  const chat = chats.at(-1);
  const go = chat && getCapabilities().hyperlinks ? link(chat) : undefined;
  const words = go ? (chat!.source === "B站热搜" ? "🌐 搜一搜" : "🌐 原文") : "";
  const pages = chats.map((chat) => {
    const go = link(chat);
    const from = [new Date(chat.at).toLocaleString("sv-SE").slice(0, 16), chat.style].filter(Boolean).join(" · ");
    return `${chat.text}${go ? `\n\n[${go.words}](${go.url.replace(/\(/g, "%28").replace(/\)/g, "%29")})` : ""}\n\n---\n\n${from}`;
  });
  return {
    title: "闲聊 · 热门话题", file: chat ? `共 ${chats.length} 条 · ${howLong(Date.now() - chat.at)}前` : "home/smalltalk.json", color: COLORS.chat,
    body: (width) => (chat ? body(chat, width, words) : "还没聊过"),
    rows: 3, link: go && { words, url: go.url }, also: "hot-topics", page: () => "还没聊过", pages,
    rate: {
      mark: (at) => chats[at]?.title ? chatted().findLast(({ title }) => title === chats[at].title)?.mark : undefined,
      press: (at, key) => { if (chats[at]?.title && KEYS[key]) rate(chats[at].title, KEYS[key]); },
    },
  };
}
