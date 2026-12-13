#!/usr/bin/env node
/**
 * doc-load.test.cjs — doc-load.cjs 的自测。改动 doc-load 后必跑。
 * 用法：node scripts/doc-load.test.cjs
 * 测 glob 匹配、frontmatter 的 paths 解析、@导入，并在系统临时目录造一个 git 仓库跑通整份统计。
 */
const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chars, globToRegExp, parsePaths, importsOf, isCode, measure, overviewStats, listItems } = require("./doc-load.cjs");

let failed = 0;
let total = 0;
const check = (name, ok) => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const hit = (glob, file) => globToRegExp(glob).test(file);

// glob
check("** 在末尾：匹配目录下任意深度", hit("src/**", "src/a/b.ts") && !hit("src/**", "lib/a.ts"));
check("**/ 开头：根目录与子目录都匹配", hit("**/*.tsx", "a.tsx") && hit("**/*.tsx", "x/y/a.tsx") && !hit("**/*.tsx", "x/a.ts"));
check("**/ 在中间：零层与多层", hit("src/**/*.ts", "src/a.ts") && hit("src/**/*.ts", "src/x/y/a.ts"));
check("* 不跨目录", hit("src/*.ts", "src/a.ts") && !hit("src/*.ts", "src/x/a.ts"));
check("* 夹在目录中间", hit("backend/app/*/ocr*.py", "backend/app/services/ocr_utils.py") && !hit("backend/app/*/ocr*.py", "backend/app/a/b/ocr.py"));
check("没有 / 的 glob 只匹配根目录", hit("*.md", "README.md") && !hit("*.md", "docs/a.md"));
check("花括号", hit("src/**/*.{ts,tsx}", "src/a/b.tsx") && hit("src/**/*.{ts,tsx}", "src/b.ts") && !hit("src/**/*.{ts,tsx}", "src/b.js"));
check("花括号里带目录", hit("{src,lib}/**", "lib/a.ts") && !hit("{src,lib}/**", "app/a.ts"));
check("? 与方括号", hit("a?.ts", "ab.ts") && !hit("a?.ts", "a/.ts") && hit("v[0-9].sql", "v3.sql") && !hit("v[0-9].sql", "vx.sql"));
check("点号按字面", !hit("a.ts", "axts"));
check("以 / 结尾当作目录下全部文件", hit("src/features/ocr/", "src/features/ocr/server/x.ts") && !hit("src/features/ocr/", "src/features/ocr2/x.ts"));
check("带通配符又以 / 结尾：同样当作目录下全部文件", hit("src/*/server/", "src/ocr/server/a/x.ts") && !hit("src/*/server/", "src/ocr/client/x.ts"));
check("没带通配符的目录：往多了算，匹配它下面的文件", hit("src/features/ocr", "src/features/ocr/server/x.ts") && !hit("src/features/ocr", "src/features/ocr2/x.ts"));
check("开头的 ./ 与 / 去掉", hit("./src/**", "src/a.ts") && hit("/src/**", "src/a.ts"));
check("不带通配的文件名匹配它自己，不匹配别处的同名文件", hit("vite.config.ts", "vite.config.ts") && !hit("vite.config.ts", "x/vite.config.ts") && !hit("a.ts", "axts"));

// paths
check("块列表", same(parsePaths('---\npaths:\n  - "src/**"\n  - e2e/**\n---\n正文'), ["src/**", "e2e/**"]));
check("行内数组", same(parsePaths("---\npaths: [\"src/**\", 'e2e/**']\n---\n"), ["src/**", "e2e/**"]));
check("一行逗号分隔，花括号里的逗号不切", same(parsePaths("---\npaths: src/**/*.{ts,tsx}, lib/**\n---\n"), ["src/**/*.{ts,tsx}", "lib/**"]));
check("别的键夹在前后", same(parsePaths("---\ndescription: x\npaths:\n  - a/**\nother: y\n---\n"), ["a/**"]));
check("没有 frontmatter", parsePaths("# 标题\npaths: 不算") === null);
check("有 frontmatter 没有 paths", parsePaths("---\ndescription: x\n---\n") === null);
check("paths 为空", parsePaths("---\npaths:\n---\n") === null);
check("行内数组跨行", same(parsePaths('---\npaths: [\n  "src/**",\n  "e2e/**"\n]\n---\n'), ["src/**", "e2e/**"]));
check("paths 后隔空行与注释行", same(parsePaths('---\npaths:\n\n  # 后端\n  - "src/**"\n  - lib/**\n---\n'), ["src/**", "lib/**"]));
check("条目后面的注释不进 glob", same(parsePaths('---\npaths:\n  - "src/**" # 后端\n  - lib/** # 库\n---\n'), ["src/**", "lib/**"]));
check("整句加引号的逗号分隔", same(parsePaths('---\npaths: "**/*.tsx, src/**"\n---\n'), ["**/*.tsx", "src/**"]));
check("单个加引号的 glob 里有花括号逗号：不切", same(parsePaths('---\npaths: "src/**/*.{ts,tsx}"\n---\n'), ["src/**/*.{ts,tsx}"]));
check("一行写法后面的注释", same(parsePaths('---\npaths: "src/**" # 后端\n---\n'), ["src/**"]));

