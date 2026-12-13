#!/usr/bin/env node
/**
 * step-status.cjs — 按 git 记录报「一个 step 做到哪了、该从哪一步接着做」。只读：不 fetch、不调 gh、不改任何东西。
 * 用法：node scripts/step-status.cjs <N>         一个 step（N 如 3、10a）
 *       node scripts/step-status.cjs --roadmap   路线图里还没做完的 step，按顺序
 * 用它的：execute-step 主会话第零步与第六步的续接、plan-step 第零步、advance 第一步。调用方先 `git fetch origin`。
 * 自测：node scripts/step-status.test.cjs
 *
 * 判断只看三样：base（有 origin/main 用它，否则本地 main）上的记录与路线图、step 分支（feat/step-NN-*）这个 ref 上的
 * commit 标题、step 分支上的 step 文件。不看 HEAD：总会话问的 step 不一定检出着。工作树的情况（当前分支、有没有没提交的
 * 修改、阶段标记、暂存）另列，只在它正好是这个 step 的工作树时才参与「接着做」。
 * 判断不了、留给 skill 的：PR 开没开（`gh pr view <分支> --json url,state`）、交出去的子会话还在不在跑、对话摘要里的事。
 * commit 标题的约定见根 CLAUDE.md「Git 约定」；括号全角半角都认。认不出的 `Step N …` 标题原样列出，不猜。
 * 扩展名用 .cjs：项目根 package.json 设了 "type": "module" 时照常按 CommonJS 加载。
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

function gitIn(root) {
  return (...args) => {
    try {
      return execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return null;
    }
  };
}
const linesOf = (s) => (s ? s.split("\n").filter(Boolean) : []);

/** N → 分支名里的编号：数字补零到两位，字母后缀照留。认不出返回 null。 */
function padStep(n) {
  const m = /^(\d+)([a-z]?)$/.exec(String(n).trim());
  return m ? m[1].padStart(2, "0") + m[2] : null;
}

const L = "[（(]";
const R = "[）)]";

/** 一条 commit 标题属于 Step n 的哪一类。不是这个 step 的返回 null。 */
function classify(subject, n) {
  const m = new RegExp(`^Step ${n} (\\S+?)[:：]\\s*(.*)$`).exec(subject);
  if (!m) return new RegExp(`^Step ${n}\\b`).test(subject) ? { kind: "unknown" } : null;
  const [, phase, rest] = m;
  if (phase === "Plan") {
    if (new RegExp(`${L}决议${R}$`).test(rest)) return { kind: "plan", state: "draft" };
    if (new RegExp(`${L}待定稿${R}$`).test(rest)) return { kind: "plan", state: "pending" };
    if (/^修订/.test(rest)) return { kind: "plan", state: "final", revision: true };
    return { kind: "plan", state: "final" };
  }
  if (phase === "Close") return { kind: "close" };
  if (phase !== "Execute") return { kind: "unknown" };
  const seg = new RegExp(`${L}P(\\d+)${R}$`).exec(rest);
  if (seg) return { kind: "segment", k: Number(seg[1]) };
  const review = new RegExp(`^review fixes\\s*${L}(范围与测试|代码审查|验收修改)${R}$`).exec(rest);
  if (review) return { kind: { 范围与测试: "reviewScope", 代码审查: "reviewCode", 验收修改: "reviewAcceptance" }[review[1]] };
  if (/^验收通过$/.test(rest)) return { kind: "accepted" };
  if (/^合入 main$/.test(rest)) return { kind: "mergeMain" };
  if (/^CI fixes$/.test(rest)) return { kind: "ciFix" };
  if (/^回滚前未提交的修改$/.test(rest)) return { kind: "preRollback" };
  return { kind: "acceptanceEdit" }; // 验收时的修改：标题是自由写的子标题，只能排除法认
}

