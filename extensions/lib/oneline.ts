// 小帮手：聊天窗里，“叫醒”和工具各收成一行，正文才看得清。按 Ctrl+O 展开全文。
// 每一段用自己那张卡片的颜色：叫醒是蓝（进了上下文），思考是紫（大模型），工具是绿，闲聊是橙。
// 只改屏幕上怎么画，发给大模型的内容一个字也没变。
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, Text, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { COLORS } from "./bento.ts";
import { oneLine } from "./files.ts";

type Color = { back: number; front: number };
const FAILED = { back: 52, front: 231 };
const paint = ({ back, front }: Color, text: string) => `\x1b[48;5;${back};38;5;${front}m${text}\x1b[39;49m`;
// 一整行都涂上颜色。hint 靠右，放不下就不写
const row = (text: string, pad: number, color: Color, hint = "") => ({
  render(width: number) {
    const left = " ".repeat(pad) + text;
    const room = width - visibleWidth(left) - visibleWidth(hint) - pad;
    return [paint(color, truncateToWidth(hint && room > 1 ? `${left}${" ".repeat(room)}${hint}` : left, width, "…", true))];
  },
  invalidate() {},
});
// 闲聊的正文：第一行是钟面，后面有 🔥。自己折行、补满空白，才能涂成一整块
export function colorChat(text: string, width: number) {
  if (!/^[🕐-🕧🕛]/u.test(text) || width < 4) return text;
  return text.replaceAll("**", "").split("\n").flatMap((line) => (line.trim() ? wrapTextWithAnsi(line.trim(), width - 2) : [""]))
    .map((line) => {
      const space = "\u00a0".repeat(Math.max(0, width - 1 - visibleWidth(line))); // 普通空格会被 Markdown 吃掉
      return paint(COLORS.chat, `\u00a0${line.replace(/[\\`*_\]<>~&$]/g, "\\$&")}${space}`); // 加 \\，免得被当成 Markdown 记号。[ 不加，不然会被当成公式
    }).join("\n");
}
const nothing = () => new Container();
const textOf = (result: any) => (result.content ?? []).map((part: any) => part.text ?? "").join("\n");
// 上网的工具写它在找什么，别的写结果的第一行
const asked = ({ queries, query, urls, url }: any) => [queries ?? query ?? urls ?? url ?? []].flat().join("、");

export function oneLiners(pi: ExtensionAPI) {
  pi.registerMessageRenderer("叫醒", (message: any, { expanded, outputPad, keyText }: any) => {
    if (!message.details?.short) return undefined; // 用 Pi 原来的画法
    const key = (keyText?.("app.tools.expand") || "ctrl+o").replace(/\b[a-z]/g, (letter: string) => letter.toUpperCase());
    const title = row(`⏰ 叫醒 · ${oneLine(message.details.short)}`, outputPad, COLORS.context, `${key} ${expanded ? "收起" : "展开"}`);
    if (!expanded) return title;
    // 展开：还是蓝色，下面接上它收到的全文
    return {
      render: (width: number) => [
        ...title.render(width),
        ...["", ...wrapTextWithAnsi(message.content, Math.max(1, width - 2 * outputPad)), ""].flatMap((line) => row(line, outputPad, COLORS.context).render(width)),
      ],
      invalidate() {},
    };
  });

  pi.on("session_start", (_event, ctx) => ctx.ui.setHiddenThinkingLabel(paint(COLORS.model, " 💭 思考 ")));
  pi.registerMarkdownTransformer((text, { availableWidth }) => colorChat(text, availableWidth), { messageTypes: ["assistant"] });

  pi.registerToolRenderer((name, next) => {
    const full = next();
    const line = (theme: any, pad: number, words: string, bad = false) =>
      row(bad ? theme.fg("error", `❌ ${name}${words && ` · ${oneLine(words)}`}`) : `🔧 ${name}${words && ` · ${oneLine(words)}`}`, pad, bad ? FAILED : COLORS.tools);
    return {
      renderShell: "self",
      // 还没有结果时，这一行由“请求”来画；有了结果，就由“结果”来画
      renderCall(args: any, theme: any, context: any) {
        if (context.expanded) return full?.renderCall?.(args, theme, { ...context, lastComponent: undefined }) ?? new Text(theme.bold(`${name} ${JSON.stringify(args)}`), context.outputPad, 0);
        return context.isPartial ? line(theme, context.outputPad, asked(args ?? {})) : nothing();
      },
      renderResult(result: any, options: any, theme: any, context: any) {
        if (context.expanded) return full?.renderResult?.(result, options, theme, { ...context, lastComponent: undefined }) ?? new Text(textOf(result), context.outputPad, 0);
        if (context.isPartial) return nothing();
        const bad = context.isError || result.details?.error;
        if (bad) return line(theme, context.outputPad, textOf(result) || String(result.details?.error ?? "出错了"), true);
        return line(theme, context.outputPad, asked(context.args ?? {}) || textOf(result).trim().split("\n")[0]);
      },
    };
  });
}