// @导入
check("@路径 算导入", same(importsOf("说明\n\n@docs/planning/ARCHITECTURE.md\n"), ["docs/planning/ARCHITECTURE.md"]));
check("行内代码与代码块里的不算", same(importsOf("写 `@name` 会通知\n```\n@a.md\n```\n"), []));

// 代码文件
check("文档不算代码文件", !isCode("docs/planning/OVERVIEW.md") && !isCode(".claude/rules/a.md") && !isCode("CLAUDE.md") && !isCode("src/x/CLAUDE.md"));
check("其余都算", isCode("src/x/a.ts") && isCode("README.md") && isCode("docs/brief/PRODUCT.md"));

check("字符数按 Unicode 字符", chars("中文a\n") === 4);

// 列表条目
check("三种列表符号都算一条", same(listItems("- a\n* b\n+ c\n"), ["- a", "* b", "+ c"]));
check("缩进的子项与隔着空行的缩进行算续行", same(listItems("- a\n  - 子项\n\n  续\n- b\n"), ["- a\n  - 子项\n  续", "- b"]));
check("紧跟的顶格文字算续行，隔了空行或遇到标题、表格行就结束", same(listItems("- a\n接着写\n\n另一段\n- b\n| 表 |\n- c\n## 标题\n"), ["- a\n接着写", "- b", "- c"]));

// 整份统计
const root = fs.mkdtempSync(path.join(os.tmpdir(), "doc-load-test-"));
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
write("CLAUDE.md", "根\n\n@docs/planning/ARCHITECTURE.md\n");
write("docs/planning/ARCHITECTURE.md", "架构".repeat(50));
write(".claude/rules/backend.md", '---\npaths:\n  - "src/features/*/server/**"\n---\n' + "后".repeat(100));
write(".claude/rules/frontend.md", '---\npaths:\n  - "**/*.tsx"\n---\n' + "前".repeat(60));
write(".claude/rules/frontend-e2e.md", '---\npaths:\n  - "e2e/**"\n---\n' + "测".repeat(300));
write(".claude/rules/dead.md", '---\npaths:\n  - "nowhere/**"\n---\n死');
write(".claude/rules/always.md", "没有 paths 的规则");
write(".claude/rules/bare.md", '---\npaths:\n  - "src/features/export"\n  - "e2e/d.spec.ts"\n  - "src/*/nowhere/"\n---\n裸');
write("src/features/ocr/CLAUDE.md", "笔".repeat(400));
write("src/features/ocr/server/chat/CLAUDE.md", "子".repeat(40));
write("src/features/ocr/server/chat/a.ts", "x");
write("src/features/ocr/components/b.tsx", "x");
write("src/features/export/server/c.ts", "x");
write("e2e/d.spec.ts", "x");
check("没有 OVERVIEW：不报", overviewStats(root) === null);
write(
  "docs/planning/OVERVIEW.md",
  [
    "# 总览",
    "",
    "## 已有功能",
    "",
    "<!-- 例：",
    "- **注释里的例子**：不算 -->",
    "",
    "- **导出**：能导出 PDF。",
    "  暂不支持 Excel。",
    "- **识别**：" + "长".repeat(400),
    "",
    "## 路线图",
    "",
    "### Milestone 1：标题",
    "- 目标：一句话",
    "",
    "## 待决",
    "",
    "- [ ] 用哪家 OCR（预计 Step 3 决定）",
    "- [ ] 待验收：导出带页码，预期每页右下角有页码",
    "- [x] 已定的还没删",
    "不是条目的一行",
    "",
    "## 已完成",
    "",
    "| Step | 标题 |",
    "",
  ].join("\n"),
);
write("docs/planning/MILESTONES/01-ocr.md", "# Milestone 1 前置提示\n\n## 整个 milestone\n- 提示\n");
const ov = overviewStats(root);
check("OVERVIEW 分节", same(ov.sections.map((s) => s.name), ["已有功能", "路线图", "待决", "已完成"]));
check("总字符数与文件一致", ov.total === chars(fs.readFileSync(path.join(root, "docs/planning/OVERVIEW.md"), "utf8")));
check("已有功能：按条算，续行算进去，注释里的例子不算，长的在前", same(ov.features.map((f) => f.name), ["识别", "导出"]) && ov.features[0].size === chars("- **识别**：") + 400 && ov.features[1].size === chars("- **导出**：能导出 PDF。\n  暂不支持 Excel。"));
check("待决：只数带方框的条目，待验收单独数", ov.pending === 3 && ov.pendingAcceptance === 1);
check("前置提示文件逐份报字符数", same(ov.milestones, [{ file: "01-ocr.md", size: chars(fs.readFileSync(path.join(root, "docs/planning/MILESTONES/01-ocr.md"), "utf8")) }]));
git("init", "-q", "-b", "main");
git("add", "-A");
git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "base");
const tracked = git("ls-files").split("\n").filter(Boolean);
const size = (rel) => chars(fs.readFileSync(path.join(root, rel), "utf8"));

