#!/usr/bin/env node
/**
 * phase-audit.js — PostToolUse hook（matcher: Bash|PowerShell）：阶段纪律兜底审计。
 *
 * phase-guard 对 Bash / PowerShell 的拦截是启发式的（解析不了 python -c / node -e 之类的写入），
 * 本 hook 在每次命令执行后用 git status 核对工作树（文档范围 = docs/planning/ + .claude/rules/）：
 *   execute                   → step 文件、OVERVIEW、前置提示文件（docs/planning/ 下除 ARCHITECTURE.md 之外的）与
 *                               流程自带的两份规则 .claude/rules/planning-docs.md、review-precedents.md 不应有未提交改动
 *   plan / roadmap / compress → 文档范围之外不应有任何未提交改动
 * 域笔记（功能目录下的 CLAUDE.md）各阶段都可写，两个方向都不审计；总会话的状态文件 .claude/advance.json 同样不审计。
 * 发现越界：stderr 报告 + exit 2（PostToolUse 无法撤销，但消息会反馈给 Claude，要求其立即回滚）。
 * 同一组文件只报告一次（状态存 .claude/workflow-phase.audit，gitignored），
 * 既有未提交改动 / 构建产物不会每次命令都刷屏；文件集变化时再报。
 * 标记不存在 / 不是 git repo / git 失败 / 合并停在半路（存在 MERGE_HEAD）→ 静默放行。
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const DOCS_ONLY = { plan: "Plan", roadmap: "Roadmap", compress: "压缩文档" };
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const markerPath = path.join(root, ".claude", "workflow-phase");
const statePath = markerPath + ".audit";

let phase = "";
try {
  phase = fs.readFileSync(markerPath).toString("utf8").toLowerCase().replace(/[^a-z]/g, "");
} catch {
  process.exit(0);
}
if (phase !== "execute" && !DOCS_ONLY[phase]) process.exit(0);

// 合并停在半路（合入 main 有冲突，等会话照两边的意思合好）：git status 里全是对方带进来的文件，不是越界写入，不审计
try {
  execFileSync("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], { cwd: root, stdio: "ignore" });
  process.exit(0);
} catch {}

let out = "";
try {
  // quotePath 关掉：中文文件名照原样打印，回滚命令照抄才找得到文件
  out = execFileSync("git", ["-c", "core.quotePath=false", "status", "--porcelain", "-uall", "--no-renames"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
} catch {
  process.exit(0);
}

const files = out
  .split(/\r?\n/)
  .filter(Boolean)
  .map((l) => {
    let p = l.slice(3).trim();
    if (p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1);
    return p.replace(/\\/g, "/");
  })
  .filter((p) => !p.startsWith(".claude/workflow-phase") && p !== ".claude/advance.json"); // 标记、审计状态与总会话的状态文件不算

const inPlanning = (p) => p.startsWith("docs/planning/") || p.startsWith(".claude/rules/");
// execute 不许写的：与 phase-guard.js 的 docKind 是同一条界线，改一处要改另一处
const frozen = (p) => {
  const l = p.toLowerCase();
  return (l.startsWith("docs/planning/") && l !== "docs/planning/architecture.md") || l === ".claude/rules/review-precedents.md" || l === ".claude/rules/planning-docs.md";
};
const isNote = (p) => p.includes("/") && !p.startsWith(".claude/") && path.posix.basename(p).toLowerCase() === "claude.md";
const scoped = files.filter((p) => !isNote(p));
const bad = (phase === "execute" ? scoped.filter(frozen) : scoped.filter((p) => !inPlanning(p))).sort();

if (!bad.length) {
  try {
    fs.rmSync(statePath, { force: true });
  } catch {}
  process.exit(0);
}

const key = JSON.stringify({ phase, bad });
let prev = "";
try {
  prev = fs.readFileSync(statePath, "utf8");
} catch {}
if (prev === key) process.exit(0);
try {
  fs.writeFileSync(statePath, key);
} catch {}

const list =
  bad.slice(0, 20).map((f) => `  - ${f}`).join("\n") + (bad.length > 20 ? `\n  …共 ${bad.length} 个文件` : "");
const rollback = "（已跟踪文件 `git restore <文件>`；新文件 `git clean -f -- <文件>`）";
const msg =
  phase === "execute"
    ? `[phase-audit] Execute 阶段检测到 step 文件、OVERVIEW、前置提示文件（docs/planning/ 下除 ARCHITECTURE.md 之外的文件）或流程自带的两份规则（.claude/rules/planning-docs.md、review-precedents.md）存在未提交改动：\n${list}\nPlan 要改的按「大偏离」；留给后面 step 的事写进 commit 正文「遗留」，由主会话收尾时记（项目自己的规范与局部规则、ARCHITECTURE.md 与功能目录下的 CLAUDE.md 域笔记不受此限）。若这是你刚才的命令造成的，立即回滚${rollback}后再继续；若是既有改动或用户手动所为，如实向用户说明后继续，不要动它们。`
    : `[phase-audit] ${DOCS_ONLY[phase]} 阶段检测到文档（docs/planning/、.claude/rules/）之外存在未提交改动：\n${list}\n本阶段只允许修改文档与功能目录下的 CLAUDE.md 域笔记${phase === "compress" ? "；代码注释里还没有的「为什么」先留在该功能的域笔记" : ""}。若这是你刚才的命令造成的，立即回滚${rollback}后再继续；若是既有改动、构建产物或用户手动所为，如实向用户说明后继续，不要动它们。`;
console.error(msg);
process.exit(2);
