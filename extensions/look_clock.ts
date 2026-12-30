// 工具：看时间
// 大模型自己不知道现在几点，它要“请求”用工具，由这段代码去看。
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { clock, reply } from "./lib/files.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "look_clock",
    label: "看时间",
    description: "看现在的日期和时间",
    parameters: { type: "object", properties: {} },
    async execute() {
      const now = new Date();
      return reply(`${face(now)} ${clock(now.getTime())}\n${now.toLocaleDateString("zh-CN", { dateStyle: "full" })}`);
    },
  });
}

// 挑一个指针差不多的钟面，如 15:01 是 🕒，15:30 是 🕞
function face(now: Date) {
  const hour = (now.getHours() + 11) % 12; // 1 点排第一个
  return String.fromCodePoint((now.getMinutes() < 30 ? 0x1f550 : 0x1f55c) + hour);
}