/** OVERVIEW 的「路线图」一节里还没做完的 step 与 milestone，按出现的顺序。HTML 注释里的格式示例不算。 */
function parseRoadmap(text) {
  const out = { steps: [], milestones: [] };
  if (!text) return out;
  const lines = text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  const start = lines.findIndex((l) => /^## 路线图/.test(l));
  if (start === -1) return out;
  let cur = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^## /.test(line)) break;
    const step = /^#{3,4}\s+Step\s+(\w+)\s*[：:]\s*(.*)$/.exec(line);
    const ms = /^#{3}\s+Milestone\s+(\S+?)\s*[：:]\s*(.*)$/.exec(line);
    if (step) {
      cur = { n: step[1], title: step[2].trim() };
      out.steps.push(cur);
    } else if (ms) {
      cur = { id: ms[1], title: ms[2].trim() };
      out.milestones.push(cur);
    } else {
      const field = /^- (状态|依赖|先讨论|待拆)[：:]\s*(.*)$/.exec(line);
      if (field && cur) cur[{ 状态: "status", 依赖: "deps", 先讨论: "discuss", 待拆: "todo" }[field[1]]] = field[2].trim();
    }
  }
  return out;
}

function baseOf(git) {
  if (git("rev-parse", "--verify", "--quiet", "origin/main")) return "origin/main";
  if (git("rev-parse", "--verify", "--quiet", "main")) return "main";
  return null;
}

function roadmapOf(git, base) {
  return parseRoadmap(base ? git("show", `${base}:docs/planning/OVERVIEW.md`) : null);
}

/** refs/heads 下匹配 glob 的分支名。 */
const branchesLike = (git, glob) => linesOf(git("for-each-ref", "--format=%(refname:short)", `refs/heads/${glob}`));

/** 分支 → 检出它的工作树路径。 */
function worktreesOf(git) {
  const map = new Map();
  let dir = null;
  for (const line of linesOf(git("worktree", "list", "--porcelain"))) {
    if (line.startsWith("worktree ")) dir = line.slice(9);
    else if (line.startsWith("branch refs/heads/")) map.set(line.slice(18), dir);
  }
  return map;
}

/** step 文件「执行分段」一节里分了几段；没有这一节是 1。读不到 step 文件、或有这一节却数不出 `**P{k}：` 的返回 null：不猜。 */
function segmentCount(git, ref, nn) {
  const file = linesOf(git("ls-tree", "--name-only", ref, "docs/planning/STEPS/")).find((f) => path.posix.basename(f).startsWith(`${nn}-`));
  if (!file) return null;
  const text = git("show", `${ref}:${file}`);
  if (text === null) return null;
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => /^### 执行分段/.test(l));
  if (i === -1) return 1;
  let max = 0;
  for (let j = i + 1; j < lines.length && !/^#{1,3} /.test(lines[j]); j++) {
    for (const m of lines[j].matchAll(/\*\*P(\d+)\s*[：:]/g)) max = Math.max(max, Number(m[1]));
  }
  return max || null;
}

/** plan 该从哪开分支（plan-step 第零步第 2 条）。 */
function planStart(git, base, roadmap, n) {
  const i = roadmap.steps.findIndex((s) => s.n === String(n));
  if (i === -1) return { ok: false, why: `路线图里没有 Step ${n} 的条目，先用 /roadmap 拆出` };
  const before = roadmap.steps.slice(0, i);
  if (!before.length) return { ok: true, from: base, early: false };
  if (before.length > 1) return { ok: false, why: `路线图里 Step ${n} 前面还有 ${before.length} 个 step（${before.map((s) => `Step ${s.n}`).join("、")}）：上一个还没合并，或顺序变了` };
  const prev = before[0].n;
  const branches = branchesLike(git, `feat/step-${padStep(prev)}-*`);
  if (!branches.length) return { ok: false, why: `Step ${prev} 还没有本地分支，要等它的代码写完并审查过` };
  const wt = worktreesOf(git);
  const pick = branches.length === 1 ? branches[0] : branches.find((b) => wt.has(b));
  if (!pick) return { ok: false, why: `Step ${prev} 有多个本地分支（${branches.join("、")}），定不了是哪个` };
  const subjects = linesOf(git("log", "--no-merges", "--format=%s", `${base}..${pick}`));
  if (subjects.some((s) => (classify(s, prev) || {}).kind === "reviewCode")) return { ok: true, from: pick, early: true, prev };
  return { ok: false, why: `Step ${prev} 的代码还没写完并审查过，停在：${subjects[0] || "还没有 commit"}` };
}

