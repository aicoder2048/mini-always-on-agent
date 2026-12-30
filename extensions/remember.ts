// 工具：写记忆
import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { MEMORY, oneLine, reply, today } from "./lib/files.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "remember",
    label: "写记忆",
    description: "把以后聊天还用得上的事写进长期记忆，例如用户的名字、喜好、习惯、家人和宠物、长期的要求。先问自己：过一个月，这句话还成立、还有用吗？是就记；不是就别记，例如今天吃了什么、现在困不困、这次要做的任务。用户明确说“记住”的，一定记。一段话里有的该记有的不该记，就只记该记的。每件事单独记一条，写成“用户……”。有日期的，写成具体的年月日，别写“明天”“下周”；不知道今天几号，就先用 look_clock 看。记忆里已经有的不重复记。记忆里旧的说法不对了，先用 forget 删掉旧的。每条最前面的日期是哪天记的，会自动加上，你不用写",
    parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
    async execute(_id, { text }: any) {
      appendFileSync(MEMORY, `- ${today()} ${oneLine(text)}\n`);
      return reply(`📖 记住了：${text}`);
    },
  });
}
