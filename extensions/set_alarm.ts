// 工具：定闹钟
// 这里只负责把约定写下来，到点叫醒它的是 v1 到 v3 里的代码。
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { askedByPerson, clock, loadAlarms, reply, saveAlarms } from "./lib/files.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "set_alarm",
    label: "定闹钟",
    description: "过几分钟叫醒你自己，去做约好的事。用户要你提醒他，或你想过一会儿再问问时使用",
    parameters: {
      type: "object",
      properties: {
        minutes: { type: "number", minimum: 0.1, description: "几分钟以后" },
        what: { type: "string", description: "到时候要做什么" },
        topic: {
          type: "string",
          description: "闲聊的主题。约的是找用户闲聊就一定要填，别的约定不要填。用户指定了就用指定的，没指定就从聊天和记忆里挑一个用户的喜好，都不知道就填空字符串",
        },
      },
      required: ["minutes", "what"],
    },
    async execute(_id, { minutes, what, topic }: any, _signal, _onUpdate, ctx) {
      const at = Date.now() + minutes * 60_000;
      saveAlarms([...loadAlarms(), { at, what, topic, asked: askedByPerson(ctx.sessionManager.buildSessionProjection().messages) }]);
      return reply(`定好了，${clock(at)} 叫醒你：${what}${topic ? `，聊${topic}` : ""}`);
    },
  });
}
