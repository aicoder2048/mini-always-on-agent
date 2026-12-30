// 工具：忘掉一条记忆
// 事情变了，就先 forget 旧的，再 remember 新的。
import { readFileSync, writeFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { MEMORY, memories, oneLine, reply } from "./lib/files.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "forget",
    label: "忘记忆",
    description: "从长期记忆里删掉一条。用户让你忘掉，或者记忆里的事已经变了、过去了，就用它；事情变了，还要再用 remember 记下新的。只是今天例外，不算变了，别删。一次删一条，text 照抄记忆里的那句话",
    parameters: { type: "object", properties: { text: { type: "string", description: "要删的那条记忆，照抄原文" } }, required: ["text"] },
    async execute(_id, { text }: any) {
      const wanted = oneLine(text).replace(/^-\s*/, "");
      const found = new Set(wanted ? memories().filter((line) => line.includes(wanted)) : []);
      // 没找到，或者对上好几条：宁可不删，也别删错
      if (found.size !== 1) return reply(`没有删：${found.size ? "对上了好几条" : "找不到这一条"}。现在的记忆：\n${memories().join("\n") || "（空的）"}`);
      const [line] = found;
      writeFileSync(MEMORY, readFileSync(MEMORY, "utf8").split("\n").filter((other) => other !== line).join("\n"));
      return reply(`🧹 忘掉了：${line.slice(2)}`);
    },
  });
}
