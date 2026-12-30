// v1 · 加上闹钟：到点了，它自己开口
//
//   新东西：闹钟。以前只有你按回车，它才动。现在闹钟也能替你“按回车”。
//   每隔几分钟找你闲聊一次，间隔写在 home/timer.txt，改完马上有用。
//   你也可以跟它约一次性的事，写在 home/alarms.json，打开就能看。
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type Cards, board, statusLine } from "./lib/bento.ts";
import { alarmCard } from "./lib/cards.ts";
import { NAME, chatMinutes, howTo, late, loadAlarms, openHome, randomTopic, saveAlarms, smalltalk } from "./lib/files.ts";
import { addCommands } from "./lib/popup.ts";

const MAX_WAKES = 20; // 你一直不说话，它最多自己醒这么多次，省钱

export default function (pi: ExtensionAPI) {
  let ticker: ReturnType<typeof setInterval> | undefined;
  let total = 0; // 它一共自己醒了几次，显示在输入框下面
  let wakes = 0; // 你上次说话以后，它自己醒了几次。满了就歇着
  let lastChat = Date.now(); // 上次来闲聊的时间
  const nextChat = () => lastChat + chatMinutes() * 60_000; // 每次都重新读文件，所以能热更新

  // 看板上的卡片。名字就是命令：alarm → /aoa:alarm
  const cards: Cards = { alarm: () => alarmCard(nextChat(), wakes >= MAX_WAKES) };
  addCommands(pi, cards);

  // ── 每秒看一眼钟，这里不找大模型，所以不花钱 ──
  function tick(ctx: ExtensionContext) {
    const now = Date.now();
    const due = loadAlarms().filter((alarm) => alarm.at <= now && (alarm.asked || wakes < MAX_WAKES)); // 你约的，累了也要响
    if (due.length) {
      // 1. 约好的事到点了
      saveAlarms(loadAlarms().filter((alarm) => !due.some(({ at, what }) => at === alarm.at && what === alarm.what)));
      for (const alarm of due) wake(`约好的事到点了：${alarm.what}${late(alarm.at)}${howTo(alarm)}`);
    } else if (now >= nextChat() && ctx.isIdle() && wakes < MAX_WAKES) {
      // 2. 又到闲聊时间，随机挑一个主题
      lastChat = now;
      wake(smalltalk(randomTopic()));
    }
    draw(ctx);
  }

  // ── 替你“按回车”：把它叫醒 ────────────────────
  function wake(why: string) {
    wakes++;
    total++;
    pi.sendMessage({ customType: "叫醒", content: `你醒了。${why}`, display: true }, { triggerTurn: true });
  }

  // ── 面板：每一项都是真的，来自上面的文件 ──────
  function draw(ctx: ExtensionContext) {
    const state = !ctx.isIdle() ? `🤔 ${NAME}醒着` : wakes < MAX_WAKES ? `😴 ${NAME}睡着了` : `🥱 ${NAME}累了，等你说句话`;
    ctx.ui.setWidget("cards", board(cards, ctx));
    ctx.ui.setWidget("status", statusLine(`${state} · 自己醒过 ${total} 次`), { placement: "belowEditor" });
  }

  // ── 开机、关机、你说话 ────────────────────────
  pi.on("session_start", (_event, ctx) => {
    openHome();
    lastChat = Date.now();
    tick(ctx);
    ticker = setInterval(() => tick(ctx), 1000);
  });
  pi.on("session_shutdown", () => clearInterval(ticker));
  pi.on("input", () => {
    if (wakes >= MAX_WAKES) lastChat = Date.now(); // 刚歇过来，重新数
    wakes = 0;
  });
}
