// 课件内容：每一页的画面（html）和讲稿（say）都在这里。
// say 一行就是一句字幕，也是一句语音。读法和字幕不一样时，写成 [字幕, 读法]。
// 画面里 data-from="2" 的东西，讲到第 2 句才出现（从 0 数）；data-to="2" 的，讲完第 2 句就收起。
// 改了 say，要重新生成语音：node ppt/make_audio.mjs
const lamp = (state, size = 200) => `<svg class="lamp ${state}" width="${size}" viewBox="0 0 400 400" aria-hidden="true">
  <circle class="glow" cx="200" cy="200" r="194"/>
  <path class="pole" d="M176 113 285 206 213 349" fill="none"/>
  <circle class="joint" cx="285" cy="206" r="18"/>
  <circle class="pin" cx="285" cy="206" r="6"/>
  <g transform="translate(160 124) rotate(40)">
    <circle class="bulb" cy="55" r="28"/>
    <path class="shade" d="M-19 -68H19V-39C62 -31 94 6 94 55H-94C-94 6 -62 -31 -19 -39Z"/>
  </g>
  <path class="foot" d="M121 359a24 24 0 0 1 24 -24h126a24 24 0 0 1 24 24Z"/>
</svg>`;
const card = (kind, title, file, body, extra = "") => `<div class="card ${kind}" ${extra}><header><b>${title}</b><span>${file}</span></header><div>${body}</div></div>`;
const shot = (name, alt) => `<img class="shot" src="img/${name}.png" alt="${alt}">`;
const part = (kind, text, extra = "") => `<li class="${kind}" ${extra}>${text}</li>`;