function status(root, n) {
  const git = gitIn(root);
  const nn = padStep(n);
  if (!nn) return { error: `认不出 step 编号：${n}` };
  n = String(n).trim();
  const base = baseOf(git);
  if (!base) return { error: "找不到 origin/main，也没有本地 main" };
  const roadmap = roadmapOf(git, base);
  const st = { n, nn, base, noOrigin: base === "main" };

  const idx = roadmap.steps.findIndex((s) => s.n === n);
  st.inRoadmap = idx !== -1;
  st.roadmapStatus = idx === -1 ? null : roadmap.steps[idx].status || null;
  st.before = idx === -1 ? [] : roadmap.steps.slice(0, idx).map((s) => s.n);

  // 已合并：base 上有它的 Close commit
  // --grep 按整条 commit 说明的每一行找，正文里引到这句话的也会命中：再按标题认一遍
  const closeOnBase =
    linesOf(git("log", "-20", "--format=%H%x09%s", `--grep=^Step ${n} Close[:：]`, base))
      .map((l) => l.split("\t"))
      .filter(([, subject]) => (classify(subject || "", n) || {}).kind === "close")
      .map(([hash]) => hash)[0] || null;
  st.merged = Boolean(closeOnBase);
  if (st.merged) {
    const body = git("log", "-1", "--format=%b", closeOnBase) || "";
    const m = /^要压缩[：:]\s*(.+)$/m.exec(body);
    st.toCompress = m && m[1].trim() !== "无" ? m[1].trim().split(/\s+/) : [];
    st.compressed = linesOf(git("log", "--format=%s", "--grep=^Workflow: 压缩文档", `${closeOnBase}..${base}`)).some((s) => s.startsWith("Workflow: 压缩文档"));
  }

  // step 分支：只报，不挑
  const wt = worktreesOf(git);
  st.branches = branchesLike(git, `feat/step-${nn}-*`);
  st.attempts = branchesLike(git, `attempt/step-${nn}-*`);
  st.branch = st.branches.length === 1 ? st.branches[0] : null;
  st.branchWorktree = st.branch ? wt.get(st.branch) || null : null;

  // 分支上这个 step 的 commit（不含 merge commit：合入 main 带进来的是别的 step 的）
  st.subjects = st.branch ? linesOf(git("log", "--no-merges", "--reverse", "--format=%s", `${base}..${st.branch}`)) : [];
  const kinds = st.subjects.map((s) => ({ subject: s, c: classify(s, n) })).filter((x) => x.c);
  st.unknown = kinds.filter((x) => x.c.kind === "unknown").map((x) => x.subject);
  const has = (k) => kinds.some((x) => x.c.kind === k);
  const plans = kinds.filter((x) => x.c.kind === "plan");
  st.plan = plans.length ? plans[plans.length - 1].c.state : "none";
  st.planTitle = plans.length ? plans[plans.length - 1].subject : null;
  // Step 0 的 plan 是 bootstrap 写的，没有 Plan commit：以路线图标的状态为准
  if (st.plan === "none" && st.roadmapStatus && /^plan 已定稿/.test(st.roadmapStatus)) {
    st.plan = "final";
    st.planTitle = "（没有 Plan commit，路线图标的是「plan 已定稿」）";
  }
  st.segmentsDone = [...new Set(kinds.filter((x) => x.c.kind === "segment").map((x) => x.c.k))].sort((a, b) => a - b);
  st.segmentsTotal = st.branch ? segmentCount(git, st.branch, nn) : null;
  // 提交过的段比数出来的还多：step 文件的写法没认全，按数不出算
  if (st.segmentsTotal !== null && st.segmentsDone.some((k) => k > st.segmentsTotal)) st.segmentsTotal = null;
  st.executeStarted = kinds.some((x) => !["plan", "close", "unknown"].includes(x.c.kind));
  st.reviewScope = has("reviewScope");
  st.reviewCode = has("reviewCode");
  st.accepted = has("accepted");
  st.closeOnBranch = has("close");
  // 审查之后、验收通过之前的修改：验收时改的、CI 修的，以及对它们再审一轮的
  const iReview = kinds.findIndex((x) => x.c.kind === "reviewCode");
  const after = iReview === -1 ? [] : kinds.slice(iReview + 1).filter((x) => ["acceptanceEdit", "ciFix", "reviewAcceptance"].includes(x.c.kind));
  st.afterReview = after.map((x) => x.subject);
  const lastEdit = after.map((x) => x.c.kind).lastIndexOf("acceptanceEdit");
  st.acceptanceEdits = after.filter((x) => x.c.kind === "acceptanceEdit").length;
  st.acceptanceReviewed = lastEdit !== -1 && after.slice(lastEdit + 1).some((x) => x.c.kind === "reviewAcceptance");

  // 工作树
  const cur = (git("branch", "--show-current") || "").trim();
  const dirty = linesOf(git("status", "--porcelain", "-uall")).map((l) => l.slice(3).replace(/^"|"$/g, ""));
  let marker = "";
  try {
    marker = fs.readFileSync(path.join(root, ".claude", "workflow-phase"), "utf8").toLowerCase().replace(/[^a-z]/g, "");
  } catch {}
  st.tree = {
    branch: cur || null,
    onStepBranch: Boolean(st.branch && cur === st.branch),
    dirty: dirty.length,
    planningDirty: dirty.filter((f) => f === "docs/planning/OVERVIEW.md" || f.startsWith("docs/planning/MILESTONES/")).length,
    marker: marker || null,
    merging: Boolean(git("rev-parse", "-q", "--verify", "MERGE_HEAD")),
    mergedIntoBase: git("merge-base", "--is-ancestor", "HEAD", base) !== null,
  };
  st.stashes = linesOf(git("stash", "list")).filter((l) => l.includes(`step-${nn} 大偏离`));
  st.revised = plans.some((x) => x.c.revision);

  // 能不能切到 step 分支（execute 主会话第零步第 1 条）
  if (!st.branch) st.switch = { ok: false, why: st.branches.length ? `有多个匹配的分支：${st.branches.join("、")}` : "本地没有这个 step 的分支" };
  else if (st.tree.onStepBranch) st.switch = { ok: true, already: true };
  else if (st.branchWorktree) st.switch = { ok: false, why: `分支检出在别的工作树里：${st.branchWorktree}` };
  else if (st.tree.dirty) st.switch = { ok: false, why: "工作树有没提交的修改" };
  else if (cur && cur !== "main" && !st.tree.mergedIntoBase) st.switch = { ok: false, why: `当前分支 ${cur} 还没合入 ${base}` };
  else st.switch = { ok: true, already: false };

  st.planStart = st.merged || st.branches.length ? null : planStart(git, base, roadmap, n);
  st.next = caveats(st) + nextAction(st);
  return st;
}

