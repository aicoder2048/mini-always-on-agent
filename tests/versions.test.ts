// 离线测试：假的 Pi、假的时钟、假的 say / osascript，不调用模型。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, mock, test } from "node:test";
import { stripVTControlCharacters } from "node:util";

// 扩展在 Pi 里能直接用 pi-tui；测试时到装好的 Pi 里去找它
const piHome = createRequire(realpathSync(spawnSync("which", ["pi"], { encoding: "utf8" }).stdout.trim()));
registerHooks({
  resolve: (name, context, next) =>
    name === "@earendil-works/pi-tui" ? next(name, { ...context, parentURL: `file://${piHome.resolve.paths("x")![0]}/x.js` }) : next(name, context),
});
const { Markdown, visibleWidth, setCapabilityOverrides, resetCapabilitiesCache } = await import("@earendil-works/pi-tui");

const root = process.cwd();
let home: string;
let copy = 0;
const at = (name: string) => join(home, name);
const text = (name: string) => (existsSync(at(name)) ? readFileSync(at(name), "utf8") : "");
const MEMORY = "four-corners/context/memory.md";
const MINUTE = 60_000;

beforeEach(() => {
  // 每项测试都搬进一个临时文件夹，不碰你真正的阿灯
  const room = mkdtempSync(join(tmpdir(), "adeng-"));
  home = join(room, "home");
  mkdirSync(home);
  for (const name of ["models", "prompts", "tools"]) cpSync(join(root, "four-corners", name), join(room, "four-corners", name), { recursive: true });
  mkdirSync(join(room, "four-corners/context"));
  writeFileSync(join(room, MEMORY), "# 你的记忆\n");
  writeFileSync(at("timer.txt"), "0\n"); // 默认关掉定时闲聊，要测的自己打开
  process.chdir(room);
  mock.timers.enable({ apis: ["setInterval", "Date"], now: new Date("2026-12-27T10:00:00") });
  online({}); // 默认没有网
});
afterEach(async () => {
  await settle(); // 等热榜取完，再离开临时文件夹
  mock.restoreAll();
  mock.timers.reset();
  process.chdir(root);
});

// 假的网：网址里有这个词，就回这段内容；别的都连不上
const online = (pages: Record<string, unknown>) =>
  mock.method(globalThis, "fetch", async (url: any) => {
    const page = Object.entries(pages).find(([word]) => String(url).includes(word))?.[1];
    if (page === undefined) throw new Error("没有网");
    return new Response(typeof page === "string" ? page : JSON.stringify(page));
  });
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((done) => setImmediate(done));
};
const PAGES = {
  hotword: { top_list: [{ show_name: "置顶的大事" }], list: [{ show_name: "显卡\n开核｜教程" }, { show_name: "猫会后空翻" }] },
  popular: { data: { list: [{ title: "地球是蛋糕做的", bvid: "BV1" }] } },
  "news.google": `<rss><channel><title>科技</title><item><title>微信&amp;QQ 云备份 - 驱动之家</title><link>https://g.cn/1</link></item></channel></rss>`,
  algolia: { hits: [{ title: "Ladybird on Windows", url: "https://l.dev", objectID: "9" }, { title: "Ask HN: why?", objectID: "10" }] },
};

// 照着 justfile 装：看看这一版真正用了哪些 -e 文件
function extensions(version: number) {
  const command = spawnSync("just", ["--dry-run", `v${version}`], { encoding: "utf8", cwd: root }).stderr;
  return [...command.matchAll(/-e (\S+)/g)].map((match) => match[1]).filter((path) => !path.includes("web-access")); // 上网是别人写的扩展，这里不测
}

// greet: true 保留开机时的招呼；默认先让它打完招呼，再开始测
async function boot(version: number, { greet = false, reason = "startup" } = {}) {
  const handlers: Record<string, Function[]> = {};
  const tools: Record<string, any> = {};
  const commands: Record<string, any> = {};
  let popup: any; // 正开着的浮窗
  const wakes: string[] = [];
  let idle = true;
  const memoryAtBoot = version >= 3 ? `\n<addendum>\n${readFileSync(MEMORY, "utf8")}\n</addendum>` : ""; // Pi 只在开机时读一次
  const widgets: Record<string, string> = {}; // 每个 widget 画出来的字
  const drawn: Record<string, any> = {}; // 每个 widget 本身，用来换个大小再画
  const paint: Record<string, any> = {}; // 聊天窗里怎么画：叫醒、工具
  const messages: any[] = [];
  const told: string[] = []; // 弹出来的提示
  const entries: any[] = []; // 只画在聊天窗里、不发给模型的
  let below = ""; // 放在输入框下面的是哪个
  let corners: any;
  // 发给大模型之前，Pi 会先发 context 事件
  const chat: any[] = [{ role: "user", content: [{ type: "text", text: "现在\n几点？" }] }];
  process.argv = ["pi", ...extensions(version)]; // 看板从启动命令里认出是哪一版
  const ctx = {
    isIdle: () => idle,
    model: { id: "deepseek-flash" },
    getSystemPrompt: () => `${readFileSync("four-corners/prompts/persona.system.md", "utf8")}\n${memoryAtBoot}`,
    sessionManager: { buildSessionProjection: () => ({ messages: chat }) },
    getContextUsage: () => ({ tokens: 1234 }),
    ui: {
      setWidget: (name: string, content: any, options: any) => {
        if (name === "four-corners") corners = content;
        else widgets[name] = (drawn[name] = content)({ terminal: { rows: 60 } }).render(100).map(stripVTControlCharacters).join("\n");
        if (options?.placement === "belowEditor") below = name;
      },
      notify: (words: string) => told.push(words),
      setHiddenThinkingLabel: (words: string) => (paint.thinking = words),
      custom: async (make: any) => {
        popup = make({ terminal: { rows: 24 }, requestRender() {} }, {}, {}, () => (popup = undefined));
      },
    },
  };
  const pi = {
    on: (name: string, fn: Function) => (handlers[name] ??= []).push(fn),
    registerTool: (tool: any) => (tools[tool.name] = tool),
    getActiveTools: () => Object.keys(tools),
    getAllTools: () => Object.values(tools),
    registerCommand: (name: string, command: any) => (commands[name] = command),
    getThinkingLevel: () => "high",
    registerMessageRenderer: (name: string, fn: Function) => (paint[name] = fn),
    registerToolRenderer: (fn: Function) => (paint.tool = fn),
    registerMarkdownTransformer: (fn: Function) => (paint.chat = fn),
    registerEntryRenderer: (name: string, fn: Function) => (paint[name] = fn),
    appendEntry: (name: string, data: any) => entries.push({ name, data }),
    sendMessage: (message: any, options: any) => {
      assert.equal(options.triggerTurn, true);
      wakes.push(message.content);
      messages.push(message);
      chat.push({ role: "custom", customType: message.customType, content: message.content });
      idle = false;
    },
  };
  for (const path of extensions(version)) (await import(`../${path}?${copy++}`)).default(pi);
  const emit = (name: string, event: any = {}) => handlers[name]?.map((fn) => fn(event, ctx));
  emit("session_start", { reason });
  const agent = {
    wakes,
    emit,
    panel: () => widgets.cards,
    messages,
    paint,
    drawChat: (width: number): string[] => drawn.cards().render(width),
    commands: () => Object.keys(commands),
    open: (name: string) => commands[`aoa:${name}`].handler("", ctx),
    popup: (width = 90): string[] | undefined => popup?.render(width).map(stripVTControlCharacters),
    press: (key: string) => popup.handleInput(key),
    told,
    entries,
    complete: (typed: string) => commands["aoa:dashboard"].getArgumentCompletions(typed)?.map((it: any) => it.value),
    dashboard: (args = "") => commands["aoa:dashboard"].handler(args, ctx),
    status: () => widgets[below],
    reply: (message: any) => chat.push(message), // 大模型的回答，还没再发出去
    say: (...messages: any[]) => (chat.push(...messages), emit("context", { messages: chat })),
    corners: (width: number): string[] => corners().render(width),
    use: (name: string, args: any) => tools[name].execute("1", args, undefined, undefined, ctx),
    busy: () => (idle = false),
    finish(stopReason = "stop", said = "", ...before: any[]) {
      emit("agent_end", { messages: [...before, { role: "assistant", stopReason, content: [{ type: "text", text: said }] }] });
      idle = true;
    },
    quit: () => emit("session_shutdown"),
  };
  if (version >= 3 && !greet) {
    agent.finish();
    pass(1_000);
    agent.emit("input");
    wakes.length = 0;
  }
  return agent;
}
// 一秒一秒地走：假时钟一次跳太远，中间每次检查看到的都会是终点时间
const pass = (ms: number) => {
  for (let gone = 0; gone < ms; gone += 1000) mock.timers.tick(1000);
};
const WOKEN = { role: "custom", customType: "叫醒", content: "你醒了。来闲聊" }; // 这一轮是闹钟叫醒的
const USER = { role: "user", content: [{ type: "text", text: "到时候提醒我" }] }; // 这一轮是你说的话
const note = (what: string) => writeFileSync(at("inbox.md"), `${text("inbox.md")}- [ ] ${what}\n`);