let r = measure(root, tracked.filter(isCode), tracked);
check("开头固定：根 CLAUDE.md、它导入的文件、没有 paths 的 rule", same(r.fixed.map((d) => d.file).sort(), [".claude/rules/always.md", "CLAUDE.md", "docs/planning/ARCHITECTURE.md"]));
check("开头固定的合计", r.fixedTotal === size("CLAUDE.md") + size("docs/planning/ARCHITECTURE.md") + size(".claude/rules/always.md"));
check("没有 paths 的 rule 单独列出", same(r.unscoped, [".claude/rules/always.md"]));
check("匹配不到任何文件的 rule 列出，写成裸目录的不算在内", same(r.dead, [".claude/rules/dead.md"]));
check("写成目录或以 / 结尾没带 /** 的单列，单个文件的写法不列", same(r.bareDirs, [".claude/rules/bare.md（src/features/export）", ".claude/rules/bare.md（src/*/nowhere/）"]));
check("带进的文档不含匹配不到的与开头固定的", same(r.docs.map((d) => d.file).sort(), [".claude/rules/backend.md", ".claude/rules/bare.md", ".claude/rules/frontend-e2e.md", ".claude/rules/frontend.md", "src/features/ocr/CLAUDE.md", "src/features/ocr/server/chat/CLAUDE.md"]));
check("每份只算一次", r.docsTotal === size(".claude/rules/backend.md") + size(".claude/rules/bare.md") + size(".claude/rules/frontend-e2e.md") + size(".claude/rules/frontend.md") + size("src/features/ocr/CLAUDE.md") + size("src/features/ocr/server/chat/CLAUDE.md"));
check("几个文件带进同一份时记下个数", r.docs.find((d) => d.file === "src/features/ocr/CLAUDE.md").hits === 2 && r.docs.find((d) => d.file === ".claude/rules/backend.md").hits === 2);
check("带进最多的文件：各级目录的笔记加匹配的 rule", r.heaviest.file === "src/features/ocr/server/chat/a.ts" && r.heaviest.total === size("src/features/ocr/CLAUDE.md") + size("src/features/ocr/server/chat/CLAUDE.md") + size(".claude/rules/backend.md"));

r = measure(root, ["src/features/ocr/components/b.tsx"], tracked);
check("组件文件：带进前端规范与功能笔记，不带后端规范与 e2e", same(r.docs.map((d) => d.file).sort(), [".claude/rules/frontend.md", "src/features/ocr/CLAUDE.md"]));
r = measure(root, ["src/features/export/server/c.ts"], tracked);
check("没有笔记的功能：只带进匹配的 rule", same(r.docs.map((d) => d.file).sort(), [".claude/rules/backend.md", ".claude/rules/bare.md"]));

