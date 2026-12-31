// 小帮手：热门话题。拿热榜、记下聊过什么、准备候选。
// 代码只管拿来、去重、记下；挑哪一条最合你的意，由大模型判断。
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { CURIOUS, clock, file, lines, oneLine, read, today, topicList } from "./files.ts";

export const HOT = "热门话题"; // 收件箱里写“闲聊：热门话题”，就是从热榜里挑
const HOUR = 60 * 60_000;
type Topic = { title: string; source: string; url: string };
type Board = { triedAt: number; sources: Record<string, { at: number; ok: boolean; topics: Topic[] }> };

// ── 四个热榜：都是公开的，不用钥匙，也不花钱 ──────
const SOURCES: Record<string, { from: string; topics: (page: string) => { title: string; url: string }[] }> = {
  B站热搜: {
    from: "https://s.search.bilibili.com/main/hotword?limit=20",
    topics: (page) => JSON.parse(page).list.map((it: any) => ({ title: it.show_name, url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(it.show_name)}` })),
  },
  B站热门视频: {
    from: "https://api.bilibili.com/x/web-interface/popular?ps=20",
    topics: (page) => JSON.parse(page).data.list.map((it: any) => ({ title: it.title, url: `https://www.bilibili.com/video/${it.bvid}` })),
  },
  "Google 新闻·科技": {
    from: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=zh-CN&gl=CN&ceid=CN:zh-Hans",
    topics: (page) => [...page.matchAll(/<item><title>(.*?)<\/title><link>(.*?)<\/link>/gs)].slice(0, 20).map(([, title, url]) => ({ title: unescape(title).replace(/ - [^-]+$/, ""), url })), // 去掉最后的报社名
  },
  "Hacker News": {
    from: "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=20",
    topics: (page) => JSON.parse(page).hits.map((it: any) => ({ title: it.title, url: it.url ?? `https://news.ycombinator.com/item?id=${it.objectID}` })),
  },
};
const unescape = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
// 标题是别人写的：压成一行，太长就截断。｜ 是我们用来分隔的，换掉
const clean = (title: string) => oneLine(title).replaceAll("｜", "|").slice(0, 80);

// ── 热榜：存在 home/hot.json，一小时拿一次 ──────────
export const loadBoard = (): Board => JSON.parse(read("hot.json") || '{"triedAt":0,"sources":{}}');
export function boardIsOld() {
  const { triedAt, sources } = loadBoard();
  const gotSome = Object.values(sources).some(({ ok }) => ok);
  return Date.now() >= triedAt + (gotSome ? HOUR : HOUR / 12); // 一个都没拿到，5 分钟后再试
}
export async function refreshBoard() {
  const old = loadBoard();
  const triedAt = Date.now();
  const fetched = await Promise.all(
    Object.entries(SOURCES).map(async ([source, { from, topics }]) => {
      try {
        const page = await fetch(from, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8_000) });
        const found = topics(await page.text()).map(({ title, url }) => ({ title: clean(title), source, url })).filter(({ title }) => title);
        if (!found.length) throw new Error("一条也没有");
        return [source, { at: triedAt, ok: true, topics: found }];
      } catch {
        return [source, { at: 0, topics: [], ...old.sources[source], ok: false }]; // 没拿到：先用上次的，看板上会写出来
      }
    }),
  );
  writeFileSync(file("hot.json"), JSON.stringify({ triedAt, sources: Object.fromEntries(fetched) }, null, 2));
}
// 一天以前的就不算热门了
export const hotTopics = () => Object.values(loadBoard().sources).filter(({ at }) => Date.now() - at < 24 * HOUR).map(({ topics }) => topics);

// ── 聊过的：记在 home/smalltalk-topics.md，关掉再开也记得 ──────
export const chatted = () =>
  lines("smalltalk-topics.md").flatMap((line) => {
    const [, day, style, title, mark = ""] = line.match(/^- (\S+) \S+ (.+?)｜(.+?)｜.*?(?:｜(👍|👎))?$/u) ?? [];
    return title ? [{ day, style, title, mark }] : [];
  });