/**
 * 工作树上有三种情况时，下面按 commit 推出来的「接着做」不能直接照做，先指给 skill 里管它的那一条。
 * 只在这个工作树正是这个 step 的（检出着它的分支，或它已合并）时才算：总会话问的 step 不一定检出着。
 */
function caveats(st) {
  if (!st.tree.onStepBranch && !st.merged) return "";
  const out = [];
  if (st.tree.merging) out.push("合并停在半路：先把合入 main 的冲突合完、提交（main.md 第三步第 1 条）");
  if (st.tree.marker) out.push(`工作树有阶段标记 ${st.tree.marker}：多半有子会话在做或停着，先照 main.md 第零步「已经交出过的，不重新交出」一条确认`);
  if (st.stashes.length && !st.merged) out.push("有大偏离时暂存的代码：先照 main.md 第零步讲暂存的那一条，Plan 修订之前不重新交出这一段");
  return out.length ? `先处理：${out.join("；")}。然后：` : "";
}

/** 从第一件没做完的事接着做：哪个 skill 的哪一步。 */
function nextAction(st) {
  const n = st.n;
  if (st.merged) return "execute 第六步第 6 条：清空截图目录，之后看要不要压缩、汇报";
  if (st.branches.length > 1) return `有多个匹配的分支（${st.branches.join("、")}），先问用户是哪一个`;
  if (!st.branch) {
    if (st.attempts.length) return `这个 step 回滚过（留底在 ${st.attempts.join("、")}），重新跑 /plan-step ${n}`;
    if (st.plan === "final") return `plan 已定稿而本地没有它的分支：先建 feat/step-${st.nn}-<slug> 再跑 /execute-step ${n}`;
    return st.planStart && st.planStart.ok ? `plan 还没开始：跑 /plan-step ${n}` : `plan 还不能开始：${st.planStart ? st.planStart.why : "见上"}`;
  }
  if (st.plan === "none") return `plan 还没开始：跑 /plan-step ${n}`;
  if (st.plan === "draft") return `plan 写到一半（决议已存）：跑 /plan-step ${n} 接着问`;
  if (st.plan === "pending") {
    return st.before.length
      ? `plan 待定稿，路线图里前面还有 Step ${st.before.join("、")}：等它合并后再跑 /execute-step ${n}`
      : "execute 第零步：交出 plan 的定稿";
  }
  if (!st.reviewCode) {
    const done = st.segmentsDone.map((k) => `P${k}`).join("、") || "0 段";
    if (st.segmentsTotal === null) return `数不出 Plan 分几段（已提交 ${done}）：读 step 文件的「执行分段」定下一段是哪个，都提交了就交出审查`;
    const total = st.segmentsTotal;
    const todo = [];
    for (let k = 1; k <= total; k++) if (!st.segmentsDone.includes(k)) todo.push(k);
    if (todo.length) return `execute 第一步：交出 P${todo[0]}（Plan 分 ${total} 段，已提交 ${done}）`;
    if (st.reviewScope) return "审查做到一半（已有「范围与测试」的修改）：审查的会话从 review.md 第三步接着做";
    return "execute 第二步：交出审查";
  }
  if (!st.accepted) return "execute 第三步起：合入 main、等 CI、汇报并等用户验收（怎么接见 main.md 第零步「审查做完而还没有验收通过的」）";
  if (!st.closeOnBranch) {
    return st.tree.onStepBranch && st.tree.planningDirty
      ? "execute 第六步第 3 条做到一半：先读 git diff 看已经记了哪些，接着记剩下的"
      : "execute 第六步第 1 条：再合一次 main，然后收集、记账";
  }
  return st.noOrigin ? "execute 第六步第 5 条：在本地把分支合进 main" : "execute 第六步第 5 条：push、确认 CI、建 PR 并合并（PR 开没开用 gh pr view <分支> 看）";
}