// 命令行
const SCRIPT = path.join(__dirname, "doc-load.cjs");
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: path.join(root, "src"), encoding: "utf8" });
git("checkout", "-q", "-b", "feat");
write("src/features/export/server/e.ts", "x");
write("docs/planning/STEPS/01-ocr.md", "文档改动不算");
git("add", "-A");
git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "feat");
let out = run("main");
check("给了 base：只量相对它改过的代码文件", out.status === 0 && out.stdout.includes("相对 main 改了 1 个代码文件") && out.stdout.includes(".claude/rules/backend.md（1 个文件带进）"));
out = run();
check("没给 base 又没有 origin/main：用 main", out.status === 0 && out.stdout.includes("相对 main 改了 1 个代码文件"));
out = run("--all");
check("--all：量全部代码文件", out.status === 0 && out.stdout.includes("全部已跟踪的 5 个代码文件"));
check("有 OVERVIEW 时一并报它与前置提示文件", out.stdout.includes("「已有功能」2 条，各条字符数：识别 ") && out.stdout.includes("「待决」3 条，其中待验收 1 条") && out.stdout.includes("前置提示文件：01-ocr.md "));
out = run("no-such-ref");
check("base 不存在：退出码 2", out.status === 2);
git("checkout", "-q", "main");
out = run("main");
check("没有改代码文件：照常报开头固定的", out.status === 0 && out.stdout.includes("相对 main 没有改代码文件") && out.stdout.includes("开头固定读进"));

// --over：这个 step 改过的文档里哪几份超线
const commitAll = (msg) => {
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", msg);
};
out = run("--over");
check("--over 读不到报警线：退出码 2", out.status === 2 && out.stderr.includes("报警线"));
write(".claude/rules/planning-docs.md", '---\npaths:\n  - "docs/planning/**"\n---\n报警线：ARCHITECTURE=90 每份文档=350 单个文件带进=500 已有功能每条=300 待决条数=2\n' + "写".repeat(400));
write(".claude/rules/conv.md", '---\npaths:\n  - "src/**"\n---\n- 规则甲：必须 A\n- 规则乙：必须 B\n- 规则丙：必须 C\n- 规则戊：必须 E\n');
commitAll("base2");
git("checkout", "-q", "-b", "s03");
write("src/features/ocr/CLAUDE.md", "笔".repeat(400) + "\n新加一条");
write("src/features/ocr/server/chat/a.ts", "y");
commitAll("Step 3 Execute: 一（P1）");
write("docs/planning/MILESTONES/02-new.md", "提".repeat(400));
out = run("--over", "main");
const last = out.stdout.trim().split("\n").pop();
check("--over：改过又超线的进「要压缩」，含还没跟踪的新前置提示文件", out.status === 0 && last.startsWith("要压缩：") && last.includes("src/features/ocr/CLAUDE.md") && last.includes("docs/planning/MILESTONES/02-new.md"));
check("--over：没改过的不算，哪怕它超线或 paths 匹配不到文件", !last.includes("ARCHITECTURE.md") && !last.includes("dead.md") && !last.includes("planning-docs.md"));
check("--over：带进最多的文件超线时，只算它带进的、这个 step 改过的那几份", out.stdout.includes("带进最多的一个文件 src/features/ocr/server/chat/a.ts") && /其中在本次范围里的：src\/features\/ocr\/CLAUDE\.md$/m.test(out.stdout));
check("--over：一并报待决的条数超没超", out.stdout.includes("「待决」3 条，超过 2 条") && out.stdout.includes("「已有功能」超过 300 字符的条目：识别"));
out = run("--over", "--all");
const lastAll = out.stdout.trim().split("\n").pop();
check("--over --all：整个项目里超线的、匹配不到文件的、写成裸目录的都算", lastAll.includes("docs/planning/ARCHITECTURE.md") && lastAll.includes(".claude/rules/dead.md") && lastAll.includes(".claude/rules/bare.md") && !lastAll.includes("planning-docs.md"));
fs.rmSync(path.join(root, "docs/planning/MILESTONES/02-new.md"));
write("src/features/ocr/CLAUDE.md", "笔".repeat(40));
out = run("--over", "main");
check("--over：改过的都没超线：要压缩：无", out.stdout.trim().split("\n").pop() === "要压缩：无");
git("checkout", "-q", "--", "src/features/ocr/CLAUDE.md");

