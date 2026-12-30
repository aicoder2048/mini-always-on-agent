// 一行一行写纸条，写完一起塞进收件箱。用法：just notes-write
import { createInterface } from "node:readline";
import { addTask, openHome } from "../extensions/lib/files.ts";

const notes: string[] = [];
const input = createInterface({ input: process.stdin, output: process.stdout });

function ask() {
  input.setPrompt(`第 ${notes.length + 1} 张 ✏️  `);
  input.prompt();
}

function finish(send: boolean) {
  input.removeAllListeners(); // 后面粘贴进来的行不再理会
  input.close();
  if (!send) return console.log("\n🗑️  取消了，一张都没塞");
  if (!notes.length) return console.log("\n（一张都没写）");
  openHome();
  for (const note of notes) addTask("纸条", note);
  console.log(`\n📥 塞进去了 ${notes.length} 张`);
}

console.log("一行写一张纸条，按回车写下一张。\n  /send 或 发送 或 Ctrl+D：全部塞进去\n  /undo：撤回上一张\n  /quit 或 Ctrl+C：取消，一张都不塞\n");
input.on("line", (line) => {
  const text = line.trim();
  const command = text.replace(/^[／、]/, "/").toLowerCase(); // 中文输入法里 / 键会打出顿号
  if (command === "/send" || command === "发送") return finish(true);
  if (command === "/quit") return finish(false);
  if (command === "/undo") console.log(notes.length ? `↩️  撤回：${notes.pop()}` : "没有可以撤回的");
  else if (text.startsWith("/")) console.log("没有这个命令，只有 /send、/undo、/quit");
  else if (text) notes.push(text);
  else console.log("空的不算。写完了就输入 /send");
  ask();
});
input.on("SIGINT", () => finish(false)); // Ctrl+C
input.on("close", () => finish(true)); // Ctrl+D
ask();