function format(st) {
  if (st.error) return st.error;
  const yes = (b) => (b ? "是" : "否");
  const planName = { none: "没开始", draft: "写到一半（决议已存）", pending: "待定稿", final: "已定稿" }[st.plan];
  const out = [`Step ${st.n}（对照 ${st.base}${st.noOrigin ? "，没有 origin" : ""}）`];
  out.push(`已合并：${yes(st.merged)}`);
  if (st.merged) {
    out.push(`要压缩：${st.toCompress.length ? st.toCompress.join(" ") : "无"}${st.toCompress.length ? `；压缩：${st.compressed ? "已做完" : "还没做完"}` : ""}`);
  } else {
    out.push(`路线图：${st.inRoadmap ? `在${st.roadmapStatus ? `，状态「${st.roadmapStatus}」` : ""}，前面还有 ${st.before.length} 个 step${st.before.length ? `（Step ${st.before.join("、")}）` : ""}` : "没有它的条目"}`);
    out.push(`分支：${st.branches.length === 1 ? st.branch + (st.branchWorktree ? `（检出在 ${st.branchWorktree}）` : "（没有检出）") : st.branches.length ? `多个：${st.branches.join("、")}` : "没有"}${st.attempts.length ? `；留底分支：${st.attempts.join("、")}` : ""}`);
    out.push(`plan：${planName}${st.planTitle ? `｜${st.planTitle}` : ""}${st.revised ? "｜修订过" : ""}`);
    if (st.planStart) out.push(`plan 从哪开分支：${st.planStart.ok ? (st.planStart.early ? `提前 plan，从 ${st.planStart.from} 开（Step ${st.planStart.prev} 已审查、还没合并），再合入 ${st.base}` : `从 ${st.planStart.from} 开`) : `不能开始：${st.planStart.why}`}`);
    if (st.branch) {
      out.push(`写代码：${st.executeStarted ? `开始了，Plan 分 ${st.segmentsTotal || "?"} 段，已提交 ${st.segmentsDone.map((k) => `P${k}`).join("、") || "0 段"}` : "还没开始"}`);
      out.push(`审查：${st.reviewCode ? "做完" : st.reviewScope ? "做到一半（已有「范围与测试」）" : "没做"}`);
      if (st.afterReview.length) out.push(`审查之后的修改：${st.acceptanceEdits} 个验收时的修改${st.acceptanceEdits ? `，最后一个之后${st.acceptanceReviewed ? "已" : "还没"}再审一轮` : ""}\n${st.afterReview.map((s) => `  ${s}`).join("\n")}`);
      out.push(`验收通过：${yes(st.accepted)}`);
      out.push(`Close commit：${st.closeOnBranch ? "分支上有，还没合进 " + st.base : "没有"}`);
      out.push(`切到 step 分支：${st.switch.ok ? (st.switch.already ? "已在该分支" : "可以切过去") : `不能切：${st.switch.why}`}`);
    }
    if (st.stashes.length) out.push(`大偏离时暂存的代码：${st.stashes.join("；")}`);
    if (st.unknown.length) out.push(`认不出的 commit 标题（没算进上面）：\n${st.unknown.map((s) => `  ${s}`).join("\n")}`);
  }
  const t = st.tree;
  out.push(`工作树：当前分支 ${t.branch || "（游离）"}；${t.dirty ? `有 ${t.dirty} 个没提交的文件${t.planningDirty ? `（其中 OVERVIEW 或前置提示文件 ${t.planningDirty} 个）` : ""}` : "干净"}；阶段标记 ${t.marker || "无"}${t.merging ? "；合并停在半路" : ""}`);
  out.push(`接着做：${st.next}`);
  return out.join("\n");
}

