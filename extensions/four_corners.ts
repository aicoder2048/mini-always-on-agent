// 看板：输入框上面的四大基石，v0 到 v4 都有
// 每一格都是真的：显示的是 Pi 这会儿正在用的东西，不是照抄文件。
// 卡片上只写几个数字，输入最下面那行命令，就用浮窗打开全部内容。
import { readFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { COLORS, type Cards, board, statusLine, table } from "./lib/bento.ts";
import { loaded } from "./lib/cards.ts";
import { shown } from "./lib/dashboard.ts";
import { NAME } from "./lib/files.ts";
import { addCommands } from "./lib/popup.ts";

type Part = { who: string; text: string };

export default function (pi: ExtensionAPI) {
  let sends = 0; // 一共发给大模型几次
  let sent = 0; // 最后一次发送，带了几条聊天

  const version = process.argv.join(" ").match(/extensions\/(v\d)\.ts/)?.[1] ?? "v0"; // 启动命令里没有 v1 到 v4，就是 v0
  const tools = () => pi.getAllTools().filter((tool) => pi.getActiveTools().includes(tool.name));
  const toolList = () => tools().map((tool) => `- **${tool.name}**：${tool.description}${inputs(tool)}`).join("\n") || "一个也没有";

  const cards: Cards = {
    model: (ctx) => ({
      title: "大模型", file: "models/model.txt", color: COLORS.model,
      body: `${ctx.model?.id ?? "还没选"} · 思考 ${pi.getThinkingLevel()}`,
      page: () => `- **名字**：${ctx.model?.id}\n- **公司**：${ctx.model?.provider}\n- **思考多少**：${pi.getThinkingLevel()}\n- **一次最多看**：${ctx.model?.contextWindow} token\n\n## model.txt\n\n\`\`\`\n${readFileSync("four-corners/models/model.txt", "utf8").trim()}\n\`\`\``,
    }),
    "system-prompt": (ctx) => ({
      title: "系统提示词", file: "prompts/persona.system.md", color: COLORS.prompt,
      body: `${NAME}是谁、怎么说话 · ${ctx.getSystemPrompt().length} 字`,
      page: () => tags(ctx.getSystemPrompt()),
    }),
    context: (ctx) => ({
      title: "上下文", file: "context/", color: COLORS.context,
      rows: 6, body: (width) => summary(ctx, width),
      page: () => everything(ctx),
    }),
    tools: () => ({
      title: "工具", file: `tools/${version}.txt`, color: COLORS.tools,
      body: tools().map((tool) => tool.name).join(" · ") || "一个也没有",
      page: toolList,
    }),
  };
  addCommands(pi, cards);

  // 每次发给大模型之前，Pi 都会告诉我们这次要发哪些聊天
  pi.on("context", (event) => {
    sends++;
    sent = event.messages.filter((message) => message.role !== "system").length;
  });
  pi.on("session_start", (_event, ctx) => ctx.ui.setWidget("four-corners", board(cards, ctx, version >= "v4" ? shown : undefined))); // v4 起可以用 /aoa:dashboard 收起来

  // v0 输入框下面的状态：开始想就是醒着，做完了就睡着。v1 起由 v1.ts 到 v4.ts 自己写
  if (version === "v0") {
    const show = (state: string) => (_event: unknown, ctx: ExtensionContext) =>
      ctx.ui.setWidget("status", statusLine(state), { placement: "belowEditor" });
    const asleep = show(`😴 ${NAME}睡着了 · 等你说话`);
    pi.on("session_start", asleep);
    pi.on("agent_start", show(`🤔 ${NAME}醒着`));
    pi.on("agent_settled", asleep);
  }

  // 上下文的卡片：由哪几部分组成，各有多少，从哪来
  function summary(ctx: ExtensionContext, width: number) {
    const count = (role: string) => `${chat(ctx).filter((message) => message.role === role).length} 条`;
    const memory = loaded(ctx).length;
    const tokens = ctx.getContextUsage()?.tokens; // Pi 还不知道多大的时候就不写
    const left = [
      ["系统提示词", `${ctx.getSystemPrompt().length} 字`, "persona.system.md"],
      ...(version >= "v3" ? [["记忆", `${memory} 条`, "memory.md"]] : []),
      ["工具说明", `${tools().length} 个`, `${version}.txt`],
      ...(tokens ? [["token 总数", tokens < 1000 ? `${tokens}` : `${(tokens / 1000).toFixed(1)}k`, ""]] : []),
    ];
    const right = [
      ["你说的", count("user"), "你打的字"],
      ...(version === "v0" ? [] : [["叫醒它的", count("custom"), version === "v1" ? "闹钟" : "闹钟、收件箱"]]), // v0 只有你能叫醒它
      ["它说的", count("assistant"), "大模型"],
      ["工具结果", count("toolResult"), "工具"],
    ];
    return table(left, right, width);
  }

  // 上下文的浮窗：原文，按发给大模型的顺序排，不总结
  function everything(ctx: ExtensionContext) {
    const raw = tools().map(({ name, description, parameters }) => JSON.stringify({ name, description, parameters }, null, 2));
    const parts = [{ who: "工具说明", text: raw.map((tool) => `\`\`\`json\n${tool}\n\`\`\``).join("\n\n") || "一个也没有" }, { who: "系统提示词", text: tags(ctx.getSystemPrompt()) }, ...chat(ctx).map(describe)];
    const text = parts.map(({ who, text }, i) => `## ${i + 1} · ${who}\n\n${text}`);
    if (sends) text.splice(sent + 2, 0, `---\n\n**⬆️ 第 ${sends} 次发送到这里为止（Last Prompt）**\n\n---`);
    return text.join("\n\n");
  }
}

const chat = (ctx: ExtensionContext) => ctx.sessionManager.buildSessionProjection().messages.filter((message) => message.role !== "system");
const inputs = (tool: any) => {
  const names = Object.keys(tool.parameters?.properties ?? {});
  return names.length ? `\n  - 要填：${names.map((name) => `\`${name}\``).join("、")}` : "";
};
// <addendum> 这样的标签单独占一行，看得清楚
const tags = (text: string) => text.replace(/^<\/?\w+>$/gm, (tag) => `\n\`${tag}\`\n`);

// 一条聊天：谁，说了什么
function describe(message: any): Part {
  const who: Record<string, string> = { user: "你", custom: message.customType, assistant: NAME, toolResult: "工具结果" };
  const parts = typeof message.content === "string" ? [{ text: message.content }] : (message.content ?? []);
  const said = parts.map((part: any) => {
    if (part.type === "toolCall") return `请求用工具 \`${part.name}(${JSON.stringify(part.arguments ?? {})})\``;
    return part.type === "image" ? "[图片]" : (part.text ?? "");
  });
  return { who: who[message.role] ?? "Pi", text: said.filter(Boolean).join("\n\n") };
}
