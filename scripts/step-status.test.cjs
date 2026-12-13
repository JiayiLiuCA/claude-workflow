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
const { normStep, padStep, classify, parseRoadmap, status, format } = require("./step-status.cjs");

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
check("标题分类：自由写的 Execute 标题先归「其他」，是不是验收时的修改看它在审查之前还是之后", classify("Step 3 Execute: 按钮改到右边", "3").kind === "other" && classify("Step 3 Execute: CI fixes", "3").kind === "ciFix" && classify("Step 3 Execute: 验收通过", "3").kind === "accepted");
check("编号写成 03 也认，按 Step 3 算", normStep("03") === "3" && normStep("010a") === "10a" && normStep("0") === "0" && normStep("00") === "0" && padStep("03") === "03");
check("标题里的编号写成补零的、开头多了空格的也认", classify("Step 03 Plan: 导出", "3").state === "final" && classify(" Step 3 Execute: 验收通过", "3").kind === "accepted");
check("标题与正文之间没空行（git 把两行并成标题）：后缀之后接着正文也认", classify("Step 3 Plan: 导出（待定稿） 正文第一行", "3").state === "pending" && classify("Step 3 Execute: 一（P1） 偏离：无", "3").k === 1 && classify("Step 3 Execute: review fixes（代码审查） 验收：…", "3").kind === "reviewCode");
check("标题分类：别的 step 不算，1 与 10、10a 分得开", classify("Step 10 Plan: x", "1") === null && classify("Step 1a Plan: x", "1") === null && classify("Step 10a Close: x", "10a").kind === "close" && classify("Step 10a Close: x", "10") === null);
check("标题分类：认不出的照实报", classify("Step 3 Discuss: 旧版的阶段", "3").kind === "unknown");
const rm = parseRoadmap(overview([{ n: "3", title: "导出", status: "plan 已定稿" }, { n: "10a", title: "插进来的" }]));
check("路线图：按顺序取条目，注释里与「待决」里的假条目不算", rm.steps.map((s) => s.n).join() === "3,10a" && rm.steps[0].status === "plan 已定稿" && rm.milestones[0].todo === "Excel 导出");
const rm2 = parseRoadmap("## 路线图\n\n```\n#### Step 9：代码块里的假条目\n```\n#### Step 3 没写冒号\n- 状态：未开始\n#### **Step 4：加粗了**\n#### Step 05：补零的\n- 状态：未开始\n\n## 待决\n");
check("路线图：像 step 而写法不对的条目单列出来，不悄悄跳过；代码块里的不算；编号补零的也认", rm2.steps.map((s) => s.n).join() === "5" && rm2.unknown.length === 2 && rm2.unknown[0].includes("Step 3 没写冒号"));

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
r.git("checkout", "-q", "main");
check("前一个 step 只做完「范围与测试」、代码审查还没做：还不能提前 plan", !status(r.root, "4").planStart.ok);
r.git("checkout", "-q", "feat/step-03-export");
r.commit("Step 3 Execute: review fixes（代码审查）");
r.git("checkout", "-q", "main");
st = status(r.root, "4");
check("前一个 step 审查完、还没合并：提前 plan，从它的分支开", st.planStart.ok && st.planStart.early && st.planStart.from === "feat/step-03-export");
r.git("branch", "feat/step-03-export-2", "feat/step-03-export");
check("前一个 step 有两个审查过的分支：定不了从哪个开，不挑", !status(r.root, "4").planStart.ok && /多个审查过的本地分支/.test(status(r.root, "4").planStart.why));
r.git("branch", "-D", "-q", "feat/step-03-export-2");
check("输出里写明 plan 从哪开分支（skill 照这几个字读）", format(status(r.root, "4")).includes("plan 从哪开分支：提前 plan，从 feat/step-03-export 开") && format(status(r.root, "4")).includes("写代码：还没开始") && format(status(r.root, "4")).includes("审查：没做") && format(status(r.root, "4")).includes("切到 step 分支：不能切：本地没有这个 step 的分支"));
r = repo([{ n: "3" }, { n: "4" }, { n: "5" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部（P1）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）"], 0);
r.git("checkout", "-q", "main");
check("前面还有两个 step：不能开始，哪怕第一个已经审查过", !status(r.root, "5").planStart.ok && /前面还有 2 个 step/.test(status(r.root, "5").planStart.why));
check("从 base 开分支时的输出", format(status(repo([{ n: "3" }]).root, "3")).includes("plan 从哪开分支：从 main 开"));

// ---- plan ----
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出（决议）"]);
check("Plan 标题以（决议）结尾：写到一半", status(r.root, "3").plan === "draft" && /接着问/.test(next(r)));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出（待定稿）"]);
check("待定稿、前面没有 step：交出定稿", status(r.root, "3").plan === "pending" && /交出 plan 的定稿/.test(next(r)) && format(status(r.root, "3")).includes("plan：待定稿"));
r = repo([{ n: "2" }, { n: "3" }]);
step3(r, ["Step 3 Plan: 导出（待定稿）"]);
check("待定稿、前面的 step 还在路线图里：等它合并", /等它合并/.test(next(r)));
r = repo([{ n: "0", status: "plan 已定稿" }]);
st = status(r.root, "0");
check("Step 0 没有 Plan commit、路线图标的是 plan 已定稿：算已定稿", st.plan === "final" && st.nn === "00");

// ---- 各段与审查 ----
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 3);
check("已定稿、没写代码、Plan 分 3 段：交出 P1", status(r.root, "3").segmentsTotal === 3 && /交出 P1/.test(next(r)) && format(status(r.root, "3")).includes("plan：已定稿"));
check("编号写成 03：和 3 报的一样", status(r.root, "03").next === next(r) && status(r.root, "03").plan === "final");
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
const segs = (text) => {
  const x = repo([{ n: "3" }]);
  step3(x, [], 0);
  x.write("docs/planning/STEPS/03-export.md", text);
  x.commit("Step 3 Plan: 导出");
  x.commit("Step 3 Execute: 一（P1）");
  return status(x.root, "3");
};
st = segs("# Step 3\n\n## Plan\n\n### 执行分段\n**P1：后端**，退出验收：\n```bash\n# 跑后端测试\nnpm test\n```\n**P2：前端**\n- **P3：e2e**\n\n### 文档影响\n无\n");
check("「执行分段」里有带 # 注释的代码块：不被当成下一节，三段都数到，接着交出 P2", st.segmentsTotal === 3 && /交出 P2/.test(st.next));
check("「执行分段」的标题是别的级别或带序号：照样认", segs("## Plan\n\n#### 执行分段\n**P1：a**\n**P2：b**\n").segmentsTotal === 2 && segs("## 执行分段\n**P1：a**\n**P2：b**\n## 文档影响\n").segmentsTotal === 2 && segs("### 7. 执行分段\n**P1：a**\n**P2：b**\n").segmentsTotal === 2);
check("没有「执行分段」一节、别处却出现了 **P{k}：：不猜成 1 段", segs("## Plan\n\n### 分段\n**P1：a**\n**P2：b**\n").segmentsTotal === null);
check("正文里顺带提到的 **P3： 不算一段（不在行首）", segs("### 执行分段\n**P1：a**\n**P2：b**\n前置同 **P3：** 那种写法\n").segmentsTotal === 2);
check("「执行分段」里有更深一级的小标题：这一节不到此为止，后面的段照数", segs("### 执行分段\n**P1：a**\n#### 补充说明\n**P2：b**\n### 文档影响\n**P9：不在这一节里**\n").segmentsTotal === 2);
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部", "Step 3 Execute: Review fixes（范围与测试）"], 0);
st = status(r.root, "3");
check("审查之前出现的、既不是段也不是 review fixes 的 Execute 标题：列进认不出的，不当成验收时的修改", st.unknown.length === 2 && st.acceptanceEdits === 0 && format(st).includes("认不出的 commit 标题") && format(st).includes("Step 3 Execute: 全部"));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 0);
check("Plan 没有「执行分段」：只有 P1", status(r.root, "3").segmentsTotal === 1 && /交出 P1（Plan 分 1 段/.test(next(r)));
r.commit("Step 3 Execute: 全部（P1）");
check("不分段的 P1 提交了：交出审查", /交出审查/.test(next(r)));

// ---- 验收 ----
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 一（P1）", "Step 3 Execute: 二（P2）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）", "Step 3 Execute: CI fixes", "Step 3 Execute: 按钮改到右边"]);
st = status(r.root, "3");
check("审查之后的修改：验收时的修改 1 个，还没再审", st.acceptanceEdits === 1 && !st.acceptanceReviewed && st.afterReview.length === 2 && st.unknown.length === 0 && format(st).includes("审查之后的修改：1 个验收时的修改，最后一个之后还没再审一轮"));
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
check("分支上有 Close commit、列了要压缩的文件：第 5 条交出压缩", st.closeOnBranch && !st.merged && !st.compressed && st.next === "execute 第六步第 5 条：交出压缩文档");
check("还没合并、还没压缩时的输出：要压缩与压缩各占一行", format(st).includes("\n要压缩：.claude/rules/backend.md src/export/CLAUDE.md\n压缩：还没做完\n"));
r.write(".claude/workflow-phase", "compress");
check("Close commit 之后有 compress 标记（压缩的子会话在做或停着）：先指到「已经交出过的不重新交出」，然后是第 5 条", /^先处理：工作树有阶段标记 compress/.test(next(r)) && /然后：execute 第六步第 5 条/.test(next(r)));
fs.rmSync(path.join(r.root, ".claude/workflow-phase"));
r.write("docs/planning/ARCHITECTURE.md", "压到一半\n");
r.git("stash", "push", "-q", "-u", "-m", "step-03 压缩没做完");
check("放弃压缩时收起的修改不算大偏离时暂存的代码", status(r.root, "3").stashes.length === 0 && !/^先处理/.test(next(r)));
r.git("stash", "drop", "-q");
r.git("update-ref", "refs/remotes/origin/main", r.git("rev-parse", "main").trim());
check("有 origin 时第 5 条提醒先看 PR：开着的不用再压", /第六步第 5 条：交出压缩文档（PR 已经开着的不用再压/.test(next(r)) && status(r.root, "3").base === "origin/main");
r.git("update-ref", "-d", "refs/remotes/origin/main");
r.commit("Workflow: 压缩文档（别的文件）");
check("分支上的压缩 commit 没动要压缩的那几份：不算做完", !status(r.root, "3").compressed && /第六步第 5 条/.test(next(r)));
r.write(".claude/rules/backend.md", "压过了\n");
r.commit("Workflow: 压缩文档（backend.md）");
st = status(r.root, "3");
check("分支上 Close commit 之后有动了那几份的压缩 commit：压缩已做完，第 6 条合并", st.compressed && /第六步第 6 条：在本地把分支合进 main/.test(st.next) && format(st).includes("\n压缩：已做完\n"));
r.git("update-ref", "refs/remotes/origin/main", r.git("rev-parse", "main").trim());
check("有 origin 时第 6 条是 push、CI、PR", /第六步第 6 条：push、确认 CI、建 PR/.test(next(r)));
r.git("update-ref", "-d", "refs/remotes/origin/main");
r.git("checkout", "-q", "main");
r.git("merge", "-q", "--no-ff", "-m", "Merge pull request #1", "feat/step-03-export");
st = status(r.root, "3");
check("base 上有 Close commit：已合并，从第 7 条接着做；压过了的不提压缩", st.merged && /第六步第 7 条/.test(st.next) && !/压缩没留下/.test(st.next));
check("合并前在分支上压过的：合并之后照样读得出要压缩的文件、报压缩已做完", st.toCompress.join() === ".claude/rules/backend.md,src/export/CLAUDE.md" && st.compressed && /已合并：是/.test(format(st)) && /\n压缩：已做完\n/.test(format(st)));
// 合并前没压成（放弃了）：合并之后报「还没做完」，之后在 base 上补压
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部（P1）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）", "Step 3 Execute: 验收通过"], 0);
r.commit("Step 3 Close: 导出", "- 要压缩：.claude/rules/backend.md。");
r.git("checkout", "-q", "main");
r.write(".claude/rules/backend.md", "这个 step 分出去之后、合并之前，main 上别的 step 的一次压缩\n");
r.commit("Workflow: 压缩文档（backend.md）");
r.git("checkout", "-q", "feat/step-03-export");
r.git("merge", "-q", "--no-ff", "-m", "Step 3 Execute: 合入 main", "main");
st = status(r.root, "3");
check("合入 main 带进来的压缩 commit（不是 Close commit 的后代）不算：仍是第 5 条", !st.compressed && /第六步第 5 条/.test(st.next));
r.git("checkout", "-q", "main");
r.git("merge", "-q", "--no-ff", "-m", "Merge", "feat/step-03-export");
st = status(r.root, "3");
check("base 上早于这次合并的压缩 commit（不是 Close commit 的后代）不算；「要压缩」一行前面带列表符号、末尾带句号也读得出", st.toCompress.join() === ".claude/rules/backend.md" && !st.compressed);
check("已合并、压缩没做成时的输出：要压缩与压缩各占一行", format(st).includes("\n要压缩：.claude/rules/backend.md\n压缩：还没做完\n"));
check("已合并、压缩没留下 commit：「接着做」提醒汇报前认是不是没压成", /第六步第 7 条/.test(st.next) && /压缩没留下 commit/.test(st.next));
r.write(".claude/workflow-phase", "plan");
check("已合并之后工作树上的阶段标记是别的会话的：不再指到「已经交出过的」", status(r.root, "3").tree.marker === "plan" && !/^先处理/.test(next(r)));
fs.rmSync(path.join(r.root, ".claude/workflow-phase"));
r.commit("Workflow: 压缩文档（别的文件）");
check("合并之后的压缩 commit 没动要压缩的那几份：不算做完", !status(r.root, "3").compressed);
r.write(".claude/rules/backend.md", "这次的压缩\n");
r.commit("Workflow: 压缩文档（backend.md）");
check("合并之后补压的那一次才算", status(r.root, "3").compressed);
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部（P1）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）", "Step 3 Execute: 验收通过"], 0);
r.commit("Step 3 Close: 导出", "遗留：无");
st = status(r.root, "3");
check("Close commit 正文没有「要压缩」一行、还没合并：不用压缩，直接第 6 条", st.toCompress.length === 0 && /第六步第 6 条/.test(st.next) && format(st).includes("\n要压缩：无\n") && !/\n压缩：/.test(format(st)));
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
r.git("checkout", "-q", "-b", "feat/step-10a-insert", "main");
r.commit("Step 10a Plan: 插进来的");
r.git("checkout", "-q", "-b", "feat/step-01-first", "main");
r.commit("Step 10 Plan: 标题写错了 step 的");
r.git("checkout", "-q", "main");
check("有了 10a 的分支：10 只认自己的分支，10a 认它自己的", status(r.root, "10").branches.join() === "feat/step-10-list" && status(r.root, "10a").branch === "feat/step-10a-insert" && status(r.root, "10a").plan === "final");
check("Step 1 的分支上有一条 Step 10 的 commit：不算到 Step 1 头上", status(r.root, "1").branch === "feat/step-01-first" && status(r.root, "1").plan === "none");
r.git("branch", "-D", "-q", "feat/step-10a-insert", "feat/step-01-first");
r.git("branch", "feat/step-10-list-2", "feat/step-10-list");
st = status(r.root, "10");
check("有多个匹配的分支：都报出来，不挑", st.branch === null && st.branches.length === 2 && /多个匹配的分支/.test(st.next));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Discuss: 旧版留下的"]);
st = status(r.root, "3");
check("认不出的标题列出来，不算进状态", st.unknown.length === 1 && format(st).includes("Step 3 Discuss: 旧版留下的"));
check("在 step 分支上：不用切", st.switch.ok && st.switch.already && format(st).includes("切到 step 分支：已在该分支") && format(st).includes("（检出在当前工作树）"));
r.git("checkout", "-q", "main");
check("在 main 上、工作树干净：可以切过去", status(r.root, "3").switch.ok && !status(r.root, "3").switch.already && format(status(r.root, "3")).includes("切到 step 分支：可以切过去"));
r.write("x.txt", "x");
check("工作树有没提交的修改：不能切", !status(r.root, "3").switch.ok);
fs.rmSync(path.join(r.root, "x.txt"));
const wt = path.join(os.tmpdir(), `step-status-wt-${process.pid}`);
r.git("worktree", "add", "-q", wt, "feat/step-03-export");
dirs.push(wt);
st = status(r.root, "3");
check("分支检出在别的工作树里：不能切，报出在哪", !st.switch.ok && /别的工作树/.test(st.switch.why) && format(st).includes("（检出在别的工作树："));
r.git("worktree", "remove", "--force", wt);
r.write(".claude/workflow-phase", "execute");
check("阶段标记照实报；不在这个 step 的分支上时不影响「接着做」", status(r.root, "3").tree.marker === "execute" && !/^先处理/.test(next(r)));
check("别的会话留着阶段标记：不能切到 step 分支", !status(r.root, "3").switch.ok && /阶段标记 execute/.test(status(r.root, "3").switch.why));
r.git("checkout", "-q", "feat/step-03-export");
check("在 step 分支上有阶段标记：先指到「已经交出过的不重新交出」", /^先处理：工作树有阶段标记 execute/.test(next(r)) && /然后：/.test(next(r)));
fs.rmSync(path.join(r.root, ".claude/workflow-phase"));
r.write("src/a.ts", "x");
r.git("stash", "push", "-q", "-u", "-m", "step-03 大偏离：存法换了");
check("有大偏离时暂存的代码：先指到讲暂存的那一条", /^先处理：有大偏离时暂存的代码/.test(next(r)) && status(r.root, "3").stashes.length === 1 && format(status(r.root, "3")).includes("大偏离时暂存的代码：stash@{0}"));
check("别的 step 大偏离时暂存的代码不算到这个 step 头上", status(r.root, "4").stashes.length === 0);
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
r = repo([{ n: "3" }, { n: "4" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部（P1）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）"], 0);
r.git("checkout", "-q", "-b", "feat/step-04-share");
r.commit("Step 4 Plan: 分享（待定稿）");
r.git("checkout", "-q", "main");
check("提前 plan 的分支、上一个 step 还在：照常等它合并", /等它合并/.test(next(r, "4")) && status(r.root, "4").staleFrom === null);
r.git("branch", "-m", "feat/step-03-export", "attempt/step-03-export");
st = status(r.root, "4");
check("上一个 step 回滚了（分支改名留底）：照它的代码开的这份 plan 作废，不报「交出定稿」", st.staleFrom === "3" && /这份 plan 作废/.test(st.next) && !/交出 plan 的定稿/.test(st.next));
r.git("checkout", "-q", "-b", "feat/step-03-export", "main");
r.write("docs/planning/STEPS/03-export.md", stepFile(0));
r.commit("Step 3 Plan: 导出（重新 plan）");
r.git("checkout", "-q", "main");
check("上一个 step 重新 plan 了（它的分支名又有了）：那份旧 plan 仍然作废", status(r.root, "4").staleFrom === "3" && /这份 plan 作废/.test(next(r, "4")));
r.git("checkout", "-q", "feat/step-03-export");
for (const c of ["Step 3 Execute: 重做（P1）", "Step 3 Execute: review fixes（范围与测试）", "Step 3 Execute: review fixes（代码审查）", "Step 3 Execute: 验收通过"]) r.commit(c);
r.write("docs/planning/OVERVIEW.md", overview([{ n: "4" }]));
r.commit("Step 3 Close: 导出");
r.git("checkout", "-q", "main");
r.git("merge", "-q", "--no-ff", "-m", "Merge", "feat/step-03-export");
st = status(r.root, "4");
check("上一个 step 重做并合并之后：旧 plan 还是作废，不因为前面没有 step 了就报「交出定稿」", st.before.length === 0 && st.staleFrom === "3" && !/交出 plan 的定稿/.test(st.next));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 0);
r.git("checkout", "-q", "main");
r.write("docs/planning/OVERVIEW.md", overview([{ n: "3", status: "需重跑 plan" }]));
r.commit("Roadmap: 改了 Step 3 的范围");
r.git("checkout", "-q", "feat/step-03-export");
check("路线图标了「需重跑 plan」、之后没重做过：先问用户，不直接交出 P1", /^先处理：路线图把这个 step 标了「需重跑 plan」/.test(next(r)) && status(r.root, "3").replan);
r.git("merge", "-q", "-m", "合入 main", "main");
check("只是合入了 main、没重做 plan：仍然要问", status(r.root, "3").replan);
r.commit("Step 3 Plan: 导出（范围改过之后重做）");
check("标了之后重做过 plan（新的 Plan commit 在那次改动之后）：不再拦", !status(r.root, "3").replan && /^execute 第一步：交出 P1/.test(next(r)));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出", "Step 3 Execute: 全部（P1）"], 0);
r.git("checkout", "-q", "main");
r.write("docs/planning/OVERVIEW.md", overview([{ n: "3", status: "需重跑 plan" }]));
r.commit("Roadmap: 改了 Step 3 的范围");
r.git("checkout", "-q", "feat/step-03-export");
check("已经在写代码的 step 被标了「需重跑 plan」：不拦它接着做", !status(r.root, "3").replan && /交出审查/.test(next(r)));
r = repo([{ n: "3" }]);
step3(r, ["Step 3 Plan: 导出"], 0);
r.git("checkout", "-q", "main");
r.git("update-ref", "refs/remotes/origin/main", r.git("rev-parse", "main").trim());
r.git("update-ref", "refs/remotes/origin/feat/step-03-export", r.git("rev-parse", "feat/step-03-export").trim());
r.git("branch", "-D", "-q", "feat/step-03-export");
st = status(r.root, "3");
check("分支只在 origin 上：不说 plan 没开始，让先切到它", st.remoteOnly.join() === "origin/feat/step-03-export" && /origin 上有 origin\/feat\/step-03-export/.test(st.next) && st.planStart === null);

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