function formatRoadmap(base, roadmap, hasOverview) {
  if (!hasOverview) return `${base} 上没有 docs/planning/OVERVIEW.md（还没跑过 bootstrap）\n还是骨架：是`;
  // 骨架：bootstrap 还没填过，路线图里一行「状态」都没有。路线图走完时条目都删了，但 milestone 还带着状态
  const skeleton = ![...roadmap.steps, ...roadmap.milestones].some((x) => x.status);
  const out = [`还是骨架：${skeleton ? "是（路线图里没有一行「状态」，没跑过 bootstrap）" : "否"}`, `路线图里还没做完的 step（${base}），按顺序：`];
  if (!roadmap.steps.length) out.push("  没有");
  roadmap.steps.forEach((s, i) => {
    out.push(`  ${i + 1}. Step ${s.n}：${s.title}｜状态：${s.status || "没写"}${s.deps ? `｜依赖：${s.deps}` : ""}${s.discuss ? `｜先讨论：${s.discuss}` : ""}`);
  });
  out.push(`当前 step：${roadmap.steps[0] ? roadmap.steps[0].n : "没有"}；下一个 step：${roadmap.steps[1] ? roadmap.steps[1].n : "没有"}`);
  const todo = roadmap.milestones.filter((m) => m.todo);
  if (todo.length) out.push(`还有待拆的 milestone：${todo.map((m) => `Milestone ${m.id}（${m.todo}）`).join("；")}`);
  return out.join("\n");
}

function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error("用法：node scripts/step-status.cjs <N> | --roadmap");
    process.exit(2);
  }
  const root = (gitIn(process.cwd())("rev-parse", "--show-toplevel") || "").trim();
  if (!root) {
    console.error("step-status: 不在 git 仓库里");
    process.exit(2);
  }
  if (arg === "--roadmap") {
    const git = gitIn(root);
    const base = baseOf(git);
    if (!base) {
      console.error("step-status: 找不到 origin/main，也没有本地 main");
      process.exit(2);
    }
    const text = git("show", `${base}:docs/planning/OVERVIEW.md`);
    console.log(formatRoadmap(base, parseRoadmap(text), text !== null));
    return;
  }
  const st = status(root, arg);
  console.log(format(st));
  if (st.error) process.exit(2);
}

if (require.main === module) main();
module.exports = { padStep, classify, parseRoadmap, status, format, formatRoadmap, nextAction };