window.SLIDES = [
  {
    tone: "c0", title: "阿灯", file: "V0 → V4",
    html: `<div class="cover"><div>${lamp("awake", 440)}</div><div><h1>常驻智能体<br>如何运作？</h1><p class="lead">从一次工具调用，到会取舍的记忆</p></div></div>`,
    say: [
      "如果没有人输入指令，智能体能按时提交一份周报吗？",
      "以终端里的阿灯为例，我们来拆解一个常驻智能体。",
      "它需要知道何时启动任务，怎样处理积压的请求，以及重启后该保留哪些信息。",
      "我们固定使用同一个模型，逐步改变它的运行环境。",
    ],
  },
  {
    tone: "c0", title: "版本演进", file: "一步步扩展能力",
    html: `<div class="steps">
      <div class="step v0" data-from="1"><b>V0</b><h3>工具调用</h3><p>按用户请求执行</p></div>
      <div class="step v0-web" data-from="2"><b>v0-web</b><h3>联网检索</h3><p>搜索并读取网页</p><small>选做</small></div>
      <div class="step v1" data-from="3"><b>V1</b><h3>定时触发</h3><p>到点自动发起对话</p></div>
      <div class="step v2" data-from="4"><b>V2</b><h3>任务队列</h3><p>按顺序处理多个请求</p></div>
      <div class="step v3" data-from="5"><b>V3</b><h3>持久记忆</h3><p>重启后恢复用户偏好</p></div>
      <div class="step v4" data-from="6"><b>V4</b><h3>加强版</h3><p>管理记忆，联网聊热点</p></div></div>`,
    say: [
      "从一次问答到持续运行，我们依次看这几项能力。",
      ["V0 按用户请求调用工具，例如读取系统时间。", "第零版按用户请求调用工具，例如读取系统时间。"],
      ["v0-web 是选做练习，增加了搜索和读取网页的工具。", "V 零 web 是选做练习，增加了搜索和读取网页的工具。"],
      ["V1 增加定时器，允许程序主动发起对话。", "第一版增加定时器，允许程序主动发起对话。"],
      ["V2 把任务写入队列，按顺序执行。", "第二版把任务写入队列，按顺序执行。"],
      ["V3 把用户偏好写入文件，重启后可以继续使用。", "第三版把用户偏好写入文件，重启后可以继续使用。"],
      ["V4 是加强版，强化记忆管理，并让闲聊成为联网的独立功能。", "第四版是加强版，强化记忆管理，并让闲聊成为联网的独立功能。"],
    ],
  },
  {
    tone: "v0", title: "V0 · 一次请求的四项配置", file: "four-corners/",
    html: `<div class="corners">
      ${card("model", "模型", "models/model.txt", "选择负责推理的模型", 'data-from="1"')}
      ${card("prompt", "系统提示词", "prompts/persona.system.md", "定义角色和回答规则", 'data-from="2"')}
      ${card("context", "上下文", "context/", "提供对话记录和工具结果", 'data-from="3"')}
      ${card("tools", "工具清单", "tools/v0.txt", "允许调用 look_clock 读取时间", 'data-from="4"')}</div>`,
    say: [
      "先看一次请求涉及的四项配置。",
      "模型负责推理，判断是否需要外部信息。",
      "系统提示词定义角色和回答规则。",
      "上下文包含本次请求可用的对话记录和工具结果。",
      "工具清单决定模型可以调用哪些操作，例如读取系统时间。",
      "排查回答偏差时，可以逐项检查这些配置。",
    ],
  },
  {
    tone: "v0", title: "V0 · 追踪一次工具调用", file: "just v0",
    html: `<div class="split wide">${shot("v0", "终端记录显示阿灯调用 look_clock，随后答复当前时间")}<ul class="notes">
      <li data-from="1"><b>调用记录</b>核对时钟返回值与最终回答</li>
      <li data-from="2"><b>/aoa:model</b>查看当前模型的完整配置</li>
      <li data-from="3"><b>运行状态</b>回答结束，等待用户输入</li></ul></div>`,
    say: [
      "这次请求只有一句话，问的是当前时间。",
      "看终端上方的调用记录。阿灯先查了系统时钟，再给出回答。",
      ["输入 /aoa:model 可以核对当前模型。其他卡片也有对应的查看命令。", "输入斜杠，A O A，冒号，model，可以核对当前模型。其他卡片也有对应的查看命令。"],
      "回答结束后，底部状态栏显示程序正在等待输入。",
    ],
  },
  {
    tone: "v0", title: "V0 · 一次报时需要几次请求？", file: "/aoa:context",
    html: `<div class="packs"><div data-from="2"><h3>第一次请求</h3><ol>${part("tools", "工具说明")}${part("prompt", "系统提示词")}${part("user", "用户提问　现在几点？")}</ol><p class="answer">→ 调用 look_clock</p></div>
      <div data-from="3"><h3>第二次请求</h3><ol>${part("tools", "工具说明")}${part("prompt", "系统提示词")}${part("user", "用户提问　现在几点？")}${part("context", "调用记录　look_clock")}${part("alarm", "工具返回　20:00:15")}</ol><p class="answer">→ 现在是晚上 8 点</p></div>
      <div class="side"><p class="big" data-to="0">几次？</p><p class="big" data-from="1">2 次</p><p data-from="4">两次请求都要<br>计入上下文开销</p></div></div>`,
    say: [
      "一次报时，程序需要向模型发送几次请求？",
      "这个例子里有两次。",
      "第一次，模型收到问题和工具说明，决定调用时钟。",
      "程序读取系统时间，把结果和之前的对话一起发回模型，得到最终答复。",
      "所以，评估一次问答的开销时，要把两次请求的上下文都算进去。",
    ],
  },
  {
    tone: "v0", title: "实操 · V0 工具权限", file: "four-corners/tools/v0.txt", hands: true,
    html: `<div class="split practice">
      <div><h3>禁用时钟工具</h3>
        <pre class="file"><i># 用井号注释工具名</i>
<span data-to="0">look_clock</span><span class="off" data-from="1"># look_clock</span></pre>
        <pre class="cmd" data-from="2">/quit
just v0</pre></div>
      <div class="ask"><h3>对比两次调用记录</h3>
        <p class="bubble">现在几点？</p>
        <h2 data-from="3">禁用后还能核实时间吗？</h2>
        <p class="tip" data-from="3">实验结束后，删除井号，恢复时钟工具。</p></div></div>`,
    say: [
      "先打开工具清单，记录当前启用的时钟工具。",
      "在工具名前加井号，注释掉这一行。",
      "退出后重新启动基础版，再问一次当前时间。",
      "对比两次调用记录。禁用工具后，模型就无法通过它核实时间。实验后请恢复配置。",
    ],
  },
  {
    tone: "v0-web", title: "实操 · v0-web 联网检索", file: "four-corners/tools/v0-web.txt", hands: true,
    html: `<div class="split practice">
      <div><h3>联网工具</h3>
        <p><code>web_search</code><br>搜索网页，找到候选链接</p>
        <p><code>fetch_content</code><br>读取网页，核对原文</p></div>
      <div class="web"><h3>选做 · 核对版本更新</h3>
        <p data-from="1">首次使用，先安装 pi-web-access</p>
        <pre class="cmd small" data-from="1">npm ci --prefix extensions/web-access <span>--legacy-peer-deps</span></pre>
        <pre class="cmd" data-from="2">just v0-web</pre>
        <p class="bubble" data-from="3">查找 Python 最新版的主要变化，附上官方原文。</p>
        <p class="tip" data-from="4">逐条检查回答中的变化能否在原文中找到。</p></div></div>`,
    say: [
      ["v0-web 给基础版增加了两个工具，一个搜索网页，一个读取原文。", "联网版给基础版增加了两个工具，一个搜索网页，一个读取原文。"],
      "这是一个选做练习。首次使用时，在项目目录里运行安装命令。",
      ["安装完成后，运行 just v0-web 启动联网版。", "安装完成后，运行 just V 零 web，启动联网版。"],
      "请它查找 Python 最新版的主要变化，并附上官方发布说明的链接。",
      "打开链接，逐条核对回答。哪些变化有原文支持，哪些还需要查证？",
    ],
  },
  {
    tone: "v1", title: "V1 · 定时器如何触发请求？", file: "extensions/v1.ts",
    html: `<div class="loop"><div class="who"><div data-to="2">${lamp("asleep", 340)}</div><div data-from="3">${lamp("awake", 340)}</div></div>
      <div class="flow"><p class="pill sleep">等待　每秒检查时间</p><p class="arrow" data-from="1">↓　定时器到期，提交任务</p><p class="pill wake" data-from="3">执行　调用模型处理请求</p><p class="arrow" data-from="3">↓　任务结束，回到等待状态</p><h2 data-from="4">程序常驻，模型按需调用</h2></div></div>`,
    say: [
      "如果要在每天下午五点生成报告，谁来发起请求？",
      ["在 V1 里，定时器负责触发。", "在第一版里，定时器负责触发。"],
      "程序每秒检查一次时间。检查本身不需要调用模型。",
      "约定的时间一到，程序就把任务发给模型。执行结束后，回到等待状态。",
      "程序可以始终运行，只在有任务时调用模型。",
    ],
  },
  {
    tone: "v1", title: "V1 · 核对定时触发记录", file: "just v1",
    html: `<div class="split wide">${shot("v1", "定时器发起对话，底部显示自动唤醒一次")}<ul class="notes">
      <li><b>触发来源</b>本轮没有新的用户输入</li><li data-from="1"><b>20:00:31</b>由 look_clock 读取</li>
      <li data-from="2"><b>闹钟卡片</b>查看闲聊倒计时和预约提醒</li><li data-from="3"><b>连续唤醒上限</b>达到 20 次后等待用户输入</li></ul></div>`,
    say: [
      "这段对话由定时器发起，之前没有新的用户输入。",
      "开头的时间来自系统时钟，可以和执行记录核对。",
      "闹钟卡片同时列出下一次闲聊的倒计时和单独安排的提醒。",
      "为了限制开销，连续自动唤醒二十次后，程序会等待用户输入。",
    ],
  },
  {
    tone: "v1", title: "实操 · 调整定时闲聊间隔", file: "home/timer.txt", hands: true,
    html: `<div class="split"><div class="cmds"><pre class="cmd" data-from="1">just timer 0.2 <i>每 12 秒</i></pre><pre class="cmd" data-from="1">just timer 5 <i>每 5 分钟</i></pre><pre class="cmd" data-from="2">just timer 0 <i>关闭闲聊</i></pre><pre class="cmd" data-from="2">just timer 1 <i>恢复为 1 分钟</i></pre></div>
      <div class="ask"><h2>在另一个终端修改间隔</h2><p data-from="3">观察倒计时，无需重启程序。</p><p class="tip" data-from="4">程序每秒读取一次 timer.txt</p></div></div>`,
    say: [
      "保持程序运行，在另一个终端修改闲聊间隔。参数的单位是分钟。",
      "先设为零点二，也就是十二秒。再改成五分钟，观察倒计时。",
      "设为零可以关闭定时闲聊。实验结束后，恢复为一分钟。",
      "这些调整不需要重启。",
      "程序每秒重新读取配置，因此下一次检查就会用到新的间隔。",
    ],
  },
  {
    tone: "v2", title: "V2 · 任务如何排队？", file: "home/inbox.md",
    html: `<table class="queue"><tr><th>来源</th><th>任务</th><th>执行状态</th></tr>
      <tr><td>纸条</td><td>撰写周报</td><td><span data-to="2">等待</span><span data-from="3" data-to="3">在做</span><span data-from="4">完成</span></td></tr>
      <tr><td>纸条</td><td>报时</td><td><span data-to="3">等待</span><span data-from="4" data-to="4">在做</span><span data-from="5">完成</span></td></tr>
      <tr><td>闹钟</td><td>闲聊</td><td><span data-to="4">等待</span><span data-from="5">在做</span></td></tr></table><h2 class="center" data-from="5">先提交，稍后查询执行结果</h2>`,
    say: [
      "如果报告还没写完，又收到一条报时请求，该怎么处理？",
      ["V2 用一个文本文件保存待办任务。", "第二版用一个文本文件保存待办任务。"],
      "手动提交的任务和到期的提醒都进入同一个队列。",
      "智能体空闲时，取出第一条等待中的任务，标记为在做。",
      "完成后，程序更新状态，再取下一条。",
      "这样，提交任务的人可以先离开，稍后再查看进度。",
    ],
  },
  {
    tone: "v2", title: "实操 · 连续提交三项任务", file: "just v2", hands: true,
    html: `<div class="split wide">${shot("v2", "收件箱中有一项长文任务正在执行，另外两项等待处理")}<div class="notes">
      <pre class="cmd small">just note 写一份行业周报
just note 报时
just note 闲聊</pre><p class="tag" data-from="1">等待 2　执行 1　完成 0</p><pre class="cmd small" data-from="2">just inbox</pre><p data-from="3"><b>核对顺序</b>周报完成后，哪项任务会先开始？</p></div></div>`,
    say: [
      "在另一个终端连续提交三项任务。第一项用长文写作，留出观察的时间。",
      "截图里，第一项正在执行，另外两项还在等待。",
      ["运行 just inbox 可以查看提交时间、来源和当前状态。", "运行 just inbox，可以查看提交时间、来源和当前状态。"],
      "等第一项完成后，核对后续任务的执行顺序。",
    ],
  },
  {
    tone: "v3", title: "V3 · 区分持久记忆与当前上下文", file: "four-corners/context/memory.md",
    html: `<div class="desk"><div class="shelf" data-from="2"><h3>持久记忆</h3><p>memory.md</p><ul><li>每周五生成中文周报</li></ul><p class="tip">跨会话保留</p></div>
      <div class="between"><p data-from="4">← 写入文件<br><b>保存偏好</b></p><p data-from="4">启动时加载 →<br><b>提供上下文</b></p></div>
      <div class="table" data-from="3"><h3>当前上下文</h3><p>系统提示词、对话和工具结果</p><p class="tip">仅供当前会话使用</p></div></div>
      <p class="bubble float" data-to="1">请在每周五给我一份中文周报。</p>`,
    say: [
      "假设用户要求每周五收到一份中文周报。",
      "重新启动程序后，上一轮的对话不会自动恢复。",
      ["V3 把需要长期保留的偏好写进记忆文件。", "第三版把需要长期保留的偏好写进记忆文件。"],
      "启动时，程序读取文件，把这些偏好放进系统提示词。",
      "写入决定下次能保留什么，加载决定模型这次能看到什么。",
    ],
  },
  {
    tone: "v3", title: "V3 · 写入后何时生效？", file: "remember · /reload",
    html: `<div class="chain"><p class="bubble">周报里请先写结论。</p><p class="arrow" data-from="1">↓　调用 remember 追加一条记录</p><pre class="file" data-from="1"># 你的记忆
- 2026-12-27 每周五要中文周报
<b>- 2026-12-30 周报先写结论</b></pre><p class="arrow" data-from="3">↓　输入 /reload 或重启程序</p><p class="pill wake" data-from="3">系统提示词加载最新记忆</p></div>
      <div class="counter" data-from="2"><p>文件记录 <b>2</b> 条</p><p>已加载 <b data-to="3">1</b><b data-from="4">2</b> 条</p><p class="tip" data-to="3">尚有 1 条待加载</p><p class="tip" data-from="4">两条记录均已加载</p></div>`,
    say: [
      "用户又补充了一条偏好，希望先看到结论。",
      "模型可以调用 remember，把这条偏好追加到文件末尾，程序会标上日期。",
      "现在文件里有两条记录，但启动时只加载了一条。",
      ["输入 /reload 或重启程序，让系统提示词重新加载记忆。", "输入斜杠 reload，或者重启程序，让系统提示词重新加载记忆。"],
      "再次核对，文件里的两条记录都已经加载。",
    ],
  },
  {
    tone: "v3", title: "V3 · 检查记忆加载状态", file: "just v3",
    html: `<div class="split wide">${shot("v3", "记忆窗口显示文件中有两条记录，启动时只加载了一条")}<ul class="notes">
      <li><b>记忆卡片</b>文件中有 2 条，已加载 1 条</li><li data-from="1"><b>/aoa:memory</b>查看带有 NEW 标记的记录</li><li data-from="2"><b>/reload</b>重新加载，再验证回答</li></ul></div>`,
    say: [
      "看一个真实会话。记忆卡片中，文件条数和已加载条数不一致。",
      "打开记忆窗口，新标记指出了还没加载的那一条。",
      "重新加载后，再检查标记是否消失，并用新的问题验证偏好是否生效。",
    ],
  },
  {
    tone: "v3", title: "实操 · 验证记忆的边界", file: "memory.md · tools/v3.txt", hands: true,
    html: `<ol class="labs"><li data-from="1"><b>修改偏好</b>把周报语言从中文改成英文，重启后检查输出。</li><li data-from="2"><b>追加记录</b>手动写入“先写结论”，对比重新加载前后的回答。</li><li data-from="3"><b>禁用 remember</b>重启后，旧偏好还能读取吗？新偏好能保存吗？</li><li data-from="4"><b>限定生效范围</b>“每周五发周报”和“本周推迟一天”，哪条应长期保留？</li></ol>`,
    say: [
      "接下来，用四个实验检查记忆的边界。",
      "第一，直接修改文件中的语言偏好，重启后检查输出语言。",
      "第二，手动追加一条记录，对比重新加载前后的回答。",
      "第三，禁用写入工具。验证旧记录能否读取，以及新偏好能否保存。",
      "第四，区分长期偏好和一次性要求。哪些信息值得跨会话保留？",
    ],
  },
  {
    tone: "v4", title: "V4 · 加强版强化了什么？", file: "just v4",
    html: `<div class="corners pair">
      ${card("memory", "记忆管理", "context/memory.md", "<ul><li data-from=\"2\"><b>规则</b>判断什么该记，什么不该记</li><li data-from=\"2\"><b>remember</b>写入记录，标上日期</li><li data-from=\"3\"><b>forget</b>删除过时的记录</li></ul>", 'data-from="1"')}
      ${card("hot", "闲聊功能", "home/smalltalk.json", "<ul><li data-from=\"5\"><b>热门话题</b>读取热榜，对照记忆挑选</li><li data-from=\"5\"><b>上网搜索</b>查到资料再开口</li><li data-from=\"6\"><b>浮窗看板</b>翻看全文、历史和原文</li></ul>", 'data-from="4"')}</div>`,
    say: [
      ["V4 没有增加新的机制，而是把两项能力做得更扎实。", "第四版没有增加新的机制，而是把两项能力做得更扎实。"],
      "第一项是记忆管理。",
      "写入有了明确的规则，每条记录都标上日期。",
      "除了 remember，还强化了 forget，过时的记录可以删除。",
      "第二项是闲聊。它从一句定时问候，变成了一项独立的功能。",
      "话题来自当天的热榜，内容可以上网查证。",
      "它还有自己的浮窗看板，用来翻看全文和以前的内容。",
    ],
  },
  {
    tone: "v4", title: "V4 · 哪些内容该写进记忆？", file: "extensions/remember.ts",
    html: `<table class="compare rules"><tr><th>用户说的话</th><th>处理</th><th>判断依据</th></tr>
      <tr class="v4" data-from="1"><th>每周五给我一份中文周报</th><td>记</td><td>一个月后仍然有用</td></tr>
      <tr class="v4" data-from="2"><th>今天中午吃了面条</th><td>不记</td><td>过后就用不上</td></tr>
      <tr class="v4" data-from="3"><th>记住，明天要交初稿</th><td>记成 12 月 31 日</td><td>用户明确要求，“明天”会过期</td></tr>
      <tr class="v4" data-from="4"><th>这周的周报推迟一天</th><td>保留旧记录</td><td>只是一次例外</td></tr></table>
      <p class="tip center" data-from="5">规则写在 remember 和 forget 的工具说明里，V3 用的也是同一份</p>`,
    say: [
      ["V3 能记住偏好。V4 接着问，什么才值得记？", "第三版能记住偏好。第四版接着问，什么才值得记？"],
      "第一条规则，设想一个月后，这句话是否还成立，还有没有用。每周五的周报符合，所以要记。",
      "中午吃了什么，过后就用不上，不记。",
      "用户明确说了记住，就一定记。日期要写成具体的哪一天，因为“明天”很快会过期。",
      "推迟一天只是例外，原来的偏好要保留。",
      "这些规则写在工具说明里，由模型来判断。",
    ],
  },
  {
    tone: "v4", title: "V4 · 偏好变了，旧记录怎么办？", file: "forget → remember",
    html: `<div class="chain"><p class="bubble">周报以后改用英文。</p><p class="arrow" data-from="1">↓　先调用 forget，再调用 remember</p><pre class="file"># 你的记忆
<span data-to="1">- 2026-12-27 每周五要中文周报</span><s data-from="2">- 2026-12-27 每周五要中文周报</s>
<b data-from="3">- 2026-12-30 每周五要英文周报</b></pre></div>
      <div class="counter" data-from="4"><h3>删除前，程序先核对</h3><p>恰好对上 1 条　<b class="yes">删除</b></p><p>没有对上　不删</p><p>对上好几条　不删</p><p class="tip">宁可不删，也不删错</p></div>`,
    say: [
      "用户改了主意，周报以后要用英文。如果只会追加，两条记录就会互相矛盾。",
      ["V4 强调先忘掉旧的，再记下新的。", "第四版强调，先忘掉旧的，再记下新的。"],
      "模型先调用 forget，指出要删除哪一条。",
      "再调用 remember，写入新的偏好。",
      "真正动手删除的是程序。它要求恰好对上一条，找不到或对上好几条，都不会删。",
    ],
  },
  {
    tone: "v4", title: "V4 · 热门话题怎么挑？", file: "extensions/lib/hot.ts",
    html: `<div class="corners">
      ${card("alarm", "收集", "程序 · home/hot.json", "每小时读取四个公开热榜", 'data-from="1"')}
      ${card("context", "去重", "程序 · home/smalltalk-topics.md", "7 天内聊过的标题不再出现", 'data-from="2"')}
      ${card("model", "挑选", "模型 · pick_topic", "对照长期记忆，选一条用户会感兴趣的", 'data-from="3"')}
      ${card("tools", "查证", "模型 · web_search", "上网查一次细节，程序核对网址", 'data-from="4"')}</div>`,
    say: [
      "固定的话题清单，聊几次就会重复。怎样让闲聊有新内容？",
      "程序每小时读取四个公开热榜，包括 B 站、谷歌新闻和 Hacker News。",
      "聊过的标题会记下来，七天内不再出现。",
      "剩下的候选交给模型。它对照长期记忆，选一条用户可能感兴趣的。",
      "开口之前，先上网查一次，找到具体的细节。",
      "写得清的规则交给程序，需要理解意思的判断交给模型。",
    ],
  },
  {
    tone: "v4", title: "V4 · 核对一次热门闲聊", file: "just v4",
    html: `<div class="split wide">${shot("v4", "闹钟触发一次热门闲聊，叫醒和工具各占一行，看板右下角保留最新的闲聊内容")}<ul class="notes">
      <li><b>执行记录</b>每步一行，按 Ctrl+O 展开</li><li data-from="1"><b>web_search</b>先查资料，再讲具体细节</li>
      <li data-from="2"><b>🔗 和我的关系</b>来自长期记忆，没有就不写</li><li data-from="3"><b>📚 资料链接</b>网址在搜索结果里，才显示</li><li data-from="4"><b>闲聊卡片</b>看板上保留最新一条</li></ul></div>`,
    say: [
      "看一次真实的热门闲聊。闹钟叫醒它，它先看时间，再挑话题，每一步都占一行。",
      "开口之前，它先上网搜索，找到时间、数字这类具体的细节。",
      "带链条符号的那一行，把话题和长期记忆里的爱好联系起来。",
      "正文下面是资料链接。程序会核对，网址确实在搜索结果里，才显示出来。",
      "看板右下角的闲聊卡片保留最新一条，聊天窗滚走了也能看到。",
    ],
  },
  {
    tone: "v4", title: "V4 · 闲聊有自己的浮窗看板", file: "/aoa:smalltalk",
    html: `<div class="split wide">${shot("v4-smalltalk", "闲聊浮窗显示第 2 条，共 3 条，已经点赞，包含话题、说明、问题和资料链接")}<ul class="notes">
      <li data-from="1"><b>← →</b>逐条翻看，最多 500 条</li><li data-from="2"><b>+ 赞　- 踩</b>影响挑话题，不直接写进记忆</li>
      <li data-from="4"><b>🌐 📚 链接</b>由程序添加或核对，避免出错</li><li data-from="5"><b>/aoa:hot-topics</b>查看热榜和聊过的标题</li><li data-from="6"><b>/aoa:dashboard</b>收起卡片，给聊天窗留空间</li></ul></div>`,
    say: [
      "聊天记录会滚走，所以闲聊内容单独保存，并有自己的浮窗。",
      "用左右方向键逐条翻看。最多保留五百条，满了先删旧的，赞过的不删。",
      ["按 + 是赞，按 - 是踩。下次挑话题，模型会参考这些打分。", "按加号是赞，按减号是踩。下次挑话题，模型会参考这些打分。"],
      "打分不会直接写进长期记忆，因为踩一下，可能只是今天不想聊。",
      "原文链接由程序添加，资料链接由程序核对，避免网址出错。",
      ["输入 /aoa:hot-topics，可以查看热榜和聊过的标题。", "输入斜杠，A O A，冒号，hot topics，可以查看热榜和聊过的标题。"],
      ["看板太高时，用 /aoa:dashboard 收起卡片，再输入一次就恢复。", "看板太高时，输入斜杠，A O A，冒号，dashboard，收起卡片，再输入一次就恢复。"],
    ],
  },
  {
    tone: "v4", title: "V4 · 从打分到记忆：先问，再记", file: "extensions/lib/taste.ts",
    html: `<div class="split wide">${shot("v4-taste", "踩了三条同类话题后，阿灯念出准备记的原话并询问要我记住吗，用户回答好，然后才调用 remember")}<ul class="notes">
      <li data-from="1"><b>程序计数</b>同一种打分攒够 3 个</li><li data-from="2"><b>模型归类</b>不是同一类，就不问</li>
      <li data-from="3"><b>用户决定</b>同意、拒绝，或者改说法</li><li data-from="5"><b>程序拦截</b>提问那一轮，禁止改动记忆</li></ul></div>`,
    say: [
      "一次打分说明不了什么。攒够几次，能不能变成长期偏好？",
      "程序先计数。同一种打分攒够三个新的，才往下走。",
      "模型判断这几条是不是同一类。看不出规律，就不问。",
      "如果是，它把准备写入的原话念出来，由用户决定记不记。",
      "念出原话很重要。测试时，模型有一次把不爱看，写成了爱看。",
      "提示词要求它先问，但那只是提醒。提问的那一轮，程序会直接拦住写入和删除。",
      "重要的改动，先征得人的同意。下一版的权限，也是这个道理。",
    ],
  },
  {
    tone: "v4", title: "实操 · V4 记忆与闲聊", file: "just v4 · just peek", hands: true,
    html: `<ol class="labs"><li data-from="1"><b>混合输入</b>“我叫小明，喜欢恐龙，今天中午吃了面条。”记忆文件会多几行？</li><li data-from="2"><b>要求忘记</b>先说“今天不想聊恐龙”，再说“忘掉我喜欢恐龙”。哪一句会删除记录？</li><li data-from="3"><b>触发闲聊</b>运行两次 just note 闲聊，核对 smalltalk-topics.md，话题有没有重复？</li><li data-from="4"><b>核对内容</b>打开 /aoa:smalltalk，用左右键翻看，再点开原文，核对其中一条。</li></ol>`,
    say: [
      "先装好联网扩展，再启动第四版，完成四个实验。",
      "第一，说一段混合的话，看看记忆文件多了几行。",
      "第二，对比两句话。一句是今天的例外，一句是明确要求忘记。",
      "第三，连续触发两次闲聊，核对话题有没有重复。",
      "第四，打开闲聊浮窗，挑一条对照原文，看它说得准不准。",
    ],
  },
  {
    tone: "c0", title: "自动生成周报需要哪些能力？", file: "V0 → V4",
    html: `<table class="compare tight"><tr><th>版本</th><th>机制</th><th>处理的问题</th><th>周报示例</th></tr>
      <tr class="v0" data-from="1"><th>V0</th><td>工具调用</td><td>今天几号？</td><td>核对周报日期</td></tr>
      <tr class="v0-web" data-from="2"><th>v0-web</th><td>联网检索</td><td>资料来自哪里？</td><td>查阅官方公告</td></tr>
      <tr class="v1" data-from="3"><th>V1</th><td>定时触发</td><td>何时开始？</td><td>周五定时启动</td></tr>
      <tr class="v2" data-from="4"><th>V2</th><td>任务队列</td><td>先处理哪一项？</td><td>按提交顺序执行</td></tr>
      <tr class="v3" data-from="5"><th>V3</th><td>持久记忆</td><td>重启后保留什么？</td><td>沿用语言和格式偏好</td></tr>
      <tr class="v4" data-from="6"><th>V4</th><td>记忆管理、热门闲聊</td><td>什么该忘？聊什么？</td><td>更新旧偏好，附上当天热点</td></tr></table><h2 class="center" data-from="7">模型相同，运行机制逐步扩展</h2>`,
    say: [
      "回到最初的问题。自动生成一份周报，需要哪些能力？",
      "时钟工具可以核对周报日期。",
      "联网检索可以找到官方公告，供我们核对资料来源。",
      "定时器决定什么时候开始。",
      "任务队列决定多个请求如何安排。",
      "持久记忆让不同会话沿用同一套报告偏好。",
      "加强版会清理过时的偏好，还能把当天的热点放进来。",
      "这些版本使用同一个模型，差别在于程序如何组织每一次调用。",
    ],
  },
  {
    tone: "c4", title: "V5 · 设计练习", file: "权限 · Permissions",
    html: `<div class="cover"><div>${lamp("awake", 380)}</div><div><h1>发送前，<br>谁来审批？</h1><p class="lead" data-from="2">定义审批人和需要确认的操作。</p><p class="lead" data-from="3">分别设计批准、拒绝和超时后的处理方式。</p></div></div>`,
    say: [
      "最后，还有一个实际问题。报告生成后，可以直接发给客户吗？",
      "能力越多，越需要边界。下一版可以考虑加一道人工审批。",
      "先定义哪些操作需要确认，以及由谁确认。",
      "再设计批准、拒绝和超时三种情况下的处理方式。",
      "验收时，模拟一次审批超时，检查报告是否仍然留在草稿中。",
    ],
  },
];
