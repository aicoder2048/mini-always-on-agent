// v4 · 加上热门话题：它知道外面在聊什么，还不重复
//
//   新东西：热榜 home/hot.json，代码一小时拿一次。闲聊时把候选递给它，它对照记忆挑一条你会喜欢的。
//   聊过的记在 home/smalltalk-topics.md，不会再拿出来。
//   浮窗里能按 + 赞、按 - 踩，下次挑话题就会参考。攒够 3 个，它会问你要不要记进长期记忆。
//   它还能上网：标题说不清楚，就用 web_search 搜一下。
//   闲聊的正文一直留在看板上，存在 home/smalltalk.json；聊天窗里的“叫醒”和工具各收成一行。
//   看板太高，就用 /aoa:dashboard 收起来。
import { writeFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { type Cards, board, statusLine } from "./lib/bento.ts";
import { chatCard, keepChat, links } from "./lib/smalltalk.ts";
import { alarmCard, hotCard, inboxCard, memoryCard } from "./lib/cards.ts";
import { addSwitch, anyShown, shown } from "./lib/dashboard.ts";
import { NAME, addTask, alarmFrom, chatMinutes, chatTopic, chatWaiting, clock, fromPerson, file, howLong, late, loadAlarms, mark, openHome, read, saveAlarms, taskName, taskPrompt, tasks } from "./lib/files.ts";
import { HOT, boardIsOld, hotChat, loadOffer, refreshBoard } from "./lib/hot.ts";
import { oneLiners } from "./lib/oneline.ts";
import { addCommands } from "./lib/popup.ts";
import { keepQuestion, noticeTaste, tasteMark, tastePrompt } from "./lib/taste.ts";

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
  let fetching = false; // 正在拿热榜
  let asking = false; // 正在做口味小结。你还没点头，不许动长期记忆
  const nextChat = () => lastChat + chatMinutes() * 60_000; // 每次都重新读文件，所以能热更新

  // 看板上的卡片。名字就是命令：alarm → /aoa:alarm
  const cards: Cards = { alarm: () => alarmCard(nextChat(), wakes >= MAX_WAKES), inbox: () => inboxCard(skipped), memory: memoryCard, smalltalk: chatCard };
  addCommands(pi, { ...cards, "hot-topics": hotCard }); // 热门话题和闲聊合用一张卡片，浮窗是两个
  addSwitch(pi, draw);
  oneLiners(pi);

  // ── 每秒看一眼钟，这里不找大模型，所以不花钱 ──
  function tick(ctx: ExtensionContext) {
    const now = Date.now();
    writeFileSync(file("last_seen.txt"), String(now)); // 我还在

    // 0. 热榜旧了：去拿新的，不用等它
    if (!fetching && boardIsOld()) {
      fetching = true;
      refreshBoard().finally(() => (fetching = false));
    }

    // 1. 约好的事到点了：放进收件箱
    const due = loadAlarms().filter((alarm) => alarm.at <= now);
    if (due.length) {
      for (const alarm of due) addTask(alarmFrom(alarm), alarm.topic === undefined ? `${alarm.what}${late(alarm.at)}` : `闲聊：${alarm.topic || HOT}`);
      saveAlarms(loadAlarms().filter((alarm) => alarm.at > now));
    }

    noticeTaste(); // 你刚打完分，攒够了就放进收件箱

    // 2. 来了新纸条，或者你约的事到点了：等于你说了句话，歇着也要起来做
    const fresh = tasks(" ").filter(fromPerson).map(taskName).filter((name) => !heard.has(name));
    if (fresh.length) youSpoke();
    for (const name of fresh) heard.add(name);

    // 3. 又到闲聊时间：放进收件箱。上一次的闲聊还在排队，就不重复放，只数一数
    if (now >= nextChat() && wakes < MAX_WAKES) {
      lastChat = now;
      if (chatWaiting()) skipped++;
      else {
        addTask("闹钟", `闲聊：${HOT}`);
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
      const topic = chatTopic(next);
      const taste = tasteMark(next);
      asking = taste !== undefined;
      if (taste) wake(tastePrompt(taste), taskName(next));
      else if (topic === undefined) wake(taskPrompt(next), taskName(next));
      else {
        const why = hotChat(topic || HOT); // 闲聊：递上候选，让它挑
        const { style, topics } = loadOffer()!;
        wake(why, `${taskName(next)} · ${style} · ${topics.length} 条候选`);
      }
    }
    draw(ctx);
  }

  // ── 你说话了，或者塞了纸条：重新数 ────────────
  function youSpoke() {
    if (wakes >= MAX_WAKES) lastChat = Date.now(); // 刚歇过来，闲聊也重新计时
    wakes = 0;
  }

  // ── 替你“按回车”：把它叫醒 ────────────────────
  function wake(why: string, short: string) { // short 是聊天窗里收成一行时写的
    wakes++;
    total++;
    pi.sendMessage({ customType: "叫醒", content: `你醒了。${why}`, display: true, details: { short } }, { triggerTurn: true });
  }
  pi.on("agent_end", (event) => {
    const last: any = event.messages.findLast((message) => message.role === "assistant");
    failed = !last || last.stopReason === "error";
    const chat = keepChat(event.messages, chatTopic(doing) !== undefined); // 闲聊的正文，留在看板上
    if (chat && links(chat).length) pi.appendEntry("闲聊链接", { links: links(chat) }); // 聊天窗里也能点
    if (asking && keepQuestion(event.messages)) lastChat = Date.now() + 2 * 60_000; // 问了你，闲聊就晚两分钟来，别把问题顶走
    asking = false;
  });
  // 提示词说了“先别记”，但那只是提醒。这里是硬拦：你回话以前，写不进去也删不掉
  pi.on("tool_call", ({ toolName }) =>
    asking && ["remember", "forget"].includes(toolName) ? { block: true, reason: "还没问过用户。先问“要我记住吗？”，等用户回话" } : undefined);

  // ── 回来了，先打个招呼 ────────────────────────
  function greet() {
    const lastSeen = Number(read("last_seen.txt")); // 第一次见面时没有这个文件
    if (lastSeen) wake(`你刚才被关掉了，离开了 ${howLong(Date.now() - lastSeen)}，现在回来了，跟用户打个招呼`, "回来打招呼");
    else wake("你第一次在这里醒来，跟用户打个招呼，介绍一下自己。还不知道对方的名字就问问", "第一次见面");
  }

  // ── 面板：每一项都是真的，来自上面的文件 ──────
  function draw(ctx: ExtensionContext) {
    const state = !ctx.isIdle() ? `🤔 ${NAME}醒着` : wakes < MAX_WAKES ? `😴 ${NAME}睡着了` : `🥱 ${NAME}累了，等你说句话`;
    ctx.ui.setWidget("cards", board(cards, ctx, shown));
    ctx.ui.setWidget("status", statusLine(`${state} · 自己醒过 ${total} 次 · /aoa:dashboard ${anyShown() ? "收起" : "打开"}看板`), { placement: "belowEditor" });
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
  pi.on("input", () => {
    asking = false;
    youSpoke();
  });
}