test("v0 只有四大基石：没有记忆，也没有让它一直在的扩展", () => {
  const command = spawnSync("just", ["--dry-run", "v0"], { encoding: "utf8", cwd: root }).stderr;
  for (const path of ["four-corners/models/model.txt", "four-corners/prompts/persona.system.md", "four-corners/tools/v0.txt"]) {
    assert.ok(command.includes(path) && existsSync(join(root, path)), path);
  }
  assert.doesNotMatch(command, /extensions\/v\d|memory/);
});

for (const version of [0, 1, 2, 3, 4]) {
  test(`v${version} 装进来的工具都在清单上，没有多也没有少`, async () => {
    const command = spawnSync("just", ["--dry-run", `v${version}`], { encoding: "utf8", cwd: root }).stderr;
    const list = command.match(/four-corners\/tools\/v\d\.txt/)![0];
    const named = readFileSync(list, "utf8").split("\n").filter((line) => /^[a-z]/.test(line) && !["web_search", "fetch_content"].includes(line));
    const installed: string[] = [];
    const pi = { on() {}, registerCommand() {}, registerMessageRenderer() {}, registerToolRenderer() {}, registerMarkdownTransformer() {}, registerEntryRenderer() {}, registerTool: (tool: any) => installed.push(tool.name) };
    for (const path of extensions(version)) (await import(`../${path}?${copy++}`)).default(pi);
    assert.deepEqual(installed.sort(), named.sort());
  });
}

for (const version of [1, 2, 3, 4]) {
  test(`v${version} 闹钟到点只叫一次`, async () => {
    const a = await boot(version);
    await a.use("set_alarm", { minutes: 1, what: "闲聊" });
    pass(59_000);
    assert.equal(a.wakes.length, 0);
    pass(1_000);
    assert.match(a.wakes[0], /闲聊/);
    a.finish();
    pass(30_000);
    assert.equal(a.wakes.length, 1);
    a.quit();
  });

  test(`v${version} 你一直不说话，最多自己醒 20 次，说话后继续`, async () => {
    const a = await boot(version);
    a.reply(WOKEN); // 下面的闹钟都是它自己约的
    for (let i = 0; i < 25; i++) {
      await a.use("set_alarm", { minutes: 0.1, what: `第 ${i} 件` });
      pass(8_000);
      a.finish();
    }
    pass(1_000);
    assert.equal(a.wakes.length, 20);
    assert.match(a.status(), /累了/);
    a.emit("input");
    pass(1_000);
    assert.ok(a.wakes.length > 20);
    assert.match(a.status(), /自己醒过 2[1-9] 次/); // 你说话后不归零，接着数
    a.quit();
  });
}

// 让它一直自己醒，醒到累了为止。收件箱里还压着几件闹钟的事
async function tire(a: Awaited<ReturnType<typeof boot>>) {
  a.reply(WOKEN);
  for (let i = 0; i < 25; i++) {
    await a.use("set_alarm", { minutes: 0.1, what: `第 ${i} 件` });
    pass(8_000);
    a.finish();
  }
  pass(1_000);
  assert.match(a.status(), /累了/);
}

for (const version of [1, 2, 3, 4]) {
  test(`v${version} 你亲口约的提醒，累了也会响`, async () => {
    const a = await boot(version);
    a.reply(USER);
    await a.use("set_alarm", { minutes: 10, what: "喝水" });
    await tire(a);
    assert.ok(!a.wakes.some((wake) => wake.includes("喝水")));
    for (let i = 0; i < 450; i++) pass(1_000), a.finish(); // 前面还压着几件，多等一会儿
    assert.equal(a.wakes.filter((wake) => wake.includes("喝水")).length, 1);
    a.quit();
  });

  test(`v${version} 你约的提醒响了，它自己接着约，还是会累`, async () => {
    const a = await boot(version);
    a.reply(USER);
    for (let i = 0; i < 60; i++) {
      await a.use("set_alarm", { minutes: 0.1, what: "再来一次" });
      pass(8_000);
      a.finish();
    }
    pass(1_000);
    assert.match(a.status(), /累了/);
    assert.ok(a.wakes.length <= 21);
    a.quit();
  });

  test(`v${version} 累了的时候，闹钟卡片说歇着，不说 0 秒后`, async () => {
    const a = await boot(version);
    writeFileSync(at("timer.txt"), "1");
    await tire(a);
    pass(2 * MINUTE);
    assert.match(a.panel(), /每 1 分钟闲聊：歇着，等你说话/);
    assert.doesNotMatch(a.panel(), / 0 秒后/);
    a.emit("input");
    pass(1_000);
    assert.match(a.panel(), /每 1 分钟闲聊：\d+ 秒后/);
    a.quit();
  });
}

for (const version of [2, 3, 4]) {
  test(`v${version} 纸条里约的提醒，也算你约的`, async () => {
    const a = await boot(version);
    note("10:00:00 纸条｜十分钟后提醒我喝水");
    pass(1_000);
    await a.use("set_alarm", { minutes: 10, what: "喝水" });
    a.finish();
    assert.equal(JSON.parse(text("alarms.json"))[0].asked, true);
    a.quit();
  });
}

for (const version of [2, 3, 4]) {
  test(`v${version} 累了以后来了纸条，等于你说了句话：接着做，不会卡住`, async () => {
    const a = await boot(version);
    await tire(a);
    note("10:05:00 纸条｜写小说");
    for (let i = 0; i < 10; i++) pass(1_000), a.finish();
    pass(1_000);
    assert.match(text("inbox.md"), /- \[x\] 10:05:00 纸条｜写小说/);
    assert.doesNotMatch(a.status(), /累了/);
    a.quit();
  });

  test(`v${version} 一口气塞 30 张纸条，全都做完`, async () => {
    const a = await boot(version);
    for (let i = 0; i < 30; i++) note(`10:00:00 纸条｜第 ${i} 张`);
    for (let i = 0; i < 35; i++) pass(1_000), a.finish();
    pass(1_000);
    assert.equal(text("inbox.md").match(/- \[x\] /g)!.length, 30);
    a.quit();
  });

  test(`v${version} 纸条一直出错，最多也只试 20 次`, async () => {
    const a = await boot(version);
    note("10:00:00 纸条｜写小说");
    for (let i = 0; i < 30; i++) pass(62_000), a.finish("error");
    assert.equal(a.wakes.length, 20);
    a.quit();
  });
}

for (const version of [2, 3, 4]) {
  test(`v${version} 按 Esc 算做完了`, async () => {
    const a = await boot(version);
    note("甲");
    pass(1_000);
    a.finish("aborted");
    pass(1_000);
    assert.match(text("inbox.md"), /- \[x\] 甲/);
    a.quit();
  });
}

test("v3 第一次见面就先开口，但不说“我回来了”", async () => {
  const a = await boot(3, { greet: true });
  pass(5_000);
  assert.equal(a.wakes.length, 1);
  assert.match(a.wakes[0], /第一次在这里醒来/);
  assert.doesNotMatch(a.wakes[0], /离开了/);
  a.quit();
});

test("v3 关掉再开：先打招呼，再补上错过的约定，记忆也在", async () => {
  const before = await boot(3);
  await before.use("remember", { text: "用户叫小明" });
  await before.use("set_alarm", { minutes: 2, what: "写作业" });
  before.quit();
  pass(6 * MINUTE);
  const after = await boot(3, { greet: true });
  pass(3_000);
  assert.equal(after.wakes.length, 1);
  assert.match(after.wakes[0], /离开了 6 分钟/);
  after.finish();
  pass(1_000);
  assert.match(after.wakes[1], /写作业（原定 10:02:0\d，晚了 4 分钟）/);
  assert.match(readFileSync(MEMORY, "utf8"), /- 2026-12-27 用户叫小明/);
  assert.match(after.panel(), /文件里 1 条 · 开机装进 1 条/);
  const command = spawnSync("just", ["--dry-run", "v3"], { encoding: "utf8", cwd: root }).stderr;
  assert.ok(command.includes(`--append-system-prompt ${MEMORY}`));
  after.quit();
});

test("v3 输入 /reload：不打招呼，约定和任务照常", async () => {
  const before = await boot(3);
  await before.use("set_alarm", { minutes: 1, what: "写作业" });
  before.quit();
  const after = await boot(3, { greet: true, reason: "reload" });
  pass(30_000);
  assert.equal(after.wakes.length, 0);
  pass(31_000);
  assert.match(after.wakes[0], /写作业/);
  after.quit();
});

