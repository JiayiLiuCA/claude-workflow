#!/usr/bin/env node
/**
 * phase-guard.test.js — phase-guard.js 的自测。改动 guard 后必跑。
 * 用法：node .claude/hooks/phase-guard.test.js
 * 在系统临时目录搭 fixture 项目，逐用例喂 stdin JSON、断言退出码。
 * 覆盖：Write/Edit 路径判断、Bash 写入启发式（重定向 / heredoc / tee / sed -i / mv / mkdir / git rm）、
 *       PowerShell cmdlet、变量路径 fail-open、标记文件与截图目录豁免、域笔记（功能目录下的 CLAUDE.md）各阶段可写、
 *       execute 可写规范与 ARCHITECTURE、不可写 step 文件 / OVERVIEW / 前置提示文件 / 审查判例、
 *       项目根 package.json 为 "type": "module" 时仍按 CommonJS 加载。
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const GUARD = path.join(__dirname, "phase-guard.js");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "phase-guard-test-"));
fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
const marker = path.join(root, ".claude", "workflow-phase");

function setMarker(value, encoding) {
  if (value === null) {
    fs.rmSync(marker, { force: true });
    return;
  }
  if (encoding === "utf16le") {
    // 模拟 PowerShell 重定向写出的 UTF-16LE + BOM
    fs.writeFileSync(marker, Buffer.from("﻿" + value, "utf16le"));
  } else {
    fs.writeFileSync(marker, value);
  }
}

function run(input) {
  return spawnSync(process.execPath, [GUARD], {
    input,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  }).status;
}

const j = (filePath, tool = "Write") =>
  JSON.stringify({ tool_name: tool, tool_input: { file_path: filePath } });
const b = (command, tool = "Bash") => JSON.stringify({ tool_name: tool, tool_input: { command } });
const abs = (rel) => path.join(root, rel);

// [名称, 标记值(null=无), 标记编码, stdin, 期望退出码]
const CASES = [
  // ---- Write / Edit ----
  ["无标记：写 planning 放行", null, undefined, j(abs("docs/planning/OVERVIEW.md")), 0],
  ["execute：写 OVERVIEW 拒绝（相对路径）", "execute", undefined, j("docs/planning/OVERVIEW.md", "Edit"), 2],
  ["execute：写 step 文件拒绝", "execute", undefined, j(abs("docs/planning/STEPS/03-export.md"), "Edit"), 2],
  ["execute：写前置提示文件拒绝", "execute", undefined, j(abs("docs/planning/MILESTONES/01-ocr.md")), 2],
  ["execute：写 ARCHITECTURE 放行（相对路径）", "execute", undefined, j("docs/planning/ARCHITECTURE.md", "Edit"), 0],
  ["execute：写代码放行", "execute", undefined, j(abs("backend/app/main.py")), 0],
  ["plan：写代码拒绝（绝对路径反斜杠）", "plan", undefined, j(abs("backend\\app\\main.py")), 2],
  ["plan：写 plan 文档放行", "plan", undefined, j("docs/planning/STEPS/03-export.md"), 0],
  ["plan：repo 外路径放行", "plan", undefined, j(path.join(os.tmpdir(), "scratch.md")), 0],
  ["compress：写代码拒绝", "compress", undefined, j(abs("src/foo.ts")), 2],
  ["compress：写 planning 放行", "compress", undefined, j(abs("docs/planning/ARCHITECTURE.md")), 0],
  ["UTF-16 标记 compress：写代码拒绝", "compress", "utf16le", j(abs("src/foo.ts")), 2],
  ["旧版的 close 标记不再生效：写代码放行", "close", undefined, j(abs("src/foo.ts")), 0],
  ["非法 JSON：fail-open 放行", "execute", undefined, "{not json", 0],
  ["roadmap：写 OVERVIEW 放行", "roadmap", undefined, j("docs/planning/OVERVIEW.md", "Edit"), 0],
  ["roadmap：写代码拒绝", "roadmap", undefined, j(abs("src/foo.ts")), 2],
  ["compress：写 .claude/rules 放行", "compress", undefined, j(abs(".claude/rules/backend.md")), 0],
  ["compress：写审查判例放行", "compress", undefined, j(abs(".claude/rules/review-precedents.md")), 0],
  ["execute：写 .claude/rules 放行", "execute", undefined, j(abs(".claude\\rules\\backend.md")), 0],
  ["execute：Bash 追加 .claude/rules 放行", "execute", undefined, b("echo x >> .claude/rules/frontend.md"), 0],
  ["execute：写审查判例拒绝", "execute", undefined, j(abs(".claude/rules/review-precedents.md"), "Edit"), 2],
  ["execute：Bash 追加审查判例拒绝", "execute", undefined, b("echo x >> .claude/rules/review-precedents.md"), 2],
  ["execute：写文档写作规则（含报警线）拒绝", "execute", undefined, j(abs(".claude/rules/planning-docs.md"), "Edit"), 2],
  ["execute：sed 改报警线拒绝", "execute", undefined, b("sed -i 's/每份文档=8000/每份文档=9000/' .claude/rules/planning-docs.md"), 2],
  ["plan：写文档写作规则放行", "plan", undefined, j(abs(".claude/rules/planning-docs.md"), "Edit"), 0],
  ["execute：跑进度脚本放行", "execute", undefined, b("node scripts/step-status.cjs 3"), 0],
  // .claude/rules/ 下说不准碰到哪个文件的写法：在 execute 下按不可写算（那两份流程规则在里面）
  ["execute：sed -i 通配整个 rules 目录拒绝", "execute", undefined, b("sed -i 's/旧名/新名/g' .claude/rules/*.md"), 2],
  ["execute：rm -rf rules 目录拒绝", "execute", undefined, b("rm -rf .claude/rules"), 2],
  ["execute：cp 到 rules 目录（没写文件名）拒绝", "execute", undefined, b("cp /tmp/planning-docs.md .claude/rules/"), 2],
  ["execute：花括号展开到两份流程规则拒绝", "execute", undefined, b("echo x | tee -a .claude/rules/{planning-docs,review-precedents}.md"), 2],
  ["execute：./ 绕一下的写法拒绝", "execute", undefined, b("echo x >> .claude/rules/./planning-docs.md"), 2],
  ["execute：重复的斜杠拒绝", "execute", undefined, b("echo x >> .claude/rules//review-precedents.md"), 2],
  ["execute：子 shell 里的重定向拒绝", "execute", undefined, b("(echo x >> .claude/rules/planning-docs.md)"), 2],
  ["execute：后台执行的重定向拒绝", "execute", undefined, b("echo x >> .claude/rules/planning-docs.md&"), 2],
  ["execute：循环变量拼出来的文件名拒绝", "execute", undefined, b("for f in planning-docs review-precedents; do echo x >> .claude/rules/$f.md; done"), 2],
  ["execute：文件名里夹引号拒绝", "execute", undefined, b('echo x >> .claude/rules/"planning-docs".md'), 2],
  ["execute：git mv 整个 rules 目录拒绝", "execute", undefined, b("git mv .claude/rules .claude/rules-old"), 2],
  ["execute：经 rules 目录绕到 OVERVIEW 拒绝", "execute", undefined, j(abs(".claude/rules/x/../../../docs/planning/OVERVIEW.md"), "Edit"), 2],
  ["execute：指明了文件的规范照常放行", "execute", undefined, b("sed -i 's/旧名/新名/g' .claude/rules/backend.md .claude/rules/frontend-e2e.md"), 0],
  ["execute：./ 绕一下写项目自己的规范放行", "execute", undefined, b("echo x >> ./.claude/rules/./backend.md"), 0],
  ["execute：只是名字以 architecture.md 结尾的 planning 文件拒绝", "execute", undefined, j(abs("docs/planning/STEPS/03-architecture.md")), 2],
  ["compress：通配整个 rules 目录放行（只能写文档的阶段不分这两种）", "compress", undefined, b("sed -i 's/a/b/' .claude/rules/*.md"), 0],
  // commit 说明里带转义引号又带 >：不是重定向
  ["plan：commit 说明里有转义引号与 > 放行", "plan", undefined, b('git commit -m "Step 3 Plan: 导出（\\"范围\\"里条数 > 100 的另算）"'), 0],
  ["execute：commit 说明里 > 后面跟着 planning 路径放行", "execute", undefined, b('git commit -m "说明 \\"遗留\\" > docs/planning/OVERVIEW.md 由收尾记"'), 0],
  ["execute：双引号外真正的重定向照拦", "execute", undefined, b('echo "a \\"b\\" c" > docs/planning/OVERVIEW.md'), 2],
  // ---- Bash ----
  ["无标记：Bash 写 planning 放行", null, undefined, b("echo x > docs/planning/X.md"), 0],
  ["execute：Bash 重定向写 planning 拒绝", "execute", undefined, b("printf 'x' > docs/planning/OVERVIEW.md"), 2],
  ["execute：Bash 重定向写 ARCHITECTURE 放行", "execute", undefined, b("printf 'x' >> docs/planning/ARCHITECTURE.md"), 0],
  ["execute：变量路径里的 step 文件拒绝", "execute", undefined, b('echo x > "$ROOT/docs/planning/STEPS/03-export.md"'), 2],
  ["execute：变量路径里的规范放行", "execute", undefined, b('echo x >> "$ROOT/.claude/rules/backend.md"'), 0],
  ["execute：Bash 追加写 planning 拒绝（绝对路径）", "execute", undefined, b(`echo x >> "${abs("docs/planning/OVERVIEW.md")}"`), 2],
  ["execute：Bash heredoc 写 planning 拒绝", "execute", undefined, b("cat <<'EOF' > docs/planning/STEPS/02-ocr.md\nhello\nEOF"), 2],
  ["execute：Bash sed -i 改 planning 拒绝", "execute", undefined, b("sed -i 's/a/b/' docs/planning/OVERVIEW.md"), 2],
  ["execute：Bash mkdir planning 子目录拒绝", "execute", undefined, b("mkdir -p docs/planning/STEPS"), 2],
  ["execute：git rm planning 拒绝", "execute", undefined, b("git rm docs/planning/STEPS/02-ocr.md"), 2],
  ["execute：git restore planning 放行（回滚不算写入）", "execute", undefined, b("git restore docs/planning/ARCHITECTURE.md"), 0],
  ["execute：Bash 读 planning、写 /tmp 放行", "execute", undefined, b("cat docs/planning/OVERVIEW.md | grep foo > /tmp/out.txt"), 0],
  ["execute：Bash 写代码放行", "execute", undefined, b("echo 'x' >> src/foo.ts && pnpm test"), 0],
  ["execute：commit message 提到 planning 放行", "execute", undefined, b('git add -A && git commit -m "Step 3 Execute: 按 docs/planning/STEPS 实现"'), 0],
  ["plan：写阶段标记放行", "plan", undefined, b("printf 'plan' > \"$(git rev-parse --show-toplevel)/.claude/workflow-phase\""), 0],
  ["plan：清阶段标记放行", "plan", undefined, b("rm -f \"$(git rev-parse --show-toplevel)/.claude/workflow-phase\""), 0],
  ["compress：清空截图目录放行", "compress", undefined, b("rm -rf .claude/verify/home.png .claude/verify/step-03"), 0],
  ["plan：截图存进截图目录放行", "plan", undefined, j(abs(".claude/verify/home.png")), 0],
  ["compress：截图目录旁的 .claude 文件仍拒绝", "compress", undefined, b("echo x > .claude/verify.txt"), 2],
  ["plan：总会话写状态文件放行", "plan", undefined, j(abs(".claude/advance.json")), 0],
  ["compress：Bash 写总会话状态文件放行", "compress", undefined, b("printf '{}' > .claude/advance.json"), 0],
  ["compress：.claude 下别的 json 仍拒绝", "compress", undefined, j(abs(".claude/settings.json")), 2],
  // 总会话和 step 的会话共用工作树：它读路线图的那条管道（文本里有 docs/planning）在各阶段的标记下都不该被拦
  ["execute：总会话读路线图的管道放行", "execute", undefined, b("git show origin/main:docs/planning/OVERVIEW.md | perl -0pe 's/<!--.*?-->//gs' | sed -n '/^## 路线图/,/^## 待决/p' | grep -E '^#{3,4} |^- (状态|依赖|先讨论|待拆)：'"), 0],
  ["plan：总会话读路线图的管道放行", "plan", undefined, b("git show origin/main:docs/planning/OVERVIEW.md | perl -0pe 's/<!--.*?-->//gs' | sed -n '/^## 路线图/,/^## 待决/p' | grep -E '^#{3,4} |^- (状态|依赖|先讨论|待拆)：'"), 0],
  ["plan：heredoc 正文不当命令解析", "plan", undefined, b("cat <<'EOF' > docs/planning/STEPS/03-export.md\nrm -rf src\necho x > src/a.ts\nEOF"), 0],
  ["plan：Bash 追加写代码拒绝", "plan", undefined, b("echo 'x' >> src/foo.ts"), 2],
  ["plan：Bash tee 写 plan 文档放行", "plan", undefined, b("cat notes.txt | tee docs/planning/STEPS/03-export.md"), 0],
  ["plan：Bash tee 写代码拒绝", "plan", undefined, b("echo x | tee src/a.ts"), 2],
  ["plan：git 分支 / commit 放行", "plan", undefined, b("git fetch origin && git checkout -b feat/step-03-x origin/main && git commit -m 'Step 3 Plan: x'"), 0],
  ["plan：测试命令放行（2>/dev/null）", "plan", undefined, b("cd backend && pytest -q 2>/dev/null"), 0],
  ["plan：mkdir planning 子目录放行", "plan", undefined, b("mkdir -p docs/planning/STEPS"), 0],
  ["compress：Bash mv 代码拒绝", "compress", undefined, b("mv src/a.ts src/b.ts"), 2],
  ["compress：Bash cp 到 planning 放行", "compress", undefined, b("cp /tmp/draft.md docs/planning/MILESTONES/02-ocr.md"), 0],
  ["compress：跑读入量脚本放行", "compress", undefined, b("node scripts/doc-load.cjs --all"), 0],
  ["execute：跑读入量脚本带 base 放行", "execute", undefined, b("node scripts/doc-load.cjs main"), 0],
  ["roadmap：Bash 变量路径 fail-open", "roadmap", undefined, b('echo x > "$OUT/file.txt"'), 0],
  ["roadmap：Bash rm 代码拒绝", "roadmap", undefined, b("rm -rf src/old"), 2],
  // ---- PowerShell ----
  ["execute：PowerShell Set-Content planning 拒绝", "execute", undefined, b("Set-Content -Path docs\\planning\\OVERVIEW.md -Value 'x'", "PowerShell"), 2],
  ["execute：PowerShell 重定向 planning 拒绝", "execute", undefined, b("'x' > docs\\planning\\STEPS\\03-export.md", "PowerShell"), 2],
  ["execute：PowerShell 写 ARCHITECTURE 放行", "execute", undefined, b("Add-Content -Path docs\\planning\\ARCHITECTURE.md -Value 'x'", "PowerShell"), 0],
  ["plan：PowerShell Out-File 代码拒绝", "plan", undefined, b("'x' | Out-File src\\a.ts", "PowerShell"), 2],
  ["plan：PowerShell Remove-Item 代码拒绝", "plan", undefined, b("Remove-Item -Recurse -Force src\\old", "PowerShell"), 2],
  ["plan：PowerShell 读取放行", "plan", undefined, b("Get-Content src\\a.ts | Select-String foo", "PowerShell"), 0],
  ["plan：PowerShell here-string 正文不当命令解析", "plan", undefined, b("@'\nrm src/a.ts\n'@ | Set-Content docs\\planning\\OVERVIEW.md", "PowerShell"), 0],
  // ---- 域笔记：功能目录下的 CLAUDE.md 各阶段可写；根目录与 .claude/ 下的 CLAUDE.md 按代码处理 ----
  ["execute：写域笔记放行", "execute", undefined, j(abs("backend/ocr/CLAUDE.md"), "Edit"), 0],
  ["plan：写域笔记放行（相对路径）", "plan", undefined, j("backend/ocr/CLAUDE.md", "Edit"), 0],
  ["compress：Bash heredoc 新建域笔记放行", "compress", undefined, b("cat <<'EOF' > frontend/src/export/CLAUDE.md\n# export\nEOF"), 0],
  ["roadmap：写域笔记放行（反斜杠路径）", "roadmap", undefined, j(abs("backend\\ocr\\CLAUDE.md")), 0],
  ["plan：写根目录 CLAUDE.md 拒绝", "plan", undefined, j(abs("CLAUDE.md"), "Edit"), 2],
  ["compress：写 .claude/CLAUDE.md 拒绝", "compress", undefined, j(abs(".claude/CLAUDE.md")), 2],
  ["plan：写功能目录的其他 md 拒绝", "plan", undefined, j(abs("backend/ocr/README.md")), 2],
];

let failed = 0;
let total = 0;
const check = (name, expect, got) => {
  total++;
  const ok = got === expect;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  (expect ${expect}, got ${got})`);
};
for (const [name, phase, enc, input, expect] of CASES) {
  setMarker(phase, enc);
  check(name, expect, run(input));
}

// 项目根 package.json 为 "type": "module" 时，没有 hooks/package.json 的 hook 一启动就因
// require is not defined 以 exit 1 退出；Claude Code 只认 exit 2 为拦截，守卫静默失效。
const esm = fs.mkdtempSync(path.join(os.tmpdir(), "phase-guard-esm-"));
const esmHooks = path.join(esm, ".claude", "hooks");
fs.mkdirSync(esmHooks, { recursive: true });
fs.writeFileSync(path.join(esm, "package.json"), '{ "type": "module" }\n');
for (const f of ["phase-guard.js", "package.json"]) {
  if (fs.existsSync(path.join(__dirname, f))) fs.copyFileSync(path.join(__dirname, f), path.join(esmHooks, f));
}
fs.writeFileSync(path.join(esm, ".claude", "workflow-phase"), "execute");
const esmGot = spawnSync(process.execPath, [path.join(esmHooks, "phase-guard.js")], {
  input: j("docs/planning/OVERVIEW.md"),
  env: { ...process.env, CLAUDE_PROJECT_DIR: esm },
}).status;
check('项目根 "type": "module"：execute 写 planning 仍拒绝', 2, esmGot);

fs.rmSync(root, { recursive: true, force: true });
fs.rmSync(esm, { recursive: true, force: true });
console.log(failed ? `\n${failed} 个用例失败（共 ${total}）` : `\n全部通过（${total} 用例）`);
process.exit(failed ? 1 : 0);
