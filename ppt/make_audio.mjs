// 用微软 Edge TTS 的“云扬”，把 slides.js 里的讲稿读成语音。要联网，不要钱。
// 需要 edge-tts：uv tool install edge-tts。运行：node ppt/make_audio.mjs
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const here = import.meta.dirname;
globalThis.window = {};
new Function(readFileSync(join(here, "slides.js"), "utf8"))();
const temp = mkdtempSync(join(tmpdir(), "yunyang-"));
const BYTES_PER_SECOND = 48_000 / 8; // edge-tts 固定输出 48 kbps 的 mp3，所以能用大小算时长

async function speak(text, name) {
  const file = join(temp, name);
  for (let attempt = 1; ; attempt++) {
    try {
      await run("edge-tts", ["--voice", "zh-CN-YunyangNeural", "--rate=-4%", "--text", text, "--write-media", file]);
      const sound = readFileSync(file);
      if (sound.length / BYTES_PER_SECOND < text.length * 0.08) throw new Error(`语音太短：${text}`);
      return sound;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

const jobs = window.SLIDES.flatMap((slide, s) => slide.say.map((line, l) => ({ s, l, text: Array.isArray(line) ? line[1] : line })));
const sounds = window.SLIDES.map(() => []);
const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job; (job = queue.shift()); ) sounds[job.s][job.l] = await speak(job.text, `${job.s}-${job.l}.mp3`);
}));

mkdirSync(join(here, "audio"), { recursive: true });
const timings = sounds.map((lines, s) => {
  writeFileSync(join(here, "audio", `${String(s + 1).padStart(2, "0")}.mp3`), Buffer.concat(lines));
  let at = 0;
  return lines.map((line) => { const start = at; at += line.length / BYTES_PER_SECOND; return Number(start.toFixed(2)); });
});
writeFileSync(join(here, "audio", "timings.js"), `// 每页每句话从第几秒开始。由 make_audio.mjs 生成，不用手改\nwindow.TIMINGS = ${JSON.stringify(timings)};\n`);
console.log(`好了：${sounds.length} 页，${jobs.length} 句，共 ${Math.round(sounds.flat().reduce((sum, sound) => sum + sound.length, 0) / BYTES_PER_SECOND)} 秒`);