test("v3 定时闲聊：记忆空着就随机挑，有记忆就聊你喜欢的", async () => {
  topics("太空");
  const a = await boot(3);
  writeFileSync(at("timer.txt"), "1");
  pass(MINUTE);
  assert.match(a.wakes[0], /聊聊：太空。/);
  a.finish();
  await a.use("remember", { text: "用户喜欢恐龙" });
  pass(MINUTE);
  assert.match(a.wakes[1], /聊聊：记忆里我喜欢的东西。/);
  a.quit();
});

for (const version of [0, 1, 2, 3, 4]) {
  test(`v${version} 四大基石看板：右上角是文件，最下面是命令`, async () => {
    const a = await boot(version);
    const box = a.corners(80).map(stripVTControlCharacters);
    const more = version ? 4 : 3; // v0 没有“叫醒它的”那行
    assert.equal(box.length, 9 + more);
    assert.match(box[0], /^ 大模型 +models\/model\.txt .*系统提示词 +prompts\/persona\.system\.md/);
    assert.match(box[1], /^   deepseek-flash · 思考 high.*阿灯是谁、怎么说话 · \d+ 字/); // 内容比标题缩进两格
    assert.match(box[2], /^ +$/); // 命令上面空一行
    assert.match(box[3], /^   \/aoa:model .*\/aoa:system-prompt/);
    assert.match(box[4], new RegExp(`上下文 +context/ .*工具 +tools/v${version}\\.txt`));
    assert.match(box[5], /^   部分 +│ ?多少 +║ ?部分 +│ ?多少 .*look_clock/);
    assert.match(box[6], /^   ─+┼─+╫─+┼─+ /);
    const rows = box.slice(7, 7 + more).join("\n");
    assert.match(rows, /系统提示词 ?│ ?\d+ 字 ?║ ?你说的 +│ ?1 条/);
    assert.match(rows, /token 总数 ?│ ?1\.2k/);
    assert.match(rows, /║ ?它说的 +│ ?0 条[^]*║ ?工具结果 ?│ ?0 条/);
    assert.equal(/记忆 +│ ?0 条/.test(rows), version >= 3);
    assert.equal(/║ ?叫醒它的 ?│ ?\d 条/.test(rows), version >= 1);
    assert.doesNotMatch(rows, /大模型/); // 80 列放不下“从哪来”
    assert.match(a.corners(140).map(stripVTControlCharacters).join("\n"), /persona\.system\.md ?║ ?你说的 +│ ?1 条 ?│ ?你打的字[^]*它说的 +│ ?0 条 ?│ ?大模型/);
    assert.match(box[8 + more], /\/aoa:context .*\/aoa:tools/);
    a.quit();
  });

  test(`v${version} 看板上写的命令都能打开浮窗，没有多也没有少`, async () => {
    const a = await boot(version);
    const shown = [...a.corners(100).map(stripVTControlCharacters), a.panel() ?? ""].join("\n").match(/aoa:[a-z-]+/g)!;
    assert.deepEqual(shown.sort(), a.commands().filter((name) => name !== "aoa:dashboard").sort()); // 开关不是卡片，另外测
    assert.equal(shown.length, [4, 5, 6, 8, 9][version]);
    for (const name of shown) {
      await a.open(name.slice(4));
      for (const width of [30, 80, 200]) for (const line of a.popup(width)!) assert.equal(visibleWidth(line), width);
      a.press("\x1b");
      assert.equal(a.popup(), undefined);
    }
    a.quit();
  });
}

test("Memory 浮窗：显示 memory.md，还没装进去的有 🆕", async () => {
  writeFileSync(MEMORY, "# 你的记忆\n- 用户喜欢恐龙\n");
  const a = await boot(3);
  await a.use("remember", { text: "用户养了猫" });
  pass(1_000);
  assert.match(a.panel(), /文件里 2 条 · 开机装进 1 条/);
  assert.match(a.corners(80).map(stripVTControlCharacters).join("\n"), /记忆 +│ ?1 条/);
  await a.open("memory");
  const text = a.popup()!.join("\n");
  assert.match(text, /用户喜欢恐龙 *$/m);
  assert.match(text, /用户养了猫 🆕/);
  a.quit();
});

test("remember 自动在前面写上今天的日期", async () => {
  const a = await boot(3);
  await a.use("remember", { text: "用户喜欢\n恐龙" });
  assert.equal(readFileSync(MEMORY, "utf8"), "# 你的记忆\n- 2026-12-27 用户喜欢 恐龙\n");
  a.quit();
});

test("forget 只删说中的那一条；没有日期的旧记忆也能删", async () => {
  writeFileSync(MEMORY, "# 你的记忆\n- 用户叫小明\n- 2026-12-01 用户喜欢下象棋\n- 2026-12-02 用户喜欢恐龙\n");
  const a = await boot(3);
  const forget = async (text: string) => (await a.use("forget", { text })).content[0].text;
  assert.match(await forget("喜欢下象棋"), /忘掉了：2026-12-01 用户喜欢下象棋/);
  assert.match(await forget("- 用户叫小明"), /忘掉了/);
  assert.equal(readFileSync(MEMORY, "utf8"), "# 你的记忆\n- 2026-12-02 用户喜欢恐龙\n");
  a.quit();
});

test("forget 说得不清楚就一条都不删，把现有的记忆列给它看", async () => {
  const before = "# 你的记忆\n- 2026-12-01 用户喜欢下象棋\n- 2026-12-02 用户喜欢恐龙\n";
  writeFileSync(MEMORY, before);
  const a = await boot(3);
  for (const text of ["用户喜欢", "用户养了猫", "", " - "]) {
    const answer = (await a.use("forget", { text })).content[0].text;
    assert.match(answer, /没有删[^]*下象棋[^]*恐龙/);
    assert.equal(readFileSync(MEMORY, "utf8"), before);
  }
  a.quit();
});

test("闹钟和收件箱的浮窗：开着也会跟着变", async () => {
  const a = await boot(2);
  await a.use("set_alarm", { minutes: 2, what: "喂猫" });
  await a.open("alarm");
  assert.match(a.popup()!.join("\n"), /10:02:00（120 秒后）喂猫/);
  pass(10_000);
  assert.match(a.popup()!.join("\n"), /110 秒后/);
  await a.open("inbox");
  note("10:00:00 纸条｜写文章");
  pass(1_000);
  assert.match(a.popup()!.join("\n"), /在做 1[^]*写文章/);
  a.quit();
});

test("v0 输入框下面也有状态：开始想就醒着，做完就睡着", async () => {
  const a = await boot(0);
  assert.match(a.status(), /睡着了 · 等你说话/);
  a.emit("agent_start");
  assert.match(a.status(), /醒着/);
  a.emit("agent_settled");
  assert.match(a.status(), /睡着了/);
  a.quit();
});

test("上下文浮窗：整包原文，不总结，标出最后一次发到哪里", async () => {
  const a = await boot(0);
  a.say();
  a.say(
    { role: "assistant", content: [{ type: "thinking", thinking: "想一想" }, { type: "toolCall", name: "look_clock", arguments: {} }] },
    { role: "toolResult", content: [{ type: "text", text: "🕙 10:00:00\n星期日" }] },
  );
  a.reply({ role: "assistant", content: [{ type: "text", text: "十点啦" }] });
  await a.open("context");
  let all = a.popup()!.join("\n");
  while (!/\b(\d+) \/ \1 行/.test(a.popup()!.at(-2)!)) a.press(" "), (all += a.popup()!.join("\n"));
  assert.match(all, /1 · 工具说明[^]*"name": "look_clock"[^]*看现在的日期和时间[^]*2 · 系统提示词[^]*阿灯[^]*3 · 你[^]*几点？[^]*4 · 阿灯[^]*请求用工具 look_clock[^]*5 · 工具结果[^]*10:00:00[^]*第 2 次发送到这里为止[^]*6 · 阿灯[^]*十点啦/);
  assert.doesNotMatch(all, /想一想|多少|从哪来/);
  a.quit();
});

test("上下文浮窗：闹钟到点，里面有叫醒它的那句", async () => {
  topics("恐龙");
  writeFileSync(at("timer.txt"), "1");
  const a = await boot(1);
  pass(MINUTE);
  a.say();
  await a.open("context");
  a.press("\x1b[F");
  assert.match(a.popup()!.join("\n"), /4 · 叫醒[^]*聊聊：恐龙/);
  a.quit();
});

test("四大基石看板：提示词里有 emoji 或很长，卡片也对齐、不超宽", async () => {
  writeFileSync("four-corners/prompts/persona.system.md", `你叫「小恐龙🦖」，👨‍👩‍👧 ❤️ ${"很长".repeat(50)}\n`);
  const a = await boot(3);
  a.say({ role: "user", content: "👨‍👩‍👧 ❤️ 很长很长".repeat(9) });
  for (const width of [25, 40, 79, 80, 200]) {
    for (const line of a.corners(width).filter(Boolean)) assert.equal(visibleWidth(line), width);
  }
  assert.deepEqual(a.corners(20), []);
  a.quit();
});

