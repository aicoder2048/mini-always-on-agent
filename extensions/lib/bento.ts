// 小帮手：画彩色卡片。可以先跳过不看。
import { stripVTControlCharacters } from "node:util";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { hyperlink, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

// 每张卡片的颜色：back 是背景，front 是文字，edge 是标题的底色和浮窗的边框。数字是终端的 256 色编号
export const COLORS = {
  model: { back: 54, front: 225, edge: 141 }, // 紫
  prompt: { back: 89, front: 224, edge: 205 }, // 玫红
  context: { back: 24, front: 195, edge: 75 }, // 蓝
  tools: { back: 22, front: 194, edge: 71 }, // 绿
  timer: { back: 94, front: 230, edge: 173 }, // 橙棕
  inbox: { back: 30, front: 231, edge: 37 }, // 青
  memory: { back: 60, front: 231, edge: 104 }, // 蓝紫
  hot: { back: 58, front: 230, edge: 186 }, // 橄榄绿
  chat: { back: 130, front: 231, edge: 215 }, // 深橘
  reserved: { back: 236, front: 248, edge: 244 }, // 深灰
};
type Color = { back: number; front: number; edge: number };
// 每张卡片都一样：标题和文件名、几行说明（可以看宽度决定写多少）、空一行、最后是命令。page 是浮窗里的内容（Markdown）
export type Card = { title: string; file: string; color: Color; body: string | ((width: number) => string); page: () => string; pages?: () => string[]; rows?: number; link?: { words: string; url: string }; also?: string; rate?: Rate };
// 给第几条打分：mark 是现在的分，不能打分就是 undefined；press 是按下了某个键
export type Rate = { mark: (at: number) => string | undefined; press: (at: number, key: string) => void };
// pages：浮窗里有好几条，左右翻。link：说明文字里能点的那几个字。also：右下角再放一个命令
export type Cards = Record<string, (ctx: ExtensionContext) => Card>; // 名字就是命令：memory → /aoa:memory

// 一行两张。字太多就用 … 截断
export function bento(cards: Cards, ctx: ExtensionContext, width: number) {
  const half = Math.floor((width - 1) / 2); // 1 是两张卡片中间的空隙
  if (half < 12) return []; // 窗口太窄，画不下
  const all = Object.entries(cards).map(([name, card]) => ({ ...card(ctx), command: `/aoa:${name}` }));
  const output: string[] = [];
  while (all.length) {
    const left = all.shift()!;
    const right = all.shift();
    const other = width - 1 - half;
    const rows = Math.max(lines(left, half).length, right ? lines(right, other).length : 0); // 左右两张一样高
    const beside = right ? draw(right, other, rows) : [];
    output.push(...draw(left, half, rows).map((line, i) => (beside[i] ? `${line} ${beside[i]}` : line)));
  }
  return output;
}

// shown 决定哪几张要画，v4 的看板开关用它
export const board = (cards: Cards, ctx: ExtensionContext, shown = (_name: string) => true) => () => ({
  render: (width: number) => bento(Object.fromEntries(Object.entries(cards).filter(([name]) => shown(name))), ctx, width),
  invalidate() {},
});
// 输入框下面的一行状态
export const statusLine = (text: string) => () => ({
  render: (width: number) => [truncateToWidth(` ${text}`, width, "…")],
  invalidate() {},
});

// 说明文字折成几行，最多 rows 行（不写就是 2）
function lines({ body, rows = 2 }: Card, width: number) {
  const inner = width - 4; // 左右各空一格，再往里缩两格
  const text = (typeof body === "string" ? body : body(inner)).split("\n").filter((line) => line.trim()).flatMap((line) => wrapTextWithAnsi(line, inner));
  return text.length > rows ? [...text.slice(0, rows - 1), `${fit(text[rows - 1], inner - 1).trimEnd()}…`] : text;
}

function draw(card: Card & { command: string }, width: number, rows: number) {
  const inner = width - 2; // 左右各空一格
  const text = lines(card, width);
  const gap = inner - visibleWidth(card.title) - visibleWidth(card.file); // 文件名靠右，放不下就不写
  const top = gap > 0 ? card.title + " ".repeat(gap) + card.file : card.title;
  const also = card.also ? `/aoa:${card.also}` : "";
  const space = Math.max(1, inner - 2 - visibleWidth(card.command) - visibleWidth(also));
  const rest = [...Array.from({ length: rows }, (_, i) => text[i] ?? ""), "", also ? card.command + " ".repeat(space) + also : card.command];
  const { words, url } = card.link ?? { words: "", url: "" };
  const click = (line: string) => (words ? line.replace(words, () => hyperlink(words, url)) : line);
  return [titleBar(` ${fit(top, inner)} `, card.color), ...rest.map((line) => click(paint(` ${fit(`  ${line}`, inner)} `, card.color)))];
}

// 左右并排的两张小表格，每行是 [部分, 多少, 从哪来]
// 先试最宽松的画法，放不下就把竖线挤紧，再放不下就不写“从哪来”
export function table(left: string[][], right: string[][], width: number) {
  const head = ["部分", "多少", "从哪来"];
  const height = Math.max(left.length, right.length);
  const draw = (fields: number, space: string) => {
    const sides = [left, right].map((side) => {
      const rows = [head, ...Array.from({ length: height }, (_, i) => side[i] ?? ["", "", ""])].map((row) => row.slice(0, fields));
      const widths = Array.from({ length: fields }, (_, i) => Math.max(...rows.map((row) => visibleWidth(row[i]))));
      const [title, ...body] = rows.map((row) => row.map((cell, i) => fit(cell, widths[i])).join(`${space}│${space}`));
      const dash = space && "─";
      return [title, widths.map((size) => "─".repeat(size)).join(`${dash}┼${dash}`), ...body];
    });
    return sides[0].map((line, i) => (i === 1 ? `${line}${space && "─"}╫${space && "─"}${sides[1][i]}` : `${line}${space}║${space}${sides[1][i]}`));
  };
  const ways = [draw(3, " "), draw(3, ""), draw(2, " "), draw(2, "")];
  return (ways.find((lines) => visibleWidth(lines[0]) <= width) ?? ways[3]).map((line) => clip(line, width)).join("\n");
}

export const clip = (text: string, width: number) => stripVTControlCharacters(truncateToWidth(text, width, "…"));
// 截断或补空格，正好这么宽。去掉自带的颜色代码，免得把背景色打断
const fit = (text: string, width: number) => stripVTControlCharacters(truncateToWidth(text, width, "", true));
const paint = (text: string, { back, front }: Color) => `\x1b[48;5;${back};38;5;${front}m${text}\x1b[0m`;
export const titleBar = (text: string, { edge }: Color) => `\x1b[1;48;5;${edge};38;5;16m${text}\x1b[0m`; // 亮底黑字
