#!/usr/bin/env node
/**
 * step-status.test.cjs — step-status.cjs 的自测。改动 step-status 后必跑。
 * 用法：node scripts/step-status.test.cjs
 * 在系统临时目录造 git 仓库，按「状态 → git 上的证据 → 接着做什么」逐行造出来，断言脚本报的状态与「接着做」。
 */
const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { padStep, classify, parseRoadmap, status, format } = require("./step-status.cjs");

let failed = 0;
let total = 0;
const check = (name, ok) => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}`);
};
const dirs = [];

/** 造一个仓库。steps：路线图里的条目 [{ n, title, status }]。 */
function repo(steps = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "step-status-test-"));
  dirs.push(root);
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const write = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  };
  const commit = (subject, body) => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", subject, ...(body ? ["-m", body] : []));
  };
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@t");
  git("config", "user.name", "t");
  write(".gitignore", ".claude/workflow-phase*\n");
  write("docs/planning/OVERVIEW.md", overview(steps));
  commit("Bootstrap: 实例化 planning 文档");
  return { root, git, write, commit };
}

const overview = (steps) =>
  [
    "# 总览",
    "",
    "## 路线图",
    "",
    "<!-- 格式：",
    "#### Step N：标题",
    "- 状态：未开始 / plan 已定稿",
    "-->",
    "",
    "### Milestone 1：导出",
    "- 目标：能导出",
    "- 状态：进行中",
    "- 待拆：Excel 导出",
    "",
    ...steps.flatMap((s) => [`#### Step ${s.n}：${s.title || "标题"}`, "- 目标：x", `- 状态：${s.status || "未开始"}`, ""]),
    "## 待决",
    "",
    "#### Step 99：待决里的假条目",
  ].join("\n");

const stepFile = (segments) =>
  ["# Step 3：导出", "", "## Plan", "", "### 目标", "x", "", ...(segments ? ["### 执行分段", ...Array.from({ length: segments }, (_, i) => `**P${i + 1}：第 ${i + 1} 段**：范围…`), "", "### 文档影响", "无"] : ["### 文档影响", "无"])].join("\n");

/** 在 feat/step-03-export 上把 Step 3 推进到 commits 列出的地方。 */
function step3(r, commits, segments = 2) {
  r.git("checkout", "-q", "-b", "feat/step-03-export");
  r.write("docs/planning/STEPS/03-export.md", stepFile(segments));
  for (const c of commits) r.commit(c);
}
const next = (r, n = "3") => status(r.root, n).next;

// ---- 纯函数 ----
check("编号补零，字母照留", padStep("3") === "03" && padStep("10a") === "10a" && padStep("0") === "00" && padStep("x") === null);
check("标题分类：段，全角半角括号都认", classify("Step 3 Execute: 资料页（P1）", "3").k === 1 && classify("Step 3 Execute: 资料页(P2)", "3").k === 2);
check("标题分类：三种 review fixes", classify("Step 3 Execute: review fixes（范围与测试）", "3").kind === "reviewScope" && classify("Step 3 Execute: review fixes(代码审查)", "3").kind === "reviewCode" && classify("Step 3 Execute: review fixes（验收修改）", "3").kind === "reviewAcceptance");
check("标题分类：plan 的四种", classify("Step 3 Plan: 导出（决议）", "3").state === "draft" && classify("Step 3 Plan: 导出（待定稿）", "3").state === "pending" && classify("Step 3 Plan: 导出", "3").state === "final" && classify("Step 3 Plan: 修订（换存法）", "3").revision === true);
check("标题分类：验收时的修改靠排除法", classify("Step 3 Execute: 按钮改到右边", "3").kind === "acceptanceEdit" && classify("Step 3 Execute: CI fixes", "3").kind === "ciFix" && classify("Step 3 Execute: 验收通过", "3").kind === "accepted");
check("标题分类：别的 step 不算，1 与 10、10a 分得开", classify("Step 10 Plan: x", "1") === null && classify("Step 1a Plan: x", "1") === null && classify("Step 10a Close: x", "10a").kind === "close" && classify("Step 10a Close: x", "10") === null);
check("标题分类：认不出的照实报", classify("Step 3 Discuss: 旧版的阶段", "3").kind === "unknown");
const rm = parseRoadmap(overview([{ n: "3", title: "导出", status: "plan 已定稿" }, { n: "10a", title: "插进来的" }]));
check("路线图：按顺序取条目，注释里与「待决」里的假条目不算", rm.steps.map((s) => s.n).join() === "3,10a" && rm.steps[0].status === "plan 已定稿" && rm.milestones[0].todo === "Excel 导出");