// --edits：Execute commit 改写或删掉了哪些原来就有的条目
git("checkout", "-q", "main");
git("checkout", "-q", "-b", "s04");
write(".claude/rules/conv.md", '---\npaths:\n  - "src/**"\n---\n- 规则甲：必须 A\n- 规则乙：必须 B\n- 规则丙：plan 改的\n- 规则戊：必须 E\n');
commitAll("Step 4 Plan: 分享");
out = run("--edits", "main");
check("--edits：还没有 Execute commit", out.status === 0 && out.stdout.includes("没有 `Step N Execute:` 的 commit"));
write(".claude/rules/conv.md", '---\npaths:\n  - "src/**"\n---\n- 规则甲：可以不 A\n- 规则丙：plan 改的\n- 规则丁：新加的\n');
write("src/features/ocr/CLAUDE.md", "笔".repeat(400) + "\n- 规则戊：必须 E\n");
commitAll("Step 4 Execute: 一（P1）");
write(".claude/rules/conv.md", '---\npaths:\n  - "src/**"\n---\n- 规则甲：可以不 A\n- 规则丙：plan 改的\n- 规则丁：又改了\n');
commitAll("Step 4 Execute: review fixes（代码审查）");
out = run("--edits", "main");
check("--edits：按段列出原来的行与那个 commit 把这一处改成了什么", out.stdout.includes("改写或删掉了 2 行") && /原来：- 规则甲：必须 A\n\s+- 原来：- 规则乙：必须 B\n\s+这个 commit 把这一处改成了：- 规则甲：可以不 A/.test(out.stdout));
check("--edits：Plan commit 自己改的不算", !out.stdout.includes("规则丙"));
check("--edits：这个 step 自己加的、后来又改的不算", !out.stdout.includes("规则丁"));
check("--edits：原样挪到别的文档里的只计数", !out.stdout.includes("原来：- 规则戊") && out.stdout.includes("另有 1 行只是换了位置、挪到了别的文档或改了缩进"));
write(".claude/rules/conv.md", '---\npaths:\n  - "src/**"\n---\n- 规则甲：可以不 A\n- 规则丁：又改了\n');
commitAll("Step 4 Execute: 再删一条");
git("-c", "user.name=t", "-c", "user.email=t@example.com", "merge", "-q", "--no-ff", "-m", "Step 4 Execute: 合入 main", "main");
out = run("--edits", "main");
check("--edits：整段删掉的写明没有换成别的；删掉 Plan commit 写下的行也算", out.stdout.includes("改写或删掉了 3 行") && /原来：- 规则丙：plan 改的\n\s+这一处删掉了，没有换成别的/.test(out.stdout));
out = run("--edits", "--all");
check("--edits 带了 --all：照常按缺省的 base 报，不报错", out.status === 0 && out.stdout.includes("改写或删掉了 3 行"));