test("四大基石看板：四张卡片背景各不相同，标题另有底色，背景色中间不断", async () => {
  const a = await boot(3);
  const cards = a.corners(80).filter(Boolean).flatMap((line) => line.match(/\x1b\[.*?\x1b\[0m/g)!);
  assert.equal(new Set(cards.map((card) => card.match(/48;5;(\d+)/)![1])).size, 8);
  for (const card of cards) assert.equal(card.split("\x1b[").length - 1, 2); // 只有开头上色、结尾还原
  a.quit();
});

for (const version of [1, 2, 3]) {
  test(`v${version} 约好闲聊：到点把主题填进模板，别的约定不带模板`, async () => {
    writeFileSync("four-corners/prompts/smalltalk.user.md", "聊聊：{{topic}}。\n只问一个问题\n");
    const a = await boot(version);
    const wakeFor = async (alarm: any) => {
      const before = a.wakes.length;
      await a.use("set_alarm", { minutes: 0.1, ...alarm });
      pass(7_000);
      a.finish();
      pass(1_000);
      assert.equal(a.wakes.length, before + 1);
      return a.wakes[before];
    };
    assert.match(await wakeFor({ what: "找用户闲聊", topic: "恐龙" }), /聊聊：恐龙。 只问一个问题/);
    assert.match(await wakeFor({ what: "找用户闲聊", topic: "" }), /聊聊：一个你好奇的问题。/);
    assert.doesNotMatch(await wakeFor({ what: "写作业" }), /聊聊|只问一个问题|undefined/);
    a.quit();
  });
}

test("v3 约好闲聊后关掉再开：主题还在", async () => {
  const before = await boot(3);
  await before.use("set_alarm", { minutes: 2, what: "找用户闲聊", topic: "恐龙" });
  before.quit();
  pass(4 * MINUTE);
  cpSync(join(root, "four-corners/prompts/smalltalk.user.md"), "four-corners/prompts/smalltalk.user.md");
  const after = await boot(3, { greet: true });
  after.finish();
  pass(1_000);
  assert.match(after.wakes[1], /聊聊：恐龙。/);
  after.quit();
});

const topics = (...list: string[]) => writeFileSync("four-corners/prompts/topics.txt", `# 说明\n${list.join("\n")}\n`);

test("v1 每分钟找你闲聊一次，主题从清单里挑，还要先看钟", async () => {
  topics("恐龙");
  writeFileSync(at("timer.txt"), "1");
  const a = await boot(1);
  for (let i = 1; i <= 3; i++) {
    pass(59_000);
    assert.equal(a.wakes.length, i - 1);
    pass(1_000);
    assert.match(a.wakes[i - 1], /聊聊：恐龙。.*look_clock/);
    a.finish();
  }
  a.quit();
});

for (const version of [1, 2, 3, 4]) {
  test(`v${version} 约好的事一件一行，先到的在前，最多列 3 件`, async () => {
    const a = await boot(version);
    assert.match(a.panel(), /约好的事：没有/);
    await a.use("set_alarm", { minutes: 2, what: "喂猫" });
    await a.use("set_alarm", { minutes: 1, what: "写作业" });
    pass(1_000);
    assert.match(a.panel(), /⏰ 59 秒后：写作业[^\n]*\n +⏰ 119 秒后：喂猫/);
    assert.doesNotMatch(a.panel(), /还有/);
    await a.use("set_alarm", { minutes: 3, what: "很长".repeat(30) });
    await a.use("set_alarm", { minutes: 4, what: "看书" });
    pass(1_000);
    assert.match(a.panel(), /…[^\n]*\n +还有 1 件/);
    assert.equal(new Set(a.panel().split("\n").filter(Boolean).map(visibleWidth)).size, 1); // 左右两张对齐
    a.quit();
  });
}

test("v1 没有 timer.txt 就按 1 分钟；乱写也按 1 分钟", async () => {
  for (const content of ["", "快一点"]) {
    writeFileSync(at("timer.txt"), content);
    const a = await boot(1);
    pass(MINUTE);
    assert.equal(a.wakes.length, 1);
    a.quit();
  }
});

for (const version of [1, 2, 3, 4]) {
  test(`v${version} 闹钟能热更新：改快、改慢、关掉，都不用重启`, async () => {
    writeFileSync(at("timer.txt"), "10");
    const a = await boot(version);
    pass(20_000);
    assert.match(a.panel(), /每 10 分钟闲聊：(580|579) 秒后/);
    writeFileSync(at("timer.txt"), "0.5");
    pass(10_000);
    assert.equal(a.wakes.length, 1);
    a.finish();
    writeFileSync(at("timer.txt"), "0");
    pass(5 * MINUTE);
    assert.equal(a.wakes.length, 1);
    assert.match(a.panel(), /闲聊：关着/);
    a.quit();
  });
}

test("v1 正忙时到了闲聊时间，忙完再聊", async () => {
  writeFileSync(at("timer.txt"), "1");
  const a = await boot(1);
  a.busy();
  pass(90_000);
  assert.equal(a.wakes.length, 0);
  a.finish();
  pass(1_000);
  assert.equal(a.wakes.length, 1);
  a.quit();
});

for (const version of [2, 3]) {
  test(`v${version} 长任务做到一半，报时和闲聊都在排队，一件一件做完`, async () => {
    topics("恐龙");
    const a = await boot(version);
    note("10:00:00 纸条｜写一篇 500 字的文章");
    pass(1_000);
    assert.match(a.wakes[0], /写一篇 500 字的文章/);
    note("10:00:01 纸条｜报时");
    note("10:00:02 纸条｜闲聊");
    pass(5_000);
    assert.equal(a.wakes.length, 1);
    assert.match(text("inbox.md"), /- \[~\] .*文章\n- \[ \] .*报时\n- \[ \] .*闲聊\n/);
    assert.match(a.panel(), /等待 2 · 在做 1 · 做完 0/);
    a.finish();
    pass(1_000);
    assert.match(a.wakes[1], /报时/);
    assert.doesNotMatch(a.wakes[1], /闲聊|聊聊/);
    a.finish();
    pass(1_000);
    assert.match(a.wakes[2], /聊聊：恐龙。/);
    a.finish();
    pass(1_000);
    assert.equal(text("inbox.md").match(/- \[x\] .*（\d+:\d+:\d+ 做完）/g)!.length, 3);
    assert.match(a.panel(), /等待 0 · 在做 0 · 做完 3/);
    a.quit();
  });
}

test("v2 任务名字很长，跳过的提示也看得见", async () => {
  writeFileSync(at("timer.txt"), "1");
  const a = await boot(2);
  note(`10:00:00 纸条｜${"很长".repeat(60)}`);
  pass(3 * MINUTE);
  assert.match(a.panel(), /闲聊已在排队，后来 2 次跳过/);
  a.quit();
});

for (const version of [2, 3, 4]) {
  test(`v${version} 忙很久，定时闲聊只排一次队`, async () => {
    writeFileSync(at("timer.txt"), "1");
    const a = await boot(version);
    a.busy();
    pass(5 * MINUTE);
    assert.equal(text("inbox.md").match(/闹钟｜闲聊/g)!.length, 1);
    assert.match(a.panel(), /闲聊已在排队，后来 4 次跳过/); // 没重复放，也要让人看得见
    await a.open("inbox");
    assert.match(a.popup()!.join("\n"), /后来 4 次跳过/);
    a.finish();
    pass(1_000);
    assert.doesNotMatch(a.panel(), /跳过/); // 轮到它了，这句就没了
    a.finish();
    pass(MINUTE);
    a.finish();
    assert.doesNotMatch(a.panel(), /跳过/);
    a.quit();
  });
}

for (const version of [2, 3, 4]) {
  test(`v${version} 模型出错，任务放回去排队，一分钟后再做`, async () => {
    const a = await boot(version);
    note("甲");
    pass(1_000);
    a.finish("error");
    pass(50_000);
    assert.equal(a.wakes.length, 1);
    assert.match(text("inbox.md"), /- \[ \] 甲/);
    pass(12_000);
    assert.equal(a.wakes.length, 2);
    a.quit();
  });
}

test("v2 做到一半被关掉，重开后重新做，不会丢", async () => {
  const before = await boot(2);
  note("甲");
  pass(1_000);
  before.quit();
  assert.match(text("inbox.md"), /- \[~\] 甲/);
  const after = await boot(2);
  assert.match(after.wakes[0], /甲/);
  after.quit();
});

test("v2 别人的话里提到闲聊，不会被当成闲聊任务", async () => {
  const a = await boot(2);
  note("10:00:00 纸条｜小红说：明天一起闲聊");
  pass(1_000);
  assert.match(a.wakes[0], /小红说：明天一起闲聊/);
  assert.doesNotMatch(a.wakes[0], /聊聊：/);
  a.quit();
});

test("看时间：钟面和时间对得上", async () => {
  const a = await boot(0);
  const seen = async (time: string) => (mock.timers.setTime(new Date(`2026-12-27T${time}`).getTime()), (await a.use("look_clock", {})).content[0].text);
  assert.match(await seen("15:01:08"), /^🕒 15:01:08\n.*2026/);
  assert.match(await seen("15:30:00"), /^🕞/);
  assert.match(await seen("23:59:00"), /^🕦/);
  a.quit();
});

test("just notes 一次塞好几张：不写内容就塞演示的四张，写了就一项一张", () => {
  const notes = (...items: string[]) => {
    writeFileSync(at("inbox.md"), "");
    const run = spawnSync("just", ["--justfile", join(root, "justfile"), "--working-directory", process.cwd(), "notes", ...items], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return text("inbox.md").trim().split("\n").map((line) => line.replace(/^- \[ \] \d\d:\d\d:\d\d 纸条｜/, ""));
  };
  assert.deepEqual(notes(), ["写一万字小说", "报时", "讲一个恐龙笑话", "闲聊"]);
  assert.deepEqual(notes("报时", "讲 100% 好笑的 $HOME 笑话"), ["报时", "讲 100% 好笑的 $HOME 笑话"]);
});

test("just notes-write 一行一张：发送才塞进去，能撤回，能取消", () => {
  const type = (...typed: string[]) => {
    writeFileSync(at("inbox.md"), "");
    const run = spawnSync("just", ["--justfile", join(root, "justfile"), "--working-directory", process.cwd(), "notes-write"], { encoding: "utf8", input: typed.join("\n") });
    assert.equal(run.status, 0, run.stderr);
    return text("inbox.md").split("\n").filter(Boolean).map((line) => line.replace(/^- \[ \] \d+:\d\d:\d\d 纸条｜/, ""));
  };
  assert.deepEqual(type("写 500 字 作文", "", "报时", "/send", "不该有"), ["写 500 字 作文", "报时"]);
  assert.deepEqual(type("报时", "发送"), ["报时"]);
  assert.deepEqual(type("报时", "、send"), ["报时"]); // 中文输入法里 / 键打出来是顿号
  assert.deepEqual(type("报时", "打错了", "/undo", "/sned", "/send"), ["报时"]);
  assert.deepEqual(type("报时", "/quit"), []);
  assert.deepEqual(type("报时"), ["报时"]); // Ctrl+D 也是发送
  assert.deepEqual(type("/send"), []);
});

// ── v4：热门话题 ────────────────────────────────
// 让它闲聊一次：返回叫醒它的那段话，再按编号挑一条
async function chatOnce(a: Awaited<ReturnType<typeof boot>>, number: number) {
  const before = a.wakes.length;
  note("10:00:00 纸条｜闲聊");
  pass(1_000);
  assert.equal(a.wakes.length, before + 1);
  const picked = (await a.use("pick_topic", { number })).content[0].text;
  a.finish();
  pass(1_000);
  return { why: a.wakes[before], picked };
}

test("v4 四个热榜都看得懂，标题收拾干净，置顶的不要", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  pass(1_000);
  const { why } = await chatOnce(a, 1);
  for (const title of ["显卡 开核|教程（B站热搜）", "猫会后空翻（B站热搜）", "地球是蛋糕做的（B站热门视频）", "微信&QQ 云备份（Google 新闻·科技）", "Ladybird on Windows（Hacker News）", "Ask HN: why?（Hacker News）"]) assert.ok(why.includes(title), title);
  assert.doesNotMatch(why, /置顶|\{\{/);
  await a.open("hot-topics");
  assert.match(a.popup()!.join("\n"), /6 条热门/);
  a.quit();
});

test("v4 一个热榜坏了，别的照常，浮窗里写着哪个没拿到", async () => {
  online({ ...PAGES, hotword: "<html>不让看</html>", algolia: { hits: [] } });
  const a = await boot(4);
  await settle();
  pass(1_000);
  await a.open("hot-topics");
  assert.match(a.popup()!.join("\n"), /2 条热门[^]*没拿到：B站热搜、Hacker News/);
  a.quit();
});

test("v4 一小时取一次；全都没拿到，5 分钟后再试，先用上次存的", async () => {
  const net = online(PAGES);
  const a = await boot(4);
  await settle();
  assert.equal(net.mock.callCount(), 4);
  pass(59 * MINUTE);
  await settle();
  assert.equal(net.mock.callCount(), 4);
  const broken = online({});
  pass(2 * MINUTE);
  await settle();
  assert.equal(broken.mock.callCount(), 4);
  assert.match((await chatOnce(a, 1)).why, /猫会后空翻/);
  pass(3 * MINUTE);
  await settle();
  assert.equal(broken.mock.callCount(), 4);
  pass(2 * MINUTE);
  await settle();
  assert.equal(broken.mock.callCount(), 8);
  a.quit();
});

test("v4 没有网：退回 topics.txt，避开最近聊过的 3 个", async () => {
  topics("甲", "乙", "丙", "丁");
  const a = await boot(4);
  await settle();
  const seen: string[] = [];
  for (let i = 0; i < 12; i++) seen.push((await chatOnce(a, 1)).picked.match(/挑好了：(.)/)![1]);
  for (let i = 3; i < 12; i++) assert.ok(!seen.slice(i - 3, i).includes(seen[i]), seen.join(""));
  a.quit();
});

test("v4 聊过的不再出现，重开也一样；过了 7 天才能再聊", async () => {
  online(PAGES);
  const before = await boot(4);
  await settle();
  const { picked } = await chatOnce(before, 1);
  assert.match(picked, /挑好了：显卡 开核\|教程/);
  before.quit();
  const after = await boot(4);
  await settle();
  const { why } = await chatOnce(after, 1);
  assert.match(why, /候选[^]*猫会后空翻[^]*聊过的[^]*显卡 开核/);
  assert.doesNotMatch(why.split("聊过的")[0], /显卡/);
  after.quit();
  mock.timers.setTime(new Date("2027-01-05T10:00:00").getTime());
  const later = await boot(4);
  await settle();
  assert.match((await chatOnce(later, 1)).why.split("聊过的")[0], /显卡 开核/);
  later.quit();
});

test("v4 每次换一种聊法", async () => {
  online(PAGES);
  writeFileSync("four-corners/prompts/smalltalk-styles.txt", "# 说明\n猜一猜：先别说答案\n二选一：给两个选择\n");
  const a = await boot(4);
  await settle();
  const styles: string[] = [];
  for (let i = 0; i < 6; i++) styles.push((await chatOnce(a, 1)).why.match(/猜一猜：先别说答案|二选一：给两个选择/)![0]);
  for (let i = 1; i < 6; i++) assert.notEqual(styles[i], styles[i - 1]);
  a.quit();
});

test("v4 pick_topic 编号不对就不记，把候选再列一遍", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  for (const number of [0, 99, 1.5, NaN]) {
    const { picked } = await chatOnce(a, number);
    assert.match(picked, /没有这一条[^]*1\. /);
    assert.equal(text("smalltalk-topics.md"), "");
  }
  a.quit();
});

test("v4 指定了主题就聊指定的，也记进聊过的；约好闲聊没说主题，就聊热门", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  note("10:00:00 纸条｜闲聊：恐龙");
  pass(1_000);
  assert.match(a.wakes[0], /1\. 恐龙/);
  assert.doesNotMatch(a.wakes[0], /显卡|2\. /);
  await a.use("pick_topic", { number: 1 });
  assert.match(text("smalltalk-topics.md"), /｜恐龙｜/);
  a.finish();
  await a.use("set_alarm", { minutes: 0.1, what: "找用户闲聊", topic: "" });
  pass(8_000);
  assert.match(a.wakes[1], /显卡/);
  a.quit();
});

test("v4 定时闲聊放进收件箱的是热门话题，别的任务照旧", async () => {
  online(PAGES);
  writeFileSync(at("timer.txt"), "1");
  const a = await boot(4);
  await settle();
  pass(MINUTE);
  assert.match(text("inbox.md"), /闹钟｜闲聊：热门话题/);
  assert.match(a.wakes[0], /猫会后空翻/);
  a.finish();
  note("10:00:00 纸条｜报时");
  pass(1_000);
  assert.match(a.wakes[1], /轮到收件箱里的这件事：纸条｜报时/);
  await a.open("hot-topics");
  assert.match(a.popup()!.join("\n"), /聊过的|热榜/);
  a.quit();
});

// ── v4：闲聊正文的看板 ──────────────────────────
const SAID = "🕙 10:00:00\n\n🔥 猫会后空翻（B站热搜）\n\n💡 一只猫翻过去了。\n\n🔗 你喜欢猫。\n\n❓ 你见过吗？";
// 闲聊一次，说完一段话
async function speak(a: Awaited<ReturnType<typeof boot>>, said = SAID, { number = 1, stop = "stop", what = "闲聊" } = {}) {
  note(`10:00:00 纸条｜${what}`);
  pass(1_000);
  const result = number ? [{ role: "toolResult", toolName: "pick_topic", ...(await a.use("pick_topic", { number })) }] : [];
  a.finish(stop, said, ...result);
  pass(1_000);
}

test("v4 闲聊看板：说完就显示正文，重开还在", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  assert.match(a.panel(), /还没聊过/);
  await speak(a);
  assert.match(a.panel(), /🔥 猫会后空翻[^]*💡 一只猫[^]*❓ 你见过吗/);
  assert.doesNotMatch(a.panel(), /10:00:00/); // 标题栏已经有时间
  for (const width of [1, 10, 26, 80, 200]) for (const line of a.drawChat(width)) assert.equal(visibleWidth(line), width);
  a.quit();
  const again = await boot(4);
  assert.match(again.panel(), /猫会后空翻/);
  again.quit();
});

test("v4 闲聊看板：固定三行，再长也不变高；没照格式写也看得见", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a);
  const height = a.drawChat(80).length;
  assert.equal(height, 5 + 6); // 闹钟那排 5 行；标题、三行正文、空行、命令
  assert.doesNotMatch(a.panel(), /🔗|（B站热搜）/); // 这些在浮窗里看
  await speak(a, SAID.replace("一只猫翻过去了", "很长".repeat(500)));
  assert.equal(a.drawChat(80).length, height);
  assert.match(a.panel(), /❓ 你见过吗/);
  await speak(a, "今天随便聊聊");
  assert.match(a.panel(), /今天随便聊聊/);
  a.quit();
});

