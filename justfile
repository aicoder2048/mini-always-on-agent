set positional-arguments

# 换行：让 just --dry-run v0 打印的命令一项一行，照样能复制运行
nl := " \\\n  "

# ── 四大基石：都在 four-corners/ 里，一样一个文件夹，用 pi 的命令行选项装上 ──
model   := nl + '--model "$(grep -m1 "^[a-z]" four-corners/models/model.txt)"'
prompt  := nl + '--system-prompt "$(cat four-corners/prompts/persona.system.md)"'
# 上下文：聊天内容 Pi 自己会带上。v3 起再装上记忆
memory  := nl + '--append-system-prompt four-corners/context/memory.md'
# 工具：每一版用 --tools 装上 four-corners/tools/ 里自己的清单

# ── 扩展：Pi 的用法，用 -e 装上 extensions/ 里的代码。工具的代码也写在这里 ──
corners  := nl + '-e extensions/four_corners.ts'
clock    := nl + '-e extensions/look_clock.ts'
alarm    := nl + '-e extensions/set_alarm.ts'
remember := nl + '-e extensions/remember.ts'
forget   := nl + '-e extensions/forget.ts'
topic    := nl + '-e extensions/pick_topic.ts'
web      := nl + '-e extensions/web-access/node_modules/pi-web-access'

# 只用上面指定的东西：自动找来的文件全部关掉。Pi 自带的工具没被点名，也用不了
pi := 'pi' + nl + '--no-session --no-extensions --no-skills --no-context-files --no-prompt-templates --no-mcp --offline --no-approve'

# 列出所有命令
list:
    @just --list --unsorted

# 四大基石：你问它才答
v0:
    @{{pi}}{{model}}{{prompt}}{{nl}}--tools "$(grep "^[a-z]" four-corners/tools/v0.txt | paste -sd, -)"{{corners}}{{clock}}

# v0 + 上网：能搜索、能读网页。先用免费的，不行再用 DeepSeek（配置在 config/pi/）
v0-web:
    @XDG_CONFIG_HOME="$PWD/config" {{pi}}{{model}}{{prompt}}{{nl}}--tools "$(grep "^[a-z]" four-corners/tools/v0-web.txt | paste -sd, -)"{{corners}}{{clock}}{{web}}

# + 闹钟：每分钟自己来闲聊一次
v1:
    @{{pi}}{{model}}{{prompt}}{{nl}}--tools "$(grep "^[a-z]" four-corners/tools/v1.txt | paste -sd, -)"{{corners}}{{clock}}{{alarm}}{{nl}}-e extensions/v1.ts

# + 收件箱：谁都能派任务，忙时先排队
v2:
    @{{pi}}{{model}}{{prompt}}{{nl}}--tools "$(grep "^[a-z]" four-corners/tools/v2.txt | paste -sd, -)"{{corners}}{{clock}}{{alarm}}{{nl}}-e extensions/v2.ts

# + 记忆：关掉再打开，它还记得你
v3: _memory
    @{{pi}}{{model}}{{prompt}}{{memory}}{{nl}}--tools "$(grep "^[a-z]" four-corners/tools/v3.txt | paste -sd, -)"{{corners}}{{clock}}{{alarm}}{{remember}}{{forget}}{{nl}}-e extensions/v3.ts

# 加强版：记忆规则 + 热门话题，聊外面正热的事，不重复，还能上网（要先安装，见 README）
v4: _memory _web
    @XDG_CONFIG_HOME="$PWD/config" {{pi}}{{model}}{{prompt}}{{memory}}{{nl}}--tools "$(grep "^[a-z]" four-corners/tools/v4.txt | paste -sd, -)"{{corners}}{{clock}}{{alarm}}{{remember}}{{forget}}{{topic}}{{web}}{{nl}}-e extensions/v4.ts

# 上网的扩展装好了吗
_web:
    @test -d extensions/web-access/node_modules/pi-web-access || { echo "先安装上网的扩展：npm ci --prefix extensions/web-access --legacy-peer-deps"; exit 1; }

# 还没有记忆，就放一份空的
_memory:
    @test -f four-corners/context/memory.md || echo "# 你的记忆" > four-corners/context/memory.md

# 改闹钟：几分钟闲聊一次，如 just timer 0.5。0 是关掉。不用重启（v1 起）
timer minutes:
    @echo "{{minutes}}" | grep -Eq '^[0-9]+(\.[0-9]+)?$' || { echo "要写数字，如 just timer 0.5"; exit 1; }
    @mkdir -p home && echo "{{minutes}}" > home/timer.txt && echo "⏰ 改成 {{minutes}} 分钟（0 是关掉）"

# 在另一个终端派一个任务，如 just note 报时
note *text:
    @mkdir -p home && printf -- '- [ ] %s 纸条｜%s\n' "$(date +%H:%M:%S)" "$*" >> home/inbox.md && echo "📥 塞进去了"

# 一次塞好几张，演示排队。也能自己写，空格隔开，如 just notes 报时 讲个笑话 闲聊
notes *items:
    @[ $# -gt 0 ] || set -- 写一万字小说 报时 讲一个恐龙笑话 闲聊; \
    mkdir -p home; for item in "$@"; do printf -- '- [ ] %s 纸条｜%s\n' "$(date +%H:%M:%S)" "$item" >> home/inbox.md && echo "📥 $item"; done

# 一行一行写纸条，写完输入 /send 一起塞进去。内容里有空格、引号也不怕
notes-write:
    @node "{{justfile_directory()}}/scripts/notes-write.ts"

# 看任务列表：几点建立的、做到哪了
inbox:
    @cat home/inbox.md 2>/dev/null | sed -e 's/^- \[ \]/⏳ 等待/' -e 's/^- \[~\]/🔄 在做/' -e 's/^- \[x\]/✅ 做完/' | grep . || echo "（没有任务）"

# 打开它的家看看：闹钟、收件箱、聊过的、记忆
peek:
    @for f in home/timer.txt home/alarms.json home/inbox.md home/smalltalk-topics.md home/smalltalk-asked.md four-corners/context/memory.md; do echo "── $f"; cat "$f" 2>/dev/null || echo "（还没有）"; echo; done; echo "── home/smalltalk.json（最新一条，全部用 /aoa:smalltalk 看）"; tail -n 9 home/smalltalk.json 2>/dev/null || echo "（还没有）"

# 只清空闲聊的正文（v4）。聊过的标题还留着，免得又聊一遍；记忆、纸条、闹钟都不动
[confirm("以前的闲聊会删掉，赞过的也删，找不回来。确定吗？(y/N)")]
smalltalk-clear:
    @rm -f home/smalltalk.json && echo "闲聊清空了"

# 比较两个版本的扩展多了什么（1 到 4），如 just compare 1 2
compare a b:
    @git --no-pager diff --no-index --color "extensions/v{{a}}.ts" "extensions/v{{b}}.ts" || true

# 清空它的家，它会忘掉一切
[confirm("它会忘掉所有约定、纸条和记忆。确定吗？(y/N)")]
reset:
    @rm -f home/timer.txt home/alarms.json home/inbox.md four-corners/context/memory.md home/last_seen.txt home/hot.json home/offer.json home/smalltalk-topics.md home/smalltalk.json home/smalltalk-asked.md home/dashboard.txt && echo "清空了"

# 不联网的自动检查（老师用）
test:
    @node --test tests/versions.test.ts