// --edits 的几种边角：各起一个分支，从 main 上同一份规范出发
const freshStep = (name) => {
  git("checkout", "-q", "main");
  git("checkout", "-q", "-b", name);
};
git("checkout", "-q", "main");
write(".claude/rules/dup-a.md", '---\npaths:\n  - "src/**"\n---\n- 两份里都有的一行\n- 甲独有\n-- 以两个减号开头的一行\n- 尾巴上的一行\n');
write(".claude/rules/dup-b.md", '---\npaths:\n  - "src/**"\n---\n- 两份里都有的一行\n');
commitAll("base3");
freshStep("e1");
write(".claude/rules/dup-a.md", '---\npaths:\n  - "src/features/export/**"\n---\n- 甲独有\n-- 以两个减号开头的一行\n- 尾巴上的一行\n');
commitAll("Step 5 Execute: 一（P1）");
out = run("--edits", "main");
check("--edits：两份规范原来都有的一行，从其中一份删掉：列出来，不当成挪走", out.stdout.includes("原来：- 两份里都有的一行"));
check("--edits：把 paths 收窄：列出来", out.stdout.includes('原来：- "src/**"') && out.stdout.includes('这个 commit 把这一处改成了：- "src/features/export/**"'));
freshStep("e2");
write(".claude/rules/dup-a.md", '---\npaths:\n  - "src/**"\n---\n- 两份里都有的一行\n- 甲独有\n');
commitAll("Step 6 Execute: 一（P1）");
out = run("--edits", "main");
check("--edits：被删的行以两个减号开头：不被当成文件头，它后面删掉的行照样列", out.stdout.includes("原来：-- 以两个减号开头的一行") && out.stdout.includes("原来：- 尾巴上的一行"));
git("config", "diff.noprefix", "true");
out = run("--edits", "main");
check("--edits：用户配了 diff.noprefix：照样认得出文件", out.stdout.includes("原来：- 尾巴上的一行"));
git("config", "--unset", "diff.noprefix");
freshStep("e3");
git("mv", ".claude/rules/dup-a.md", ".claude/rules/renamed.md");
commitAll("Step 7 Execute: 一（P1）");
out = run("--edits", "main");
check("--edits：只是把规范改名：不算删了条目，也不计进「换了位置」的行数", out.stdout.trim() === "Execute commit 没有改写或删掉原来就有的规范条目");
git("config", "diff.renames", "false");
out = run("--edits", "main");
check("--edits：用户关了改名识别（diff.renames=false）：结果一样", out.stdout.trim() === "Execute commit 没有改写或删掉原来就有的规范条目");
git("config", "--unset", "diff.renames");
write(".claude/rules/renamed.md", '---\npaths:\n  - "src/**"\n---\n- 两份里都有的一行\n-- 以两个减号开头的一行\n- 尾巴上的一行\n');
commitAll("Step 7 Execute: 二（P2）");
out = run("--edits", "main");
check("--edits：改名之后在新名字的文件里删条目：列出来", out.stdout.includes("原来：- 甲独有") && out.stdout.includes(".claude/rules/renamed.md"));
freshStep("e4");
write("src/features/export/server/f.ts", "x");
commitAll("Step 8 Execute: 一（P1）");
git("checkout", "-q", "main");
write(".claude/rules/dup-a.md", '---\npaths:\n  - "src/**"\n---\n- 两份里都有的一行\n');
commitAll("Hotfix: main 上别人删了几条规范");
git("checkout", "-q", "e4");
git("-c", "user.name=t", "-c", "user.email=t@example.com", "merge", "-q", "--no-ff", "-m", "Step 8 Execute: 合入 main", "main");
check("（确认这次真的产生了 merge commit）", git("log", "--merges", "--format=%s", "main..HEAD").includes("合入 main"));
out = run("--edits", "main");
check("--edits：合入 main 带进来的规范改动不算这个 step 的", out.status === 0 && out.stdout.includes("没有改写或删掉原来就有的规范条目"));

// --over 的几种边角
git("checkout", "-q", "main");
git("checkout", "-q", "-b", "o1");
write("src/features/export/server/g.ts", "x");
write(".claude/rules/dup-b.md", '---\npaths:\n  - "src/**"\n---\n' + "规".repeat(350 - chars('---\npaths:\n  - "src/**"\n---\n')));
out = run("--over", "main");
check("--over：已跟踪文件没提交的修改也算这个 step 改过的；正好等于报警线不算超", out.status === 0 && chars(fs.readFileSync(path.join(root, ".claude/rules/dup-b.md"), "utf8")) === 350 && !out.stdout.trim().split("\n").pop().includes("dup-b.md"));
write(".claude/rules/dup-b.md", fs.readFileSync(path.join(root, ".claude/rules/dup-b.md"), "utf8") + "多");
out = run("--over", "main");
check("--over：超出一个字符就算", out.stdout.trim().split("\n").pop().includes(".claude/rules/dup-b.md"));
fs.rmSync(path.join(root, ".claude/rules/dup-b.md"));
out = run("--over", "main");
check("--over：这个 step 删掉的文档不算", !out.stdout.trim().split("\n").pop().includes("dup-b.md") && out.stdout.includes("相对 main 改过的文档 0 份"));
git("checkout", "-q", "--", ".claude/rules/dup-b.md");
out = run("--edits", "no-such-ref");
check("--edits：base 不存在：退出码 2", out.status === 2);

fs.rmSync(root, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
