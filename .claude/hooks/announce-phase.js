#!/usr/bin/env node
/**
 * announce-phase.js — SessionStart hook：工作树有阶段标记时播报进 context，从不清除标记。
 *
 *   node announce-phase.js        matcher resume|compact：本会话续接 / 压缩，提示重新调用阶段 skill
 *   node announce-phase.js new    matcher startup|clear：新会话，标记多半属于同一工作树里别的会话
 *
 * 标记是整个工作树共用的。execute 主会话把段、审查或收尾交给子会话后，标记是子会话写的；
 * 这时用户在同一工作树里新开会话（或 /clear），若在会话开头清标记，会把子会话的标记删掉，
 * 子会话从此失去 phase-guard 的保护。所以新会话只播报、不清除；确认是已结束会话留下的残留后才由会话手动 rm。
 * 主会话在等子会话时隔一阵再被唤起就是 resume，所以续接的播报写明这种情况不照标记调用。
 * SessionStart 的 stdout 会注入 context；无标记时不输出任何内容。
 */
const fs = require("fs");
const path = require("path");

const SKILL = { plan: "plan-step", execute: "execute-step", close: "close-step", roadmap: "roadmap" };
const NAME = { plan: "Plan", execute: "Execute", close: "Close", roadmap: "Roadmap" };

let phase = "";
try {
  phase = fs
    .readFileSync(path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), ".claude", "workflow-phase"))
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

if (process.argv[2] === "new") {
  console.log(
    `[workflow] 本会话是新会话，工作树已有阶段标记 ${NAME[phase]}（.claude/workflow-phase）。` +
      `它多半属于在这个工作树里还在跑或停下等答复的另一个会话（如 execute 主会话交出的子会话），新会话开头不清它。` +
      `本会话是 execute 主会话交出的子会话（task 为 execute step N Pk、execute step N review、close step N 或 plan step N 定稿）时：` +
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
        ? "本会话是把 plan 定稿交给了子会话、正在等它的 execute 主会话时：标记是子会话的，不调用 /plan-step、不清标记，重新调用 /execute-step（带上原来的全部参数）按其第零步接着做。不是的话，"
        : "";
console.log(
  `[workflow] 工作树的阶段标记是 ${NAME[phase]}（.claude/workflow-phase），本会话是续接 / 压缩后的会话。${delegated}` +
    `${SKILL[phase]} skill 的完整指令可能已不在 context 中：` +
    `继续之前先重新调用 /${SKILL[phase]}（带上原来的全部参数），按其「续接」说明从中断处接着推进；` +
    `若该阶段实际已经结束，执行 rm .claude/workflow-phase 清除标记。当前规则：${rule}。`
);
process.exit(0);