test("v4 闲聊看板：出错、被打断、没说话、别的任务，都不记；忘了用 pick_topic 也记", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a, SAID, { stop: "aborted" });
  await speak(a, "");
  await speak(a, "报时好了", { number: 0, what: "报时" });
  assert.equal(text("smalltalk.json"), "");
  await speak(a, SAID, { number: 0 });
  assert.match(a.panel(), /猫会后空翻/);
  await speak(a, "说到一半", { stop: "error" });
  assert.doesNotMatch(text("smalltalk.json"), /说到一半/);
  a.quit();
});

test("v4 你自己说想聊热门的，也记进看板", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  const picked = { role: "toolResult", toolName: "pick_topic", ...(await a.use("pick_topic", { number: 1 })) };
  a.finish("stop", SAID, USER, picked);
  pass(1_000);
  assert.match(a.panel(), /猫会后空翻/);
  a.quit();
});

test("v4 原文链接由代码加上；没有链接就不写；终端点不了，浮窗里写出网址", async () => {
  online({ algolia: PAGES.algolia });
  const a = await boot(4);
  await settle();
  setCapabilityOverrides({ hyperlinks: true });
  await speak(a);
  assert.match(a.drawChat(100).join("\n"), /\]8;;https:\/\/l\.dev\x1b\\🌐 原文/);
  setCapabilityOverrides({ hyperlinks: false });
  assert.doesNotMatch(a.drawChat(100).join("\n"), /🌐/);
  await a.open("smalltalk");
  assert.match(a.popup()!.join("\n"), /https:\/\/l\.dev/);
  setCapabilityOverrides({ hyperlinks: true });
  await speak(a, SAID, { what: "闲聊：恐龙" });
  assert.doesNotMatch(a.drawChat(100).join("\n"), /🌐/);
  setCapabilityOverrides({});
  resetCapabilitiesCache();
  a.quit();
});

