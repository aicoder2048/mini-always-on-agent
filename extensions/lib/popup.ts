// 小帮手：浮窗。把一段 Markdown 画得好看一点，还能上下翻。可以先跳过不看。
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Markdown, type MarkdownTheme, matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { type Card, type Cards, titleBar } from "./bento.ts";

// 每张卡片一个命令：叫 memory 的卡片，就用 /aoa:memory 打开。aoa 是 always-on-agent 的缩写
export function addCommands(pi: ExtensionAPI, cards: Cards) {
  for (const [name, card] of Object.entries(cards)) {
    pi.registerCommand(`aoa:${name}`, {
      description: `打开浮窗：${name}`,
      handler: async (_args, ctx) => {
        await ctx.ui.custom<void>((tui, _theme, _keys, done) => popup(() => card(ctx), () => tui.terminal.rows, () => tui.requestRender(), done), {
          overlay: true,
          overlayOptions: { width: "100%", maxHeight: "90%" },
        });
      },
    });
  }
}

// 浮窗像一张浅色的便签：浅底深字，外面一圈粗边框。数字是 256 色编号
const PAPER = "\x1b[48;5;255;38;5;235m";
// Markdown 中途会把颜色还原，所以每次还原后再涂一遍
const onPaper = (line: string) => `${PAPER}${line.replace(/\x1b\[(?:0|39|49)?m/g, (reset) => reset + PAPER)}\x1b[0m`;

// 浅底上的配色：标题和重点用卡片自己的深色
function inkFor(main: number): MarkdownTheme {
  const ink = (color: number) => (text: string) => `\x1b[38;5;${color}m${text}\x1b[39m`;
  const style = (on: number, off: number) => (text: string) => `\x1b[${on}m${text}\x1b[${off}m`;
  const [plain, gray, strong] = [ink(235), ink(245), ink(main)];
  return {
    heading: strong, link: strong, linkUrl: gray, code: strong, codeBlock: plain, codeBlockBorder: gray, quote: plain, quoteBorder: gray, hr: gray, listBullet: strong,
    bold: style(1, 22), italic: style(3, 23), underline: style(4, 24), strikethrough: style(9, 29),
  };
}

export function popup(card: () => Card, screen: () => number, redraw: () => void, close: () => void) {
  const markdown = new Markdown("", 0, 0, inkFor(card().color.back));
  let top = 0; // 从第几行开始看
  let page = 1; // 一页几行
  let at = Infinity; // 有好几条时，正在看第几条。一打开是最新的
  let reading: string | undefined; // 正在看的那条。来了新的、旧的挤掉了，也还停在它上面
  let rate: Card["rate"]; // 打分用屏幕上这一条的，免得打错
  return {
    render(screenWidth: number) {
      const width = screenWidth - 8; // 左右各留四格空白，上下各留一行
      const inner = width - 8; // 边框左右各两格，里面再各空两格
      const { title, file, color, page: text, pages: all, rate: rating } = card();
      const pages = all?.() ?? []; // 每次都重新拿，所以倒数会动
      const bar = (left: string, right: string) => {
        const gap = Math.max(1, width - 4 - visibleWidth(left) - visibleWidth(right));
        return titleBar(truncateToWidth(`  ${left}${" ".repeat(gap)}${right}  `, width, "", true), color);
      };
      const side = `\x1b[48;5;${color.edge}m  \x1b[0m`;
      const row = (line: string) => side + onPaper(`  ${truncateToWidth(line, inner, "", true)}  `) + side;
      if (reading !== undefined && pages.includes(reading)) at = pages.indexOf(reading);
      at = Math.max(0, Math.min(at, pages.length - 1));
      reading = pages[at];
      rate = rating;
      const mark = rate?.mark(at);
      markdown.setText(pages[at] ?? text());
      const lines = markdown.render(inner);
      page = Math.max(3, Math.min(lines.length, Math.floor(screen() * 0.9) - 6));
      top = Math.max(0, Math.min(top, lines.length - page));
      const more = lines.length > page;
      const body = Array.from({ length: page }, (_, i) => lines[top + i] ?? "");
      return [
        "",
        bar(title, pages.length ? `${mark ? `${mark} ` : ""}第 ${at + 1} / ${pages.length} 条` : file),
        ...["", ...body, ""].map(row),
        bar(`Esc 关闭${pages.length > 1 ? " · ← 更早 → 更新" : ""}${mark === undefined ? "" : " · + 赞 · - 踩"}${more ? " · ↑↓ 翻行 · 空格 翻页" : ""}`, more ? `${top + 1}–${top + page} / ${lines.length} 行` : ""),
        "",
      ].map((line) => truncateToWidth(`    ${line}`, screenWidth, "", true));
    },
    handleInput(key: string) {
      if (matchesKey(key, "escape") || key === "q") return close();
      if (matchesKey(key, "left")) at--, (top = 0), (reading = undefined);
      if (matchesKey(key, "right")) at++, (top = 0), (reading = undefined);
      rate?.press(at, key);
      if (matchesKey(key, "up")) top--;
      if (matchesKey(key, "down")) top++;
      if (matchesKey(key, "pageUp")) top -= page;
      if (matchesKey(key, "pageDown") || key === " ") top += page;
      if (matchesKey(key, "home")) top = 0;
      if (matchesKey(key, "end")) top = Infinity;
      redraw();
    },
    invalidate: () => markdown.invalidate(),
  };
}
