// v3 · 加上记忆：关掉再打开，它还记得你
//
//   新东西：记忆 four-corners/context/memory.md。模型觉得值得记，就用 remember 工具往里写；事情变了，就用 forget 删掉旧的。
//   每次开机，justfile 用 --append-system-prompt 把记忆装进上下文，所以它“记得你”。
//   闲聊也先从记忆里你喜欢的东西聊起。
import { writeFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type Cards, board, statusLine } from "./lib/bento.ts";
import { alarmCard, inboxCard, memoryCard, reservedCard } from "./lib/cards.ts";
import { CURIOUS, NAME, addTask, alarmFrom, chatMinutes, chatWaiting, clock, fromPerson, memories, file, howLong, late, loadAlarms, mark, openHome, randomTopic, read, saveAlarms, taskName, taskPrompt, tasks } from "./lib/files.ts";
import { addCommands } from "./lib/popup.ts";

const MAX_WAKES = 20; // 你一直不说话、也不塞纸条，它最多自己醒这么多次，省钱

export default function (pi: ExtensionAPI) {
  let ticker: ReturnType<typeof setInterval> | undefined;
  let total = 0; // 它一共自己醒了几次，显示在输入框下面
  let wakes = 0; // 你上次说话或塞纸条以后，它自己醒了几次。满了就歇着
  let lastChat = Date.now(); // 上次约闲聊的时间
  let doing = ""; // 正在做的任务
  let failed = false; // 这次做任务，模型出错了吗
  let retryAt = 0; // 出错后，等到这个时间再试
  const heard = new Set<string>(); // 看到过的纸条和你约的事。同一张出错重试，不算你又说了话
  let skipped = 0; // 有一条闲聊在排队时，又到点了几次
  const nextChat = () => lastChat + chatMinutes() * 60_000; // 每次都重新读文件，所以能热更新

  // 看板上的卡片。名字就是命令：alarm → /aoa:alarm
  const cards: Cards = { alarm: () => alarmCard(nextChat(), wakes >= MAX_WAKES), inbox: () => inboxCard(skipped), memory: memoryCard, reserved: reservedCard };
  addCommands(pi, cards);

  const topic = () => (memories().length ? "记忆里我喜欢的东西" : randomTopic()); // 记忆还空着，就随机挑

  // ── 每秒看一眼钟，这里不找大模型，所以不花钱 ──
  function tick(ctx: ExtensionContext) {
    const now = Date.now();
    writeFileSync(file("last_seen.txt"), String(now)); // 我还在

    // 1. 约好的事到点了：放进收件箱
    const due = loadAlarms().filter((alarm) => alarm.at <= now);
    if (due.length) {
      for (const alarm of due) addTask(alarmFrom(alarm), alarm.topic === undefined ? `${alarm.what}${late(alarm.at)}` : `闲聊：${alarm.topic || CURIOUS}`);
      saveAlarms(loadAlarms().filter((alarm) => alarm.at > now));
    }

    // 2. 来了新纸条，或者你约的事到点了：等于你说了句话，歇着也要起来做
    const fresh = tasks(" ").filter(fromPerson).map(taskName).filter((name) => !heard.has(name));
    if (fresh.length) youSpoke();
    for (const name of fresh) heard.add(name);

    // 3. 又到闲聊时间：放进收件箱。上一次的闲聊还在排队，就不重复放，只数一数
    if (now >= nextChat() && wakes < MAX_WAKES) {
      lastChat = now;
      if (chatWaiting()) skipped++;
      else {
        addTask("闹钟", `闲聊：${topic()}`);
        skipped = 0;
      }
    }

    // 4. 手上的任务做完了：打勾。出错了就放回去，一分钟后再做
    if (doing && ctx.isIdle()) {
      if (failed) retryAt = now + 60_000;
      else if (fromPerson(doing)) {
        heard.delete(taskName(doing));
        youSpoke(); // 做成一件就重新数，塞再多张也做得完
      }
      mark(doing, "~", failed ? " " : "x", failed ? "" : `（${clock(now)} 做完）`);
      doing = "";
    }

    // 5. 闲着，又有任务在等：做最上面那一件
    const next = tasks(" ")[0];
    if (next && ctx.isIdle() && wakes < MAX_WAKES && now >= retryAt) {
      doing = mark(next, " ", "~");
      failed = true; // 先当作没成功，等模型正常说完再改
      wake(taskPrompt(next));
    }
    draw(ctx);
  }

  // ── 你说话了，或者塞了纸条：重新数 ────────────
  function youSpoke() {
    if (wakes >= MAX_WAKES) lastChat = Date.now(); // 刚歇过来，闲聊也重新计时
    wakes = 0;
  }

  // ── 替你“按回车”：把它叫醒 ────────────────────
  function wake(why: string) {
    wakes++;
    total++;
    pi.sendMessage({ customType: "叫醒", content: `你醒了。${why}`, display: true }, { triggerTurn: true });
  }
  pi.on("agent_end", (event) => {
    const last: any = event.messages.findLast((message) => message.role === "assistant");
    failed = !last || last.stopReason === "error";
  });

  // ── 回来了，先打个招呼 ────────────────────────
  function greet() {
    const lastSeen = Number(read("last_seen.txt")); // 第一次见面时没有这个文件
    if (lastSeen) wake(`你刚才被关掉了，离开了 ${howLong(Date.now() - lastSeen)}，现在回来了，跟用户打个招呼`);
    else wake("你第一次在这里醒来，跟用户打个招呼，介绍一下自己。还不知道对方的名字就问问");
  }

  // ── 面板：每一项都是真的，来自上面的文件 ──────
  function draw(ctx: ExtensionContext) {
    const state = !ctx.isIdle() ? `🤔 ${NAME}醒着` : wakes < MAX_WAKES ? `😴 ${NAME}睡着了` : `🥱 ${NAME}累了，等你说句话`;
    ctx.ui.setWidget("cards", board(cards, ctx));
    ctx.ui.setWidget("status", statusLine(`${state} · 自己醒过 ${total} 次`), { placement: "belowEditor" });
  }

  // ── 开机、关机、你说话 ────────────────────────
  pi.on("session_start", (event, ctx) => {
    openHome();
    lastChat = Date.now();
    for (const task of tasks("~")) mark(task, "~", " "); // 上次做到一半被关掉的，重新排队
    if (event.reason !== "reload") greet(); // 你输入 /reload 时它没离开过，不用打招呼
    draw(ctx);
    ticker = setInterval(() => tick(ctx), 1000);
  });
  pi.on("session_shutdown", () => clearInterval(ticker));
  pi.on("input", youSpoke);
}