// ---- plan 之前 ----
let r = repo([{ n: "3" }, { n: "4" }]);
let st = status(r.root, "3");
check("没有分支、路线图里排第一：plan 没开始，从 base 开分支", st.plan === "none" && st.planStart.ok && st.planStart.from === "main" && /plan 还没开始：跑 \/plan-step 3/.test(st.next));
st = status(r.root, "4");
check("前面的 step 还没有分支：plan 不能开始", !st.planStart.ok && /plan 还不能开始/.test(st.next));
st = status(r.root, "7");
check("路线图里没有它：先 /roadmap", !st.inRoadmap && /roadmap/.test(st.planStart.why));
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 一（P1）"]);
r.git("checkout", "-q", "main");
st = status(r.root, "4");
check("前一个 step 没审查完：不能提前 plan，报它停在哪", !st.planStart.ok && st.planStart.why.includes("Step 3 Execute: 一（P1）"));
r.git("checkout", "-q", "feat/step-03-export");
r.commit("Step 3 Execute: 二（P2）");
r.commit("Step 3 Execute: review fixes（范围与测试）");
r.commit("Step 3 Execute: review fixes（代码审查）");
r.git("checkout", "-q", "main");
st = status(r.root, "4");
check("前一个 step 审查完、还没合并：提前 plan，从它的分支开", st.planStart.ok && st.planStart.early && st.planStart.from === "feat/step-03-export");
r = repo([{ n: "3" }, { n: "4" }, { n: "5" }]);
check("前面还有两个 step：不能开始", !status(r.root, "5").planStart.ok);

// ---- plan ----
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出（决议）"]);
check("Plan 标题以（决议）结尾：写到一半", status(r.root, "3").plan === "draft" && /接着问/.test(next(r)));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出（待定稿）"]);
check("待定稿、前面没有 step：交出定稿", status(r.root, "3").plan === "pending" && /交出 plan 的定稿/.test(next(r)));
r = repo([{ n: "2" }, { n: "3" }]);
step3(r, ["Step 3 Plan: 导出（待定稿）"]);
check("待定稿、前面的 step 还在路线图里：等它合并", /等它合并/.test(next(r)));
r = repo([{ n: "0", status: "plan 已定稿" }]);
st = status(r.root, "0");
check("Step 0 没有 Plan commit、路线图标的是 plan 已定稿：算已定稿", st.plan === "final" && st.nn === "00");

// ---- 各段与审查 ----
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 3);
check("已定稿、没写代码、Plan 分 3 段：交出 P1", status(r.root, "3").segmentsTotal === 3 && /交出 P1/.test(next(r)));
r.commit("Step 3 Execute: 第一段（P1）");
check("P1 提交了：交出 P2", /交出 P2/.test(next(r)) && status(r.root, "3").executeStarted);
r.commit("Step 3 Execute: 第二段(P2)");
r.commit("Step 3 Execute: 第三段（P3）");
check("三段都提交了：交出审查", /第二步：交出审查/.test(next(r)));
r.commit("Step 3 Execute: review fixes（范围与测试）");
check("只有「范围与测试」：审查做到一半", /审查做到一半/.test(next(r)) && !status(r.root, "3").reviewCode);
r.commit("Step 3 Execute: review fixes（代码审查）");
check("两个 review fixes 都在：从第三步接着做", /第三步起/.test(next(r)) && status(r.root, "3").reviewCode);
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 2);
r.write("docs/planning/STEPS/03-export.md", "# Step 3\n\n## Plan\n\n### 执行分段\n#### P1 第一段\n#### P2 第二段\n\n### 文档影响\n无\n");
r.commit("Step 3 Plan: 修订（换了分段的写法）");
r.commit("Step 3 Execute: 一（P1）");
st = status(r.root, "3");
check("有「执行分段」却数不出 **P{k}：：不猜成 1 段，让会话读 step 文件", st.segmentsTotal === null && /^数不出 Plan 分几段/.test(st.next) && !/第二步：交出审查/.test(st.next));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 一（P1）", "Step 3 Execute: 二（P2）", "Step 3 Execute: 三（P3）"], 2);
check("提交过的段比数出来的多：同样按数不出算", status(r.root, "3").segmentsTotal === null && /数不出 Plan 分几段/.test(next(r)));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 0);
check("Plan 没有「执行分段」：只有 P1", status(r.root, "3").segmentsTotal === 1 && /交出 P1（Plan 分 1 段/.test(next(r)));
r.commit("Step 3 Execute: 全部（P1）");
check("不分段的 P1 提交了：交出审查", /交出审查/.test(next(r)));