test("v4 用到的资料：网址在搜索结果里才给链接，编的不给；正文里不留网址；没有原文也有链接", async () => {
  topics("睡觉", "甲", "乙", "丙", "丁");
  const a = await boot(4);
  await settle();
  setCapabilityOverrides({ hyperlinks: true });
  const search = { role: "toolResult", toolName: "web_search", content: [{ type: "text", text: "**Provider:** exa\n\n小鼠少睡七成\nSource: Mice [slept] less | ScienceDaily (https://s.com/a_(1).htm)\nPublished: 2026-11-22\n\n别的\nSource: 没用到 (https://no.com/)\n\nSource: 第三个 (https://third.com/)" }] };
  note("10:00:00 纸条｜闲聊");
  pass(1_000);
  const picked = { role: "toolResult", toolName: "pick_topic", ...(await a.use("pick_topic", { number: 1 })) };
  const said = "🕙 10:00:00\n\n🔥 睡觉\n\n💡 小鼠少睡七成。\n\n❓ 你呢？\n\n📚 https://s.com/a_(1).htm\n\nhttps://fake.com/\nhttps://no.com/";
  a.finish("stop", said, picked, search);
  pass(1_000);
  assert.deepEqual(a.entries, [{ name: "闲聊链接", data: { links: [{ url: "https://s.com/a_(1).htm", words: "📚 Mice [slept] less | ScienceDaily" }, { url: "https://no.com/", words: "📚 没用到" }] } }]);
  assert.doesNotMatch(text("smalltalk.json"), /fake|third/);
  assert.doesNotMatch(a.paint.chat(said, { availableWidth: 60 }), /📚|http/);
  assert.match(a.drawChat(100).join("\n"), /https:\/\/s\.com[^]*📚 资料/);
  await a.open("smalltalk");
  assert.match(a.popup()!.join("\n"), /💡 小鼠少睡七成[^]*📚 Mice/);
  for (const hyperlinks of [true, false]) {
    setCapabilityOverrides({ hyperlinks });
    for (const width of [10, 60, 200]) for (const line of a.paint["闲聊链接"](a.entries[0]).render(width)) {
      assert.equal(visibleWidth(line), width);
      assert.match(line, /48;5;130/);
    }
  }
  assert.match(a.paint["闲聊链接"](a.entries[0]).render(60).join(""), /https:\/\/s\.com/); // 点不了的终端，写出网址
  setCapabilityOverrides({});
  resetCapabilitiesCache();
  a.quit();
});

test("v4 用到的资料就是原文时，只给一个链接", async () => {
  online({ algolia: PAGES.algolia });
  const a = await boot(4);
  await settle();
  note("10:00:00 纸条｜闲聊");
  pass(1_000);
  const picked = { role: "toolResult", toolName: "pick_topic", ...(await a.use("pick_topic", { number: 1 })) };
  const search = { role: "toolResult", toolName: "web_search", content: [{ type: "text", text: "Source: Ladybird (https://l.dev)" }] };
  a.finish("stop", `${SAID}\n\n📚 https://l.dev`, picked, search);
  assert.deepEqual(a.entries[0].data.links, [{ url: "https://l.dev", words: "🌐 打开原文" }]);
  a.quit();
});

test("v4 B站热搜的链接写明是搜索", async () => {
  online({ hotword: PAGES.hotword });
  const a = await boot(4);
  await settle();
  setCapabilityOverrides({ hyperlinks: true });
  await speak(a);
  assert.match(a.drawChat(100).map(stripVTControlCharacters).join("\n"), /🌐 搜一搜/);
  await a.open("smalltalk");
  assert.match(a.popup()!.join("\n"), /去 B站搜这个话题/);
  setCapabilityOverrides({});
  a.quit();
});

// 以前聊过这么多条
const talked = (count: number) => writeFileSync(at("smalltalk.json"), JSON.stringify(Array.from({ length: count }, (_, i) => ({ at: i, style: "", title: `旧${i + 1}号`, source: "", url: "", text: `🔥 第${i + 1}次` }))));

test("v4 闲聊浮窗：左右键一条一条翻，翻到头不越界，最多留 500 条", async () => {
  talked(499);
  topics("甲", "乙", "丙", "丁", "戊");
  const a = await boot(4);
  await settle();
  for (let i = 500; i <= 502; i++) await speak(a, `🔥 第${i}次\n\n❓ 好吗`);
  const shown = () => a.popup()!.join("\n");
  await a.open("smalltalk");
  assert.match(shown(), /第 500 \/ 500 条[^]*第502次/);
  a.press("\x1b[C");
  assert.match(shown(), /第502次/);
  a.press("\x1b[D");
  assert.match(shown(), /第 499 \/ 500 条[^]*第501次/);
  for (let i = 0; i < 510; i++) (a.press("\x1b[D"), shown());
  assert.match(shown(), /第 1 \/ 500 条[^]*第3次/);
  a.quit();
});

test("v4 赞和踩：记在聊过的那行末尾，再按一次取消，换一个就改；浮窗上看得见，重开还在", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a);
  const saved = text("smalltalk-topics.md").trimEnd();
  const shown = () => stripVTControlCharacters(a.popup()!.join("\n"));
  await a.open("smalltalk");
  assert.match(shown(), /\+ 赞 · - 踩/);
  a.press("+");
  assert.equal(text("smalltalk-topics.md"), `${saved}｜👍\n`);
  assert.match(shown(), /👍 第 1 \/ 1 条/);
  a.press("-");
  assert.equal(text("smalltalk-topics.md"), `${saved}｜👎\n`);
  a.press("-");
  assert.equal(text("smalltalk-topics.md"), `${saved}\n`);
  assert.doesNotMatch(shown(), /👍|👎/);
  a.press("=");
  a.quit();
  const again = await boot(4);
  await again.open("smalltalk");
  assert.match(stripVTControlCharacters(again.popup()!.join("\n")), /👍 第 1/);
  assert.equal(text(MEMORY), ""); // 不进长期记忆
  again.quit();
});

