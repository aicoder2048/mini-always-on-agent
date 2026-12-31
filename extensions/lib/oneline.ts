// 小帮手：聊天窗里，“叫醒”和工具各收成一行，正文才看得清。按 Ctrl+O 展开全文。
// 每一段用自己那张卡片的颜色：叫醒是蓝（进了上下文），思考是紫（大模型），工具是绿，闲聊是橙。
// 只改屏幕上怎么画，发给大模型的内容一个字也没变。
import { stripVTControlCharacters } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, getCapabilities, hyperlink, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { COLORS } from "./bento.ts";
import { oneLine } from "./files.ts";
import { withoutSources } from "./smalltalk.ts";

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
// 展开：上下两格，上格是收起时的那行标题，下格是内容。most 是下格最多几行
const table = (title: ReturnType<typeof row>, text: string, pad: number, color: Color, most = Infinity) => ({
  render(width: number) {
    const short = stripVTControlCharacters(text).replaceAll("\t", "  ").replace(/https?:\/\/[^\s)\]]{60,}/g, (url) => `${url.slice(0, 50)}…`); // 网址太长，占好几行
    const all = wrapTextWithAnsi(short, Math.max(1, width - 2 * pad));
    const more = all.length > most ? [`…… 还有 ${all.length - most} 行，这里不显示，它都收到了`] : [];
    const line = "─".repeat(Math.max(0, width - 2 * pad));
    return [...title.render(width), ...[line, ...all.slice(0, most), ...more].flatMap((words) => row(words, pad, color).render(width))];
  },
  invalidate() {},
});
// 闲聊的正文：第一行是钟面，后面有 🔥。自己折行、补满空白，才能涂成一整块
export function colorChat(text: string, width: number) {
  if (!/^[🕐-🕧🕛]/u.test(text) || width < 4) return text;
  return withoutSources(text).replaceAll("**", "").split("\n").flatMap((line) => (line.trim() ? wrapTextWithAnsi(line.trim(), width - 2) : [""]))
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
    return expanded ? table(title, message.content, outputPad, COLORS.context) : title;
  });

  pi.on("session_start", (_event, ctx) => ctx.ui.setHiddenThinkingLabel(paint(COLORS.model, " 💭 思考 ")));
  pi.registerMarkdownTransformer((text, { availableWidth }) => colorChat(text, availableWidth), { messageTypes: ["assistant"] });

  // 闲聊的链接：接在正文下面，一行一个。只画在屏幕上，不发给模型
  pi.registerEntryRenderer("闲聊链接", (entry: any) => ({
    render: (width: number) => (entry.data?.links ?? []).flatMap(({ url, words }: any) =>
      getCapabilities().hyperlinks
        ? [paint(COLORS.chat, hyperlink(truncateToWidth(` ${oneLine(words)}`, width, "…", true), url))]
        : wrapTextWithAnsi(`${oneLine(words)} ${url}`, Math.max(1, width - 2)).flatMap((line) => row(line, 1, COLORS.chat).render(width))),
    invalidate() {},
  }));

  pi.registerToolRenderer((name) => {
    const title = (pad: number, words: string, bad = false) => row(`${bad ? "❌" : "🔧"} ${name}${words && ` · ${oneLine(words)}`}`, pad, bad ? FAILED : COLORS.tools);
    return {
      renderShell: "self",
      // 还没有结果时，这一行由“请求”来画；有了结果，就由“结果”来画
      renderCall: (args: any, _theme: any, { isPartial, outputPad }: any) => (isPartial ? title(outputPad, asked(args ?? {})) : nothing()),
      renderResult(result: any, _options: any, _theme: any, { args, expanded, isPartial, isError, outputPad }: any) {
        if (isPartial) return nothing();
        const bad = Boolean(isError || result.details?.error);
        const text = textOf(result).trim() || String(result.details?.error ?? "");
        const top = title(outputPad, bad ? text || "出错了" : asked(args ?? {}) || text.split("\n")[0], bad);
        if (!expanded) return top;
        const request = Object.keys(args ?? {}).length ? `请求：${JSON.stringify(args)}\n\n` : "";
        return table(top, `${request}${text}`, outputPad, bad ? FAILED : COLORS.tools, 20);
      },
    };
  });
}
