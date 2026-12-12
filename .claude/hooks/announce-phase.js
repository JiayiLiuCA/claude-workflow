#!/usr/bin/env node
/**
 * announce-phase.js — SessionStart hook：工作树有阶段标记时播报进 context，从不清除标记。
 *
 *   node announce-phase.js        matcher resume|compact：本会话续接 / 压缩，提示重新调用阶段 skill
 *   node announce-phase.js new    matcher startup|clear：新会话，标记多半属于同一工作树里别的会话
 *   node announce-phase.js compact  matcher compact：同第一种，另把总会话状态文件里的 merged 归零
 *
 * 标记是整个工作树共用的。execute 主会话把段、审查或收尾交给子会话后，标记是子会话写的；
 * 这时用户在同一工作树里新开会话（或 /clear），若在会话开头清标记，会把子会话的标记删掉，
 * 子会话从此失去 phase-guard 的保护。所以新会话只播报、不清除；确认是已结束会话留下的残留后才由会话手动 rm。
 * 主会话在等子会话时隔一阵再被唤起就是 resume，所以续接的播报写明这种情况不照标记调用。
 * 总会话（/advance）没有阶段标记，靠 .claude/advance.json 认：里面记的会话编号与本会话的 T3CODE_THREAD_ID 相同，
 * 就只提示重新调用 /advance，不播报标记（标记是 step 会话的）；编号在 retired 里的是被接替的总会话，提示它把消息转给现在的总会话；
 * 环境里没有这个变量时，续接的会话多带一句有条件的提示。
 * SessionStart 的 stdout 会注入 context；无标记、也不是总会话时不输出任何内容。
 */
const fs = require("fs");
const path = require("path");

const SKILL = { plan: "plan-step", execute: "execute-step", close: "close-step", roadmap: "roadmap" };
const NAME = { plan: "Plan", execute: "Execute", close: "Close", roadmap: "Roadmap" };
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const isNew = process.argv[2] === "new";
// 前文刚压缩（settings.json 里 compact 那一条带参数 compact）或刚清空（new）：总会话的 merged 计数从这时重新数
const fresh = isNew || process.argv[2] === "compact";

// 总会话：先于阶段标记判断，没有标记时也要提示
let orchestrator = "";
let retired = [];
const statePath = path.join(root, ".claude", "advance.json");
let st = null;
try {
  st = JSON.parse(fs.readFileSync(statePath, "utf8"));
  if (typeof st.orchestrator === "string") orchestrator = st.orchestrator.trim();
  if (Array.isArray(st.retired)) retired = st.retired.filter((v) => typeof v === "string");
} catch {}
const me = (process.env.T3CODE_THREAD_ID || "").trim();
if (orchestrator && me && me === orchestrator) {
  // merged 是上次压缩以来合并了几个 step，/advance 凭它提醒用户压缩。只在这里归零：skill 每次被重新调用都归零的话，
  // 隔几小时被唤起一次（resume）就清一次，永远数不到提醒的数
  let reset = "";
  if (fresh) {
    try {
      if (st.merged) {
        st.merged = 0;
        fs.writeFileSync(statePath, JSON.stringify(st, null, 2) + "\n");
      }
      reset = "前文刚压缩或清空过，状态文件里的 merged 已归零。";
    } catch {}
  }
  console.log(
    `[workflow] 本会话是总会话（.claude/advance.json 里记的会话编号是本会话）。/advance 的指令可能已不在 context 中：` +
      `继续之前先重新调用 /advance，它按状态文件与 git 接上。` +
      `工作树里有阶段标记（.claude/workflow-phase）的话是 step 会话的：不清它，不照它调用阶段 skill。${reset}`
  );
  process.exit(0);
}
if (me && retired.includes(me)) {
  console.log(
    `[workflow] 本会话是已被接替的总会话（现在的总会话记在 .claude/advance.json 的 orchestrator）。` +
      `不调用阶段 skill，不清阶段标记：收到 step 会话的消息就原样用 t3_thread_send 转给现在的总会话；` +
      `用户在这里说话，告诉他总会话换到了那个会话。`
  );
  process.exit(0);
}
if (orchestrator && !me && !isNew) {
  console.log(
    `[workflow] 这个项目有总会话的状态文件（.claude/advance.json）。本会话是总会话（之前在这里调用过 /advance）时：` +
      `继续之前先重新调用 /advance，不清阶段标记，不照下面的提示调用阶段 skill。不是的话不用管这一句。`
  );
}

let phase = "";
try {
  phase = fs
    .readFileSync(path.join(root, ".claude", "workflow-phase"))
    .toString("utf8")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
} catch {
  process.exit(0);
}
if (!SKILL[phase]) process.exit(0);

const rule =
  phase === "execute"
    ? "禁止写 docs/planning/ 与 .claude/rules/（功能目录下的 CLAUDE.md 域笔记可写），hook 仍在强制"
    : "只允许写 docs/planning/、.claude/rules/ 与功能目录下的 CLAUDE.md 域笔记，hook 仍在强制";

if (isNew) {
  console.log(
    `[workflow] 本会话是新会话，工作树已有阶段标记 ${NAME[phase]}（.claude/workflow-phase）。` +
      `它多半属于在这个工作树里还在跑或停下等答复的另一个会话（如 execute 主会话交出的子会话），新会话开头不清它。` +
      `本会话是 execute 主会话交出的子会话（task 为 execute step N Pk、execute step N review、close step N、plan step N 定稿或 plan step N 修订）时：` +
      `主会话交出前已确认没有别的会话在用这个工作树，标记是之前留下的，照 skill 写入自己的标记接着做。` +
      `其余情况下，在这个工作树里切分支、写阶段标记或改文件之前，先确认那个会话已经结束（拿不准就问用户）；` +
      `别的工作要并行做，在另一份代码副本（git worktree）里开会话。` +
      `确认是已结束会话留下的残留、又挡了本会话时，才执行 rm .claude/workflow-phase。当前规则：${rule}。`
  );
  process.exit(0);
}

// execute 主会话在等子会话时：close 的标记是收尾子会话的，plan 的标记是定稿子会话的，execute 的标记可能是某一段或审查子会话的
const delegated =
  phase === "close"
    ? "本会话是把收尾交给了子会话、正在等它的 execute 主会话时：标记是子会话的，不调用 /close-step、不清标记，重新调用 /execute-step（带上原来的全部参数）按其第零步接着做。不是的话，"
    : phase === "execute"
      ? "本会话是把某一段或审查交给了子会话、正在等它的主会话时：标记是子会话的，不清标记。"
      : phase === "plan"
        ? "本会话是把 plan 的定稿或修订交给了子会话、正在等它的 execute 主会话时：标记是子会话的，不调用 /plan-step、不清标记，重新调用 /execute-step（带上原来的全部参数）按其第零步接着做。不是的话，"
        : "";
console.log(
  `[workflow] 工作树的阶段标记是 ${NAME[phase]}（.claude/workflow-phase），本会话是续接 / 压缩后的会话。${delegated}` +
    `${SKILL[phase]} skill 的完整指令可能已不在 context 中：` +
    `继续之前先重新调用 /${SKILL[phase]}（带上原来的全部参数），按其「续接」说明从中断处接着推进；` +
    `若该阶段实际已经结束，执行 rm .claude/workflow-phase 清除标记。当前规则：${rule}。`
);
process.exit(0);
