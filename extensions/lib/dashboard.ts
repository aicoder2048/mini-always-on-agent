// 小帮手：看板开关（v4）。收起哪几张，记在 home/dashboard.txt，一行一个名字，关掉再开也记得。
//   /aoa:dashboard                 全收起、全打开，来回切
//   /aoa:dashboard hide context    收起一张，也可以一次写几张；show 是打开；all 是全部
import { writeFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { file, lines } from "./files.ts";

const CARDS = ["model", "system-prompt", "context", "tools", "alarm", "inbox", "memory", "smalltalk"];
const hidden = () => lines("dashboard.txt");
export const shown = (name: string) => !hidden().includes(name);
export const anyShown = () => CARDS.some(shown);

export function addSwitch(pi: ExtensionAPI, redraw: (ctx: ExtensionContext) => void) {
  pi.registerCommand("aoa:dashboard", {
    description: "看板开关：[show|hide] [all|卡片名字]，不写就全收起、全打开来回切",
    getArgumentCompletions: (typed) => {
      const words = typed.split(/\s+/);
      const last = words.pop()!; // 正在打的这个词
      const names = ["all", ...CARDS];
      // 打 h 就列出 hide all、hide model……：打空格时 Pi 不会重新弹列表，所以要提前列好
      const choices = words.length ? names : ["show", "hide"].filter((action) => action.startsWith(last)).flatMap((action) => names.map((name) => `${action} ${name}`));
      if (words.length && names.includes(last)) return null; // 名字打完整了就不弹，不然要按两次回车
      return choices.filter((choice) => (words.length ? choice.startsWith(last) && !words.includes(choice) : true)).map((choice) => {
        const value = [...words, choice].join(" ");
        return { value, label: value };
      });
    },
    handler: async (args, ctx) => {
      const [action = anyShown() ? "hide" : "show", ...typed] = args.trim().split(/\s+/).filter(Boolean);
      const names = typed.map((name) => (name === "timer" ? "alarm" : name)); // 闹钟那张，两个名字都行
      if (!["show", "hide"].includes(action) || names.some((name) => name !== "all" && !CARDS.includes(name))) {
        return ctx.ui.notify(`这样写：/aoa:dashboard [show|hide] [all|${CARDS.join("|")}]`, "warning");
      }
      const chosen = !names.length || names.includes("all") ? CARDS : names;
      const rest = hidden().filter((name) => !chosen.includes(name));
      writeFileSync(file("dashboard.txt"), [...rest, ...(action === "hide" ? chosen : [])].map((name) => `${name}\n`).join(""));
      redraw(ctx);
    },
  });
}