test("v4 赞和踩：下次挑话题时递给它；没按过的不算；每 5 次有一次换新方向", async () => {
  topics("甲", "乙", "丙", "丁", "戊");
  const past = (count: number) => writeFileSync(at("smalltalk-topics.md"), Array.from({ length: count }, (_, i) => `- 2026-01-01 10:00:00 猜一猜｜旧${i}号｜Hacker News${["｜👍", "｜👎", ""][i] ?? ""}\n`).join(""));
  const ask = async (count: number) => {
    past(count);
    const a = await boot(4);
    await settle();
    note("10:00:00 纸条｜闲聊");
    pass(1_000);
    const why = a.wakes.at(-1)!;
    a.finish();
    pass(1_000);
    a.quit();
    return why;
  };
  assert.match(await ask(3), /👍 赞过：\n- 旧0号\n\n👎 踩过：\n- 旧1号\n\n/);
  const fresh = await ask(4);
  assert.match(fresh, /👍 赞过：\n（这次先不看，换个新方向）/);
  assert.match(fresh, /👎 踩过：\n- 旧1号/);
  assert.match(await ask(0), /👍 赞过：\n（还没有）\n\n👎 踩过：\n（还没有）/);
});

test("v4 忘了用 pick_topic 的那条没有标题，不能打分，也不提示", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a, SAID, { number: 0 });
  await a.open("smalltalk");
  a.press("+");
  assert.doesNotMatch(a.popup()!.join("\n"), /赞|👍/);
  assert.equal(text("smalltalk-topics.md"), "");
  a.quit();
});

test("v4 闲聊满了：先删最旧的，赞过的不删；全是赞过的，新的也留得下", async () => {
  topics("甲", "乙", "丙", "丁", "戊");
  const rate = (count: number) => writeFileSync(at("smalltalk-topics.md"), Array.from({ length: count }, (_, i) => `- 2026-01-01 10:00:00 猜一猜｜旧${i + 1}号｜Hacker News｜👍\n`).join(""));
  const left = () => JSON.parse(text("smalltalk.json")).map((chat: any) => chat.text);
  const a = await boot(4);
  await settle();
  talked(500);
  rate(2);
  await speak(a, "🔥 新的");
  assert.equal(left().length, 500);
  assert.deepEqual(left().slice(0, 3), ["🔥 第1次", "🔥 第2次", "🔥 第4次"]);
  assert.equal(left().at(-1), "🔥 新的");
  talked(500);
  rate(500);
  await speak(a, "🔥 新的");
  assert.equal(left().length, 501);
  a.quit();
});

test("v4 正看着一条时来了新的，不会跳走，免得赞错", async () => {
  topics("甲", "乙", "丙", "丁", "戊");
  const a = await boot(4);
  await settle();
  talked(500);
  await a.open("smalltalk");
  assert.match(a.popup()!.join("\n"), /第500次/);
  await speak(a, "🔥 第501次\n\n❓ 好吗");
  assert.match(a.popup()!.join("\n"), /第 499 \/ 500 条[^]*第500次/);
  a.press("\x1b[C");
  assert.match(a.popup()!.join("\n"), /第501次/);
  a.quit();
});

// 聊过这些，一条一条打分。最新的在最后，所以从后往前翻
async function rated(marks: string[], titles = marks.map((_, i) => `话题${i}号`)) {
  writeFileSync(at("smalltalk-topics.md"), titles.map((title) => `- 2026-12-30 10:00:00 猜一猜｜${title}｜Hacker News\n`).join(""));
  writeFileSync(at("smalltalk.json"), JSON.stringify(titles.map((title, i) => ({ at: i, style: "", title, source: "", url: "", text: `🔥 ${title}` }))));
  const a = await boot(4);
  await a.open("smalltalk");
  a.popup();
  for (const mark of marks.toReversed()) {
    if (mark) a.press(mark);
    a.press("\x1b[D");
    a.popup();
  }
  return a;
}
const blocked = (a: Awaited<ReturnType<typeof boot>>, toolName: string) => a.emit("tool_call", { toolName })?.some((it: any) => it?.block);
const ASKED = "你最近踩的三条都是手游。我想记一条：“用户不爱看手游新闻”。要我记住吗？";

test("v4 口味小结：踩够 3 个，停手 5 秒才问；不够、有赞有踩、取消了，都不问", async () => {
  for (const marks of [["-", "-"], ["-", "+", "-", "+"], ["-", "", ""]]) {
    const a = await rated(marks);
    pass(10_000);
    assert.equal(a.wakes.length, 0, marks.join());
    a.quit();
  }
  const a = await rated(["-", "-", "-"]);
  pass(3_000);
  assert.equal(a.wakes.length, 0);
  pass(4_000);
  assert.equal(a.wakes.length, 1);
  assert.match(a.wakes[0], /踩过的，都是我不爱看的[^]*话题0号\n- 话题1号\n- 话题2号[^]*问过我的[^]*（还没有）/);
  assert.match(text("inbox.md"), /打分｜口味小结 👎/);
  a.quit();
});

test("v4 口味小结：你回话以前，代码拦住写记忆和删记忆；回话以后放行", async () => {
  const a = await rated(["+", "+", "+"]);
  assert.ok(!blocked(a, "remember"));
  pass(7_000);
  assert.match(a.wakes[0], /赞过的，都是我爱看的/);
  assert.ok(blocked(a, "remember") && blocked(a, "forget"));
  assert.ok(!blocked(a, "look_clock"));
  a.finish("stop", ASKED);
  a.emit("input");
  assert.ok(!blocked(a, "remember"));
  a.quit();
});

test("v4 口味小结：问过就记下，下次告诉它别再问；同样几条不会再看一遍，重开也一样", async () => {
  const a = await rated(["-", "-", "-", "", "", ""]);
  pass(7_000);
  a.finish("stop", ASKED);
  pass(10_000);
  assert.equal(a.wakes.length, 1);
  assert.match(text("smalltalk-asked.md"), /👎 话题0号\n[^]*❓ 你最近踩的三条都是手游/);
  a.quit();
  const again = await boot(4);
  await again.open("smalltalk");
  again.popup();
  again.press("-");
  pass(10_000);
  assert.equal(again.wakes.length, 0); // 只多了一个新的
  for (let i = 0; i < 2; i++) (again.press("\x1b[D"), again.popup(), again.press("-"));
  pass(7_000);
  assert.match(again.wakes[0], /问过我的[^]*- 你最近踩的三条都是手游/);
  again.quit();
});

test("v4 口味小结：问了你，定时闲聊晚两分钟；没问就照常", async () => {
  for (const [said, early] of [[ASKED, 0], ["这几条看不出新的口味，先不记", 1]] as const) {
    rmSync(at("smalltalk-asked.md"), { force: true });
    rmSync(at("inbox.md"), { force: true });
    writeFileSync(at("timer.txt"), "1");
    const a = await rated(["-", "-", "-"]);
    pass(7_000);
    a.finish("stop", said);
    pass(100_000);
    assert.equal(a.wakes.length - 1, early, said);
    a.finish();
    pass(90_000);
    assert.ok(a.wakes.length > 1);
    a.quit();
  }
});

// ── v4：聊天窗里收成一行 ────────────────────────
const theme = { fg: (color: string, words: string) => (color === "error" ? `红${words}` : words), bold: (words: string) => words };

test("v4 叫醒收成一行，展开是全文，都是蓝色；发给模型的还是全文", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a);
  const message = a.messages.at(-1);
  assert.match(message.content, /候选话题[^]*猫会后空翻/);
  const draw = (expanded: boolean, it = message) => a.paint["叫醒"](it, { expanded, outputPad: 1 }, theme);
  const lines = draw(false).render(80);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /⏰ 叫醒 · 纸条｜闲聊 · .+ · 6 条候选/);
  for (const width of [1, 30, 80]) {
    const full: string[] = draw(true).render(width);
    for (const line of full) {
      assert.match(line, /48;5;24;/);
      assert.equal(visibleWidth(line), width);
    }
    if (width < 30) continue;
    const words = full.map(stripVTControlCharacters).join("").replace(/\s/g, "");
    assert.ok(words.includes(message.content.replace(/\s/g, ""))); // 一个字也不少
    if (width === 80) assert.match(words, /收起/); // 太窄就不写
  }
  assert.equal(draw(true, { ...message, details: undefined }), undefined);
  await speak(a, "好了", { number: 0, what: "报时" });
  assert.match(draw(false, a.messages.at(-1)).render(80)[0], /⏰ 叫醒 · 纸条｜报时/);
  a.quit();
});

