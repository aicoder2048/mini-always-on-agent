// 小帮手：聊天窗里，“叫醒”和工具各收成一行，正文才看得清。按 Ctrl+O 展开全文。
// 只改屏幕上怎么画，发给大模型的内容一个字也没变。
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, Text, truncateToWidth } from "@earendil-works/pi-tui";
import { oneLine } from "./files.ts";

const row = (text: string, pad: number) => ({
  render: (width: number) => [truncateToWidth(" ".repeat(pad) + text, width, "…")],
  invalidate() {},
});
const nothing = () => new Container();
const textOf = (result: any) => (result.content ?? []).map((part: any) => part.text ?? "").join("\n");
// 上网的工具写它在找什么，别的写结果的第一行
const asked = ({ queries, query, urls, url }: any) => [queries ?? query ?? urls ?? url ?? []].flat().join("、");

export function oneLiners(pi: ExtensionAPI) {
  pi.registerMessageRenderer("叫醒", (message: any, { expanded, outputPad }, theme) =>
    expanded || !message.details?.short ? undefined : row(theme.fg("customMessageLabel", `⏰ 叫醒 · ${oneLine(message.details.short)}`), outputPad), // undefined：用 Pi 原来的画法
  );

  pi.registerToolRenderer((name, next) => {
    const full = next();
    const line = (theme: any, pad: number, words: string, bad = false) =>
      row(theme.fg(bad ? "error" : "muted", `${bad ? "❌" : "🔧"} ${name}${words && ` · ${oneLine(words)}`}`), pad);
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
