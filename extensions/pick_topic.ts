// 工具：挑话题
// 大模型说要聊第几条，这里把它记进“聊过的”，下次就不会再拿出来。
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { reply } from "./lib/files.ts";
import { listTopics, loadOffer, makeOffer, pick } from "./lib/hot.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "pick_topic",
    label: "挑话题",
    description: "闲聊前，从候选话题里挑一条，填它的编号。挑了就会记下来，以后不再重复。一次闲聊只挑一条。用户想聊热门话题、你手上又没有候选时，填 0 就能看到候选",
    parameters: { type: "object", properties: { number: { type: "number", description: "候选话题的编号" } }, required: ["number"] },
    async execute(_id, { number }: any) {
      const offer = loadOffer() ?? makeOffer();
      const topic = pick(offer, number);
      if (!topic) return reply(`没有这一条。候选是：\n${listTopics(offer.topics)}`);
      return reply(`🔥 挑好了：${topic.title}（${topic.source}）${topic.url && `\n链接：${topic.url}`}`, { ...topic, style: offer.style }); // 后面这份给闲聊看板用
    },
  });
}
