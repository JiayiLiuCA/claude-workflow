#!/usr/bin/env node
/**
 * phase-audit.test.js — phase-audit.js 的自测。改动 audit 后必跑。
 * 用法：node .claude/hooks/phase-audit.test.js
 * 在系统临时目录 git init 一个 fixture repo，按阶段制造工作树改动，断言退出码与去重行为。
 */
const { spawnSync, execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const AUDIT = path.join(__dirname, "phase-audit.js");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "phase-audit-test-"));
const marker = path.join(root, ".claude", "workflow-phase");
const state = marker + ".audit";

const git = (...args) => execFileSync("git", args, { cwd: root, stdio: ["ignore", "pipe", "ignore"] });
const write = (rel, content) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
};
const setMarker = (v) => (v === null ? fs.rmSync(marker, { force: true }) : write(".claude/workflow-phase", v));
const run = () => spawnSync(process.execPath, [AUDIT], { env: { ...process.env, CLAUDE_PROJECT_DIR: root } }).status;

// fixture repo
git("init", "-q");
git("config", "user.email", "t@t");
git("config", "user.name", "t");
git("config", "core.autocrlf", "false");
write(".gitignore", ".claude/workflow-phase*\n");
write("docs/planning/OVERVIEW.md", "# overview\n");
write("docs/planning/ARCHITECTURE.md", "# architecture\n");
write(".claude/rules/backend.md", "# backend rules\n");
write(".claude/rules/review-precedents.md", "# 判例\n");
write("src/a.ts", "export const a = 1;\n");
write("src/ocr/CLAUDE.md", "# ocr 域笔记\n");
git("add", "-A");
git("commit", "-q", "-m", "init");

let failed = 0;
let total = 0;
const check = (name, expect, got) => {
  total++;
  const ok = got === expect;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  (expect ${expect}, got ${got})`);
};

setMarker("execute");
check("execute：工作树干净放行", 0, run());
write("docs/planning/OVERVIEW.md", "# overview\nchanged\n");
check("execute：planning 被改 → 报告", 2, run());
check("execute：同一改动第二次 → 去重静默", 0, run());
setMarker("plan");
check("plan：同一 planning 改动 → 允许", 0, run());
check("plan：允许时清掉审计状态", false, fs.existsSync(state));
write("src/a.ts", "export const a = 2;\n");
check("plan：代码被改 → 报告", 2, run());
check("plan：同一改动第二次 → 去重静默", 0, run());
write("src/new.ts", "export const b = 1;\n");
check("plan：新增未跟踪代码文件（集合变化）→ 再报告", 2, run());
setMarker("compress");
check("compress：换阶段同一集合 → 再报告", 2, run());
git("checkout", "--", "src/a.ts", "docs/planning/OVERVIEW.md");
fs.rmSync(path.join(root, "src/new.ts"));
check("compress：全部回滚后放行", 0, run());
setMarker("execute");
write("src/a.ts", "export const a = 3;\n");
check("execute：只改代码放行", 0, run());
git("checkout", "--", "src/a.ts");
write(".claude/rules/backend.md", "# backend rules\nchanged\n");
check("execute：改 .claude/rules 下的规范 → 允许", 0, run());
write("docs/planning/ARCHITECTURE.md", "# architecture\nchanged\n");
check("execute：改 ARCHITECTURE → 允许", 0, run());
write(".claude/rules/review-precedents.md", "# 判例\nchanged\n");
check("execute：改审查判例 → 报告", 2, run());
git("checkout", "--", ".claude/rules/review-precedents.md");
write(".claude/rules/planning-docs.md", "# 文档写作规则\n报警线：每份文档=9000\n");
check("execute：改文档写作规则 → 报告", 2, run());
fs.rmSync(path.join(root, ".claude/rules/planning-docs.md"));
write("docs/planning/STEPS/03-export.md", "# Step 3\n");
check("execute：新建 step 文件 → 报告", 2, run());
fs.rmSync(path.join(root, "docs/planning/STEPS"), { recursive: true });
check("execute：回滚后放行", 0, run());
setMarker("plan");
check("plan：改 .claude/rules 与 ARCHITECTURE → 允许", 0, run());
git("checkout", "--", "docs/planning/ARCHITECTURE.md");
setMarker("roadmap");
write("src/a.ts", "export const a = 4;\n");
check("roadmap：改代码 → 报告", 2, run());
git("checkout", "--", "src/a.ts", ".claude/rules/backend.md");
setMarker("execute");
write("src/ocr/CLAUDE.md", "# ocr 域笔记\nexecute 更新\n");
check("execute：改域笔记 → 允许", 0, run());
setMarker("compress");
check("compress：同一域笔记改动 → 允许", 0, run());
write("src/export/CLAUDE.md", "# export 域笔记\n");
check("plan / compress：新建域笔记 → 允许", 0, run());
write("CLAUDE.md", "# root\n");
check("compress：新建根目录 CLAUDE.md → 报告", 2, run());
fs.rmSync(path.join(root, "CLAUDE.md"));
fs.rmSync(path.join(root, "src/export"), { recursive: true });
git("checkout", "--", "src/ocr/CLAUDE.md");
setMarker(null);
write("docs/planning/OVERVIEW.md", "# overview\nchanged again\n");
check("无标记：放行", 0, run());
git("checkout", "--", "docs/planning/OVERVIEW.md");

// 总会话的状态文件：项目的 .gitignore 没写它时也不算越界
write(".claude/advance.json", "{}\n");
setMarker("plan");
check("plan：总会话的状态文件不算越界", 0, run());
fs.rmSync(path.join(root, ".claude", "advance.json"));
setMarker(null);

// 合并停在半路：对方带进来的文件不算越界
git("checkout", "-q", "-b", "other");
write("src/a.ts", "export const a = 100;\n");
write("src/b-from-other.ts", "export const b = 1;\n");
git("add", "-A");
git("commit", "-q", "-m", "对方的改动");
git("checkout", "-q", "-");
write("src/a.ts", "export const a = 200;\n");
git("commit", "-q", "-am", "这边的改动");
try {
  git("merge", "other");
} catch {}
setMarker("plan");
check("plan：合并停在半路（有 MERGE_HEAD）→ 不审计", 0, run());
git("merge", "--abort");
check("plan：合并撤掉后照常放行", 0, run());
setMarker(null);

fs.rmSync(root, { recursive: true, force: true });
console.log(failed ? `\n${failed} 个用例失败（共 ${total}）` : `\n全部通过（${total} 用例）`);
process.exit(failed ? 1 : 0);