// 赞和踩：写在聊过的那行末尾，再按一次就取消。这里只用来挑话题；攒够了会问你要不要记住，见 taste.ts
export const lastRate = { at: 0, count: 0 }; // 最近一次打分的时间，一共打了几次
export function rate(title: string, mark: string) {
  const all = read("smalltalk-topics.md").split("\n");
  const at = all.findLastIndex((line) => line.includes(`｜${title}｜`));
  if (at < 0) return;
  const [, line, old] = all[at].match(/^(.*?)(?:｜(👍|👎))?$/u)!;
  all[at] = old === mark ? line : `${line}｜${mark}`;
  writeFileSync(file("smalltalk-topics.md"), all.join("\n"));
  lastRate.at = Date.now();
  lastRate.count++;
}
// 最近赞过、踩过的各 10 条，下次挑话题时递给它。每 5 次有一次不给看赞过的，免得越聊越窄
function taste(mark: string) {
  const past = chatted();
  const rated = past.filter((topic) => topic.mark === mark).slice(-10).map(({ title }) => `- ${title}`).join("\n");
  if (rated && mark === "👍" && past.length % 5 === 4) return "（这次先不看，换个新方向）";
  return rated || "（还没有）";
}

const CANDIDATES = 20; // 一次给它看几条
function candidates(): Topic[] {
  const recent = new Set(chatted().filter(({ day }) => Date.now() - new Date(`${day}T00:00:00`).getTime() < 7 * 24 * HOUR).map(({ title }) => title));
  const boards = hotTopics().map((topics) => topics.filter(({ title }) => !recent.has(title)));
  // 每个热榜轮流出一条，免得都是同一家的
  const mixed = Array.from({ length: CANDIDATES }, (_, i) => boards.flatMap((topics) => topics[i] ?? [])).flat().slice(0, CANDIDATES);
  if (mixed.length) return mixed;
  // 没有热门可聊，就用 topics.txt，避开最近聊过的 3 个
  const last = chatted().slice(-3).map(({ title }) => title);
  const own = topicList().map(clean).filter((title) => !last.includes(title));
  return (own.length ? shuffle(own) : [CURIOUS]).map((title) => ({ title, source: "topics.txt", url: "" }));
}
const shuffle = (items: string[]) => items.map((item) => ({ item, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ item }) => item);

function nextStyle() {
  const styles = readFileSync("four-corners/prompts/smalltalk-styles.txt", "utf8").split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const last = chatted().at(-1)?.style;
  const others = styles.filter((style) => styleName(style) !== last);
  return shuffle(others.length ? others : styles)[0] ?? "随便聊聊";
}
const styleName = (style: string) => clean(style.split(/[：:]/)[0]);

// ── 准备一次闲聊：候选先存进 home/offer.json，等它用 pick_topic 来挑 ──
type Offer = { style: string; topics: Topic[] };
export const loadOffer = (): Offer | undefined => JSON.parse(read("offer.json") || "null") ?? undefined;
export const listTopics = (topics: Topic[]) => topics.map(({ title, source }, i) => `${i + 1}. ${title}（${source}）`).join("\n");
export function makeOffer(topic = HOT) {
  const style = nextStyle();
  const topics = topic === HOT ? candidates() : [{ title: clean(topic), source: "指定的主题", url: "" }];
  writeFileSync(file("offer.json"), JSON.stringify({ style: styleName(style), topics }, null, 2));
  return { style, topics };
}
export function pick({ style, topics }: Offer, number: number) {
  const topic = topics[number - 1];
  if (!topic) return undefined;
  appendFileSync(file("smalltalk-topics.md"), `- ${today()} ${clock(Date.now())} ${style}｜${topic.title}｜${topic.source}\n`);
  writeFileSync(file("offer.json"), "null"); // 一次只挑一条
  return topic;
}
export function hotChat(topic?: string) {
  const { style, topics } = makeOffer(topic);
  const past = chatted().slice(-20).map(({ title }) => `- ${title}`).join("\n") || "（还没有）";
  const parts: Record<string, string> = { style, topics: listTopics(topics), chatted: past, liked: taste("👍"), disliked: taste("👎") };
  return readFileSync("four-corners/prompts/smalltalk-hot.user.md", "utf8").trim().replace(/\{\{(\w+)\}\}/g, (all, name) => parts[name] ?? all);
}