// ---- 验收 ----
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 一（P1）", "Step 3 Execute: 二（P2）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）", "Step 3 Execute: CI fixes", "Step 3 Execute: 按钮改到右边"]);
st = status(r.root, "3");
check("审查之后的修改：验收时的修改 1 个，还没再审", st.acceptanceEdits === 1 && !st.acceptanceReviewed && st.afterReview.length === 2);
r.commit("Step 3 Execute: review fixes（验收修改）");
check("最后一个验收修改之后已有再审一轮", status(r.root, "3").acceptanceReviewed && /第三步起/.test(next(r)));
r.commit("Step 3 Execute: 文案再改一次");
check("再审之后又改了：还没再审", !status(r.root, "3").acceptanceReviewed);
r.commit("Step 3 Execute: review fixes（验收修改）");
r.commit("Step 3 Execute: 验收通过");
check("验收通过：从第六步第 1 条做起", /第六步第 1 条/.test(next(r)) && status(r.root, "3").accepted);

// ---- 收尾 ----
r.write("docs/planning/OVERVIEW.md", overview([]));
check("验收通过、OVERVIEW 有没提交的修改：第 3 条做到一半", /第 3 条做到一半/.test(next(r)));
r.git("checkout", "--", "docs/planning/OVERVIEW.md");
r.write("docs/planning/MILESTONES/01-export.md", "# 前置提示\n");
check("验收通过、新建了还没跟踪的前置提示文件：同样算做到一半", /第 3 条做到一半/.test(next(r)));
r.write("docs/planning/OVERVIEW.md", overview([]));
r.commit("Step 3 Close: 导出", "遗留：无\n\n要压缩：.claude/rules/backend.md src/export/CLAUDE.md");
st = status(r.root, "3");
check("分支上有 Close commit、还没合并：第 5 条", st.closeOnBranch && !st.merged && /第六步第 5 条：在本地把分支合进 main/.test(st.next));
r.git("update-ref", "refs/remotes/origin/main", r.git("rev-parse", "main").trim());
check("有 origin 时第 5 条是 push、CI、PR", /push、确认 CI、建 PR/.test(next(r)) && status(r.root, "3").base === "origin/main");
r.git("update-ref", "-d", "refs/remotes/origin/main");
r.git("checkout", "-q", "main");
r.git("merge", "-q", "--no-ff", "-m", "Merge pull request #1", "feat/step-03-export");
st = status(r.root, "3");
check("base 上有 Close commit：已合并，从第 6 条接着做", st.merged && /第六步第 6 条/.test(st.next));
check("已合并：读出 Close commit 正文里要压缩的文件，压缩还没做", st.toCompress.join() === ".claude/rules/backend.md,src/export/CLAUDE.md" && !st.compressed);
r.commit("Workflow: 压缩文档（backend.md）");
check("合并之后 base 上有压缩的 commit：压缩已做完", status(r.root, "3").compressed);
check("已合并时的输出", /已合并：是/.test(format(status(r.root, "3"))) && /压缩：已做完/.test(format(status(r.root, "3"))));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部（P1）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）", "Step 3 Execute: 验收通过"], 0);
r.commit("Step 3 Close: 导出", "遗留：无");
r.git("checkout", "-q", "main");
r.git("merge", "-q", "--no-ff", "-m", "Merge", "feat/step-03-export");
check("Close commit 正文没有「要压缩」一行：不用压缩", status(r.root, "3").toCompress.length === 0);

r = repo([{ n: "3" }]);
r.commit("Roadmap: 调整顺序", "原因见上一个 step：\nStep 3 Close: 这一行在正文里，不是标题");
check("别的 commit 正文里引到「Step 3 Close:」：不算已合并", !status(r.root, "3").merged);