test("v4 聊天窗里每段有自己的底色；叫醒那行写着怎么展开，太窄就不写", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a);
  const line = (width: number) => a.paint["叫醒"](a.messages.at(-1), { expanded: false, outputPad: 1, keyText: () => "ctrl+o" }, theme).render(width)[0];
  assert.match(line(80), /\x1b\[48;5;24;[^]* Ctrl\+O 展开/);
  assert.doesNotMatch(line(30), /展开/);
  for (const width of [1, 10, 30, 80, 200]) assert.equal(visibleWidth(line(width)), width);
  assert.match(a.paint.thinking, /48;5;54[^]*💭 思考/);
  a.quit();
});

test("v4 闲聊正文涂成一整块橙色，有特殊符号也不乱；别的回答不涂", async () => {
  const a = await boot(4);
  const plain = Object.fromEntries(["heading", "link", "linkUrl", "code", "codeBlock", "codeBlockBorder", "quote", "quoteBorder", "hr", "listBullet", "bold", "italic", "underline", "strikethrough"].map((name) => [name, (words: string) => words]));
  const said = "🕙 10:00:00\n\n🔥 a*b*c 和 _x_ [y](z) `k` <b> ~~w~~ & #1 [z] $5 和 $6 \\(q\\)（B站热搜）\n\n💡 " + "很长的一句话。".repeat(20) + "\n\n❓ 你见过吗？";
  for (const width of [20, 60, 120]) {
    const lines = new Markdown(a.paint.chat(said, { availableWidth: width }), 0, 0, plain as any).render(width);
    for (const line of lines) {
      assert.match(line, /48;5;130/);
      assert.equal(visibleWidth(line), width);
    }
    const words = lines.map(stripVTControlCharacters).join("").replace(/\s/g, "");
    assert.equal(words, said.replace(/\s/g, ""));
  }
  assert.equal(a.paint.chat("**你好**", { availableWidth: 60 }), "**你好**");
  a.quit();
});

test("v4 工具收成一行，出错是深红；展开是上下两格：上格还是那行标题，下格是请求和结果", async () => {
  const a = await boot(4);
  const raw = (name: string, args: any, words: string, more: any = {}, width = 60): string[] => {
    const tool = a.paint.tool(name, () => null);
    const context = { args, expanded: false, isPartial: false, isError: false, outputPad: 1, ...more };
    const result = { content: [{ type: "text", text: words }], details: more.details };
    return [...tool.renderCall(args, theme, context).render(width), ...tool.renderResult(result, context, theme, context).render(width)];
  };
  const show = (...args: Parameters<typeof raw>) => raw(...args).map(stripVTControlCharacters).map((line) => line.trimEnd());
  assert.deepEqual(show("look_clock", {}, "🕙 10:00:00\n2026年"), [" 🔧 look_clock · 🕙 10:00:00"]);
  assert.deepEqual(show("web_search", { queries: ["猫", "狗"] }, "一大段"), [" 🔧 web_search · 猫、狗"]);
  assert.match(raw("web_search", { query: "猫" }, "没有网", { isError: true }).join("|"), /48;5;52;.*❌ web_search · 没有网/);
  assert.match(show("web_search", { query: "猫" }, "", { details: { error: "超额了" } }).join("|"), /❌ web_search · 超额了/);
  assert.equal(show("web_search", { query: "猫" }, "", { isPartial: true }).length, 1);
  assert.equal(show("web_search", { query: "长".repeat(200) }, "").length, 1);

  const open = { expanded: true };
  assert.deepEqual(show("look_clock", {}, "🕙 10:00:00\n2026年", open), [" 🔧 look_clock · 🕙 10:00:00", ` ${"─".repeat(58)}`, " 🕙 10:00:00", " 2026年"]);
  assert.match(show("pick_topic", { number: 2 }, `🔥 挑好了\n链接：https://a.cn/${"x".repeat(300)}`, open).join("|"), /🔥 挑好了\| ─+\| 请求：\{"number":2\}\|\| 🔥 挑好了\| 链接：https:\/\/a\.cn\/x+…$/);
  const long = show("web_search", { query: "猫" }, "一行\n".repeat(100), open);
  assert.equal(long.length, 2 + 20 + 1);
  assert.match(long.at(-1)!, /还有 82 行/);
  assert.match(show("web_search", { query: "猫" }, "第一行\n第二行", { ...open, isError: true }).join("|"), /❌[^]*第二行/);
  for (const width of [1, 10, 60, 200]) for (const line of raw("look_clock", {}, "🕙 10:00:00\n2026年", open, width)) {
    assert.equal(visibleWidth(line), width);
    assert.match(line, /48;5;22;/);
  }
  assert.equal(show("web_search", { query: "猫" }, "", { ...open, isPartial: true }).length, 1);
  a.quit();
});

// ── v4：看板开关 ────────────────────────────────
const CARDS = ["model", "system-prompt", "context", "tools", "alarm", "inbox", "memory", "smalltalk", "hot-topics"]; // 最后两个在同一张卡片上
const onBoard = (a: Awaited<ReturnType<typeof boot>>) => [...a.corners(100).map(stripVTControlCharacters), a.panel()].join("\n").match(/(?<=aoa:)[a-z-]+/g) ?? [];

test("v4 看板开关：默认全开；不带参数就全收、全开来回切", async () => {
  const a = await boot(4);
  assert.deepEqual(onBoard(a), CARDS);
  assert.match(a.status(), /\/aoa:dashboard 收起看板/);
  await a.dashboard();
  assert.deepEqual(onBoard(a), []);
  assert.equal(a.corners(100).length, 0);
  assert.match(a.status(), /\/aoa:dashboard 打开看板/);
  await a.dashboard();
  assert.deepEqual(onBoard(a), CARDS);
  a.quit();
});

test("v4 看板开关：能单张收、一次收几张；timer 就是 alarm；重开还记得", async () => {
  const a = await boot(4);
  await a.dashboard("hide context timer");
  assert.deepEqual(onBoard(a), CARDS.filter((name) => !["context", "alarm"].includes(name)));
  await a.dashboard("show context");
  assert.deepEqual(onBoard(a), CARDS.filter((name) => name !== "alarm"));
  a.quit();
  const again = await boot(4);
  assert.deepEqual(onBoard(again), CARDS.filter((name) => name !== "alarm"));
  await again.dashboard("hide all");
  await again.dashboard("show inbox");
  assert.deepEqual(onBoard(again), ["inbox"]);
  await again.dashboard("show all");
  assert.deepEqual(onBoard(again), CARDS);
  again.quit();
});

test("v4 看板开关：写错了什么都不变，告诉你怎么写；按 Tab 能补全", async () => {
  const a = await boot(4);
  for (const wrong of ["hide 恐龙", "关掉", "hide context 恐龙"]) await a.dashboard(wrong);
  assert.deepEqual(onBoard(a), CARDS);
  assert.equal(a.told.length, 3);
  assert.match(a.told[0], /show\|hide[^]*smalltalk/);
  assert.ok(!a.complete("hide all")); // 打完整了就不弹列表，不然回车会被它吃掉
  // 打空格时 Pi 不会重新弹列表，所以打 h、hide 时就要把后面的一起列出来
  const all = ["all", ...CARDS.slice(0, -1)].map((name) => `hide ${name}`);
  for (const typed of ["h", "hide", "hide "]) assert.deepEqual(a.complete(typed), all);
  assert.equal(a.complete("").length, all.length * 2);
  assert.ok(!all.join().includes("hot-topics"));
  assert.deepEqual(a.complete("hide m"), ["hide model", "hide memory"]);
  assert.deepEqual(a.complete("hide model mem"), ["hide model memory"]);
  a.quit();
});

test("v4 收起的卡片不影响 v3", async () => {
  const a = await boot(4);
  await a.dashboard("hide smalltalk");
  assert.deepEqual(onBoard(a), CARDS.slice(0, -2));
  await a.dashboard("hide");
  a.quit();
  const old = await boot(3);
  assert.equal(onBoard(old).length, 8);
  old.quit();
});

test("v4 闲聊和热门话题合成一张：在第四排右边，两个命令一左一右", async () => {
  online(PAGES);
  const a = await boot(4);
  await settle();
  await speak(a);
  const lines = a.drawChat(120).map(stripVTControlCharacters);
  assert.match(lines.join("\n"), /Memory 记忆 .*context\/memory\.md   闲聊 · 热门话题 +共 1 条 · 1 秒前 \n/);
  assert.match(lines.at(-1)!, /^   \/aoa:memory +\/aoa:smalltalk +\/aoa:hot-topics $/);
  assert.ok(!a.commands().includes("aoa:chat"));
  a.quit();
});