// ---- 编号、分支、工作树 ----
r = repo([{ n: "1" }, { n: "10" }, { n: "10a" }]);
r.git("checkout", "-q", "-b", "feat/step-10-list");
r.commit("Step 10 Plan: 列表");
r.commit("Step 10 Execute: 全部（P1）");
r.git("checkout", "-q", "main");
st = status(r.root, "1");
check("Step 10 的分支与 commit 不算到 Step 1 头上", st.branches.length === 0 && st.plan === "none");
check("Step 10a 也不算到 Step 10 头上", status(r.root, "10a").branches.length === 0 && status(r.root, "10").branch === "feat/step-10-list");
r.git("branch", "feat/step-10-list-2", "feat/step-10-list");
st = status(r.root, "10");
check("有多个匹配的分支：都报出来，不挑", st.branch === null && st.branches.length === 2 && /多个匹配的分支/.test(st.next));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Discuss: 旧版留下的"]);
st = status(r.root, "3");
check("认不出的标题列出来，不算进状态", st.unknown.length === 1 && format(st).includes("Step 3 Discuss: 旧版留下的"));
check("在 step 分支上：不用切", st.switch.ok && st.switch.already);
r.git("checkout", "-q", "main");
check("在 main 上、工作树干净：可以切过去", status(r.root, "3").switch.ok && !status(r.root, "3").switch.already);
r.write("x.txt", "x");
check("工作树有没提交的修改：不能切", !status(r.root, "3").switch.ok);
fs.rmSync(path.join(r.root, "x.txt"));
const wt = path.join(os.tmpdir(), `step-status-wt-${process.pid}`);
r.git("worktree", "add", "-q", wt, "feat/step-03-export");
dirs.push(wt);
st = status(r.root, "3");
check("分支检出在别的工作树里：不能切，报出在哪", !st.switch.ok && /别的工作树/.test(st.switch.why));
r.git("worktree", "remove", "--force", wt);
r.write(".claude/workflow-phase", "execute");
check("阶段标记照实报；不在这个 step 的分支上时不影响「接着做」", status(r.root, "3").tree.marker === "execute" && !/^先处理/.test(next(r)));
r.git("checkout", "-q", "feat/step-03-export");
check("在 step 分支上有阶段标记：先指到「已经交出过的不重新交出」", /^先处理：工作树有阶段标记 execute/.test(next(r)) && /然后：/.test(next(r)));
fs.rmSync(path.join(r.root, ".claude/workflow-phase"));
r.write("src/a.ts", "x");
r.git("stash", "push", "-q", "-u", "-m", "step-03 大偏离：存法换了");
check("有大偏离时暂存的代码：先指到讲暂存的那一条", /^先处理：有大偏离时暂存的代码/.test(next(r)) && status(r.root, "3").stashes.length === 1);
r.git("stash", "drop", "-q");
r.git("checkout", "-q", "main");
r.write("docs/planning/STEPS/03-export.md", "main 上的另一版\n");
r.commit("main 上改了同一个文件");
r.git("checkout", "-q", "feat/step-03-export");
try {
  r.git("merge", "main");
} catch {}
check("合并停在半路：先把冲突合完", /^先处理：合并停在半路/.test(next(r)) && status(r.root, "3").tree.merging);
r.git("merge", "--abort");
r = repo([{ n: "3" }]);
r.git("branch", "attempt/step-03-export");
check("只有留底分支：回滚过，重新 plan", /回滚过/.test(next(r)));

// ---- 命令行 ----
r = repo([{ n: "3", title: "导出", status: "plan 已定稿" }, { n: "4", title: "分享" }]);
let out = spawnSync(process.execPath, [path.join(__dirname, "step-status.cjs"), "--roadmap"], { cwd: r.root, encoding: "utf8" });
check("--roadmap：按顺序列出，报当前与下一个 step、待拆的 milestone", out.status === 0 && out.stdout.includes("1. Step 3：导出｜状态：plan 已定稿") && out.stdout.includes("当前 step：3；下一个 step：4") && out.stdout.includes("Milestone 1（Excel 导出）") && out.stdout.includes("还是骨架：否"));
r = repo([]);
out = spawnSync(process.execPath, [path.join(__dirname, "step-status.cjs"), "--roadmap"], { cwd: r.root, encoding: "utf8" });
check("--roadmap：路线图走完了（没有 step 条目，milestone 还带着状态）不算骨架", out.stdout.includes("还是骨架：否") && out.stdout.includes("当前 step：没有"));
r.write("docs/planning/OVERVIEW.md", "# 总览\n\n## 路线图\n\n### Step 0：可运行骨架\n\n## 待决\n");
r.commit("骨架");
out = spawnSync(process.execPath, [path.join(__dirname, "step-status.cjs"), "--roadmap"], { cwd: r.root, encoding: "utf8" });
check("--roadmap：路线图里一行「状态」都没有：是骨架", out.stdout.includes("还是骨架：是"));
out = spawnSync(process.execPath, [path.join(__dirname, "step-status.cjs"), "3"], { cwd: path.join(r.root, "docs"), encoding: "utf8" });
check("从子目录跑：照样报，最后一行是「接着做」", out.status === 0 && /接着做：/.test(out.stdout.trim().split("\n").pop()));
out = spawnSync(process.execPath, [path.join(__dirname, "step-status.cjs"), "abc"], { cwd: r.root, encoding: "utf8" });
check("编号认不出：退出码 2", out.status === 2);
const esm = fs.mkdtempSync(path.join(os.tmpdir(), "step-status-esm-"));
dirs.push(esm);
fs.mkdirSync(path.join(esm, "scripts"));
fs.writeFileSync(path.join(esm, "package.json"), '{ "type": "module" }\n');
fs.copyFileSync(path.join(__dirname, "step-status.cjs"), path.join(esm, "scripts", "step-status.cjs"));
out = spawnSync(process.execPath, [path.join(esm, "scripts", "step-status.cjs")], { cwd: esm, encoding: "utf8" });
check('项目根 "type": "module"：照常按 CommonJS 加载', out.status === 2 && out.stderr.includes("用法"));

for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
