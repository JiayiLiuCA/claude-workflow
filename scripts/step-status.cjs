#!/usr/bin/env node
/**
 * step-status.cjs — 按 git 记录报「一个 step 做到哪了、该从哪一步接着做」。只读：不 fetch、不调 gh、不改任何东西。
 * 用法：node scripts/step-status.cjs <N>         一个 step（N 如 3、10a；写成 03 也认）
 *       node scripts/step-status.cjs --roadmap   路线图里还没做完的 step，按顺序
 * 用它的：execute-step 主会话第零步与第六步、plan-step 第零步、roadmap、advance 第一步。调用方先 `git fetch origin`。
 * 自测：node scripts/step-status.test.cjs
 *
 * 判断只看三样：base（有 origin/main 用它，否则本地 main）上的记录与路线图、step 分支（feat/step-NN-*）这个 ref 上的
 * commit 标题、step 分支上的 step 文件。不看 HEAD：总会话问的 step 不一定检出着。工作树的情况（当前分支、有没有没提交的
 * 修改、阶段标记、暂存）另列，只在它正好是这个 step 的工作树时才参与「接着做」。
 * 判断不了、留给 skill 的：PR 开没开（`gh pr view <分支> --json url,state`）、交出去的子会话还在不在跑、对话摘要里的事。
 * commit 标题的写法见 execute-step 的 SKILL.md「commit」与 plan-step；括号、冒号全角半角都认。认不出的 `Step N …` 标题、
 * 审查之前出现的既不是段也不是 review fixes 的 Execute 标题，原样列出，不猜。
 * 扩展名用 .cjs：项目根 package.json 设了 "type": "module" 时照常按 CommonJS 加载。
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// 不受用户 git 配置影响：这几项会改变 --grep 的匹配方式、输出的编码与格式
const GIT_FIXED = ["-c", "core.quotePath=false", "-c", "grep.patternType=basic", "-c", "i18n.logOutputEncoding=UTF-8", "-c", "log.showSignature=false"];

/** git 退出码非零（没有这个 ref、不是祖先）返回 null；起不来、输出撑爆缓冲这类照抛，不当成「没有输出」。 */
function gitIn(root) {
  return (...args) => {
    try {
      return execFileSync("git", [...GIT_FIXED, ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 512 * 1024 * 1024 });
    } catch (e) {
      if (typeof e.status === "number") return null;
      throw e;
    }
  };
}
const linesOf = (s) => (s ? s.split("\n").filter(Boolean) : []);

/** N → 路线图与 commit 标题里的写法：去掉前导零，字母后缀照留。认不出返回 null。 */
function normStep(n) {
  const m = /^0*(\d+)([a-z]?)$/.exec(String(n).trim());
  return m ? m[1] + m[2] : null;
}
/** N → 分支名与 step 文件名里的编号：数字补零到两位，字母后缀照留。 */
function padStep(n) {
  const m = /^(\d+)([a-z]?)$/.exec(normStep(n) || "");
  return m ? m[1].padStart(2, "0") + m[2] : null;
}

const L = "[（(]";
const R = "[）)]";
const TAIL = "(?:\\s|$)"; // 标题与正文之间没空行时 git 把两行并成标题：后缀之后接空白也认

/** 一条 commit 标题属于 Step n 的哪一类。不是这个 step 的返回 null。标题里的编号写成补零的也认。 */
function classify(subject, n) {
  const s = subject.trim();
  const m = new RegExp(`^Step 0*${n} (\\S+?)[:：]\\s*(.*)$`).exec(s);
  if (!m) return new RegExp(`^Step 0*${n}(?![0-9a-z])`).test(s) ? { kind: "unknown" } : null;
  const [, phase, rest] = m;
  if (phase === "Plan") {
    if (new RegExp(`${L}决议${R}${TAIL}`).test(rest)) return { kind: "plan", state: "draft" };
    if (new RegExp(`${L}待定稿${R}${TAIL}`).test(rest)) return { kind: "plan", state: "pending" };
    if (/^修订/.test(rest)) return { kind: "plan", state: "final", revision: true };
    return { kind: "plan", state: "final" };
  }
  if (phase === "Close") return { kind: "close" };
  if (phase !== "Execute") return { kind: "unknown" };
  const review = new RegExp(`^review fixes\\s*${L}(范围与测试|代码审查|验收修改)${R}${TAIL}`).exec(rest);
  if (review) return { kind: { 范围与测试: "reviewScope", 代码审查: "reviewCode", 验收修改: "reviewAcceptance" }[review[1]] };
  const seg = new RegExp(`${L}P(\\d+)${R}${TAIL}`).exec(rest);
  if (seg) return { kind: "segment", k: Number(seg[1]) };
  if (/^验收通过(\s|$)/.test(rest)) return { kind: "accepted" };
  if (/^合入 main(\s|$)/.test(rest)) return { kind: "mergeMain" };
  if (/^CI fixes(\s|$)/.test(rest)) return { kind: "ciFix" };
  if (/^回滚前未提交的修改/.test(rest)) return { kind: "preRollback" };
  return { kind: "other" }; // 自由写的子标题：审查之后的是验收时的修改，审查之前的认不出
}

/** 去掉围栏代码块里的行（里面的 `# 注释` 会被当成标题）。 */
function withoutFences(lines) {
  const out = [];
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (!fence) out.push(line);
  }
  return out;
}

/** OVERVIEW 的「路线图」一节里还没做完的 step 与 milestone，按出现的顺序。HTML 注释与代码块里的格式示例不算。 */
function parseRoadmap(text) {
  const out = { steps: [], milestones: [], unknown: [] };
  if (!text) return out;
  const lines = withoutFences(text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/));
  const start = lines.findIndex((l) => /^## 路线图/.test(l));
  if (start === -1) return out;
  let cur = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^## /.test(line)) break;
    const step = /^#{3,4}\s+Step\s+0*(\d+[a-z]?)\s*[：:]\s*(.*)$/.exec(line);
    const ms = /^#{3}\s+Milestone\s+(\S+?)\s*[：:]\s*(.*)$/.exec(line);
    if (step) {
      cur = { n: step[1], title: step[2].trim() };
      out.steps.push(cur);
    } else if (ms) {
      cur = { id: ms[1], title: ms[2].trim() };
      out.milestones.push(cur);
    } else if (/^#+\s/.test(line) && /step/i.test(line)) {
      out.unknown.push(line.trim()); // 像 step 条目而写法不对：不悄悄跳过
      cur = null;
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

/** refs/heads（或别的前缀）下匹配 glob 的分支名。编号后面必须是 `-`，feat/step-10-* 不会带上 10a 的。 */
const branchesLike = (git, glob, prefix = "refs/heads/") => linesOf(git("for-each-ref", "--format=%(refname:short)", `${prefix}${glob}`));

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

/**
 * step 文件「执行分段」一节里分了几段。没有这一节、文件里也没有 `**P{k}：` 的是 1；
 * 读不到 step 文件、有这一节却数不出、或没有这一节而别处出现了 `**P{k}：` 的返回 null：不猜。
 * 只数行首（可带列表符号）的 `**P{k}：`，正文里顺带提到的不算；代码块里的行不看。
 */
function segmentCount(git, ref, nn) {
  const file = linesOf(git("ls-tree", "--name-only", ref, "docs/planning/STEPS/")).find((f) => path.posix.basename(f).startsWith(`${nn}-`));
  if (!file) return null;
  const text = git("show", `${ref}:${file}`);
  if (text === null) return null;
  const lines = withoutFences(text.split(/\r?\n/));
  const SEG = /^\s*(?:[-*+]\s+|\d+\.\s+)?\*\*P(\d+)\s*[：:]/;
  const i = lines.findIndex((l) => /^#{2,5}\s*(?:\d+[.、]\s*)?执行分段/.test(l));
  if (i === -1) return lines.some((l) => SEG.test(l)) ? null : 1;
  const level = /^#+/.exec(lines[i])[0].length;
  let max = 0;
  for (let j = i + 1; j < lines.length; j++) {
    const h = /^(#+)\s/.exec(lines[j]);
    if (h && h[1].length <= level) break;
    const m = SEG.exec(lines[j]);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max || null;
}

/** plan 该从哪开分支（plan-step 第零步第 2 条）。 */
function planStart(git, base, roadmap, n) {
  const i = roadmap.steps.findIndex((s) => s.n === n);
  if (i === -1) return { ok: false, why: `路线图里没有 Step ${n} 的条目，先用 /roadmap 拆出` };
  const before = roadmap.steps.slice(0, i);
  if (!before.length) return { ok: true, from: base, early: false };
  if (before.length > 1) return { ok: false, why: `路线图里 Step ${n} 前面还有 ${before.length} 个 step（${before.map((s) => `Step ${s.n}`).join("、")}）：上一个还没合并，或顺序变了` };
  const prev = before[0].n;
  const branches = branchesLike(git, `feat/step-${padStep(prev)}-*`);
  if (!branches.length) return { ok: false, why: `Step ${prev} 还没有本地分支，要等它的代码写完并审查过` };
  // 有几个分支时不按检出在哪挑：只认审查做完的；审查做完的不止一个就定不了
  const subjectsOf = (b) => linesOf(git("log", "--no-merges", "--format=%s", `${base}..${b}`));
  const reviewed = branches.filter((b) => subjectsOf(b).some((s) => (classify(s, prev) || {}).kind === "reviewCode"));
  if (reviewed.length === 1) return { ok: true, from: reviewed[0], early: true, prev };
  if (reviewed.length > 1) return { ok: false, why: `Step ${prev} 有多个审查过的本地分支（${reviewed.join("、")}），定不了从哪个开` };
  return { ok: false, why: `Step ${prev} 的代码还没写完并审查过，停在：${subjectsOf(branches[0])[0] || "还没有 commit"}` };
}

/** Close commit 正文里「要压缩：…」一行列的文件（execute 收尾时从 doc-load --over 抄的）。没有这一行或写的是「无」返回空。 */
function toCompressOf(git, close) {
  const m = /^[\s\-*]*要压缩[：:]\s*(.+?)[。.]?\s*$/m.exec(git("log", "-1", "--format=%b", close) || "");
  return m && m[1].trim() !== "无" ? m[1].trim().split(/\s+/) : [];
}

/**
 * Close commit 之后到 tip 为止，有没有动了这几份文件的压缩 commit。压缩在合并之前、在 step 分支上做（tip 是分支）；
 * 当时没压成、合并后补压的在 base 上（tip 是 base）。只算 Close commit 的后代：base 上更早的、压别的文件的不算。
 */
const compressedAfter = (git, close, tip, files) =>
  files.length > 0 && linesOf(git("log", "--ancestry-path", "--format=%s", `${close}..${tip}`, "--", ...files)).some((s) => s.startsWith("Workflow: 压缩文档"));

function status(root, input) {
  const git = gitIn(root);
  const n = normStep(input);
  if (!n) return { error: `认不出 step 编号：${input}` };
  const nn = padStep(n);
  const base = baseOf(git);
  if (!base) return { error: "找不到 origin/main，也没有本地 main" };
  const roadmap = roadmapOf(git, base);
  const st = { n, nn, base, noOrigin: base === "main" };

  const idx = roadmap.steps.findIndex((s) => s.n === n);
  st.inRoadmap = idx !== -1;
  st.roadmapStatus = idx === -1 ? null : roadmap.steps[idx].status || null;
  st.before = idx === -1 ? [] : roadmap.steps.slice(0, idx).map((s) => s.n);
  const marked = Boolean(st.roadmapStatus && /需重跑 plan/.test(st.roadmapStatus));

  // 已合并：base 上有它的 Close commit。--grep 按整条说明的每一行找，正文里引到这句话的也会命中：再按标题认一遍
  const closeOnBase =
    linesOf(git("log", "-20", "--format=%H%x09%s", `--grep=^Step 0*${n} Close[:：]`, base))
      .map((l) => l.split("\t"))
      .filter(([, subject]) => (classify(subject || "", n) || {}).kind === "close")
      .map(([hash]) => hash)[0] || null;
  st.merged = Boolean(closeOnBase);
  if (st.merged) {
    st.toCompress = toCompressOf(git, closeOnBase);
    st.compressed = compressedAfter(git, closeOnBase, base, st.toCompress);
  }

  // step 分支：只报，不挑
  const wt = worktreesOf(git);
  st.branches = branchesLike(git, `feat/step-${nn}-*`);
  st.attempts = branchesLike(git, `attempt/step-${nn}-*`);
  st.remoteOnly = st.branches.length || st.noOrigin ? [] : branchesLike(git, `feat/step-${nn}-*`, "refs/remotes/origin/");
  st.branch = st.branches.length === 1 ? st.branches[0] : null;
  st.branchWorktree = st.branch ? wt.get(st.branch) || null : null;

  // 分支上的 commit（不含 merge commit：合入 main 带进来的是别的 step 的）
  const all = (st.branch ? linesOf(git("log", "--no-merges", "--reverse", "--format=%H%x09%s", `${base}..${st.branch}`)) : []).map((l) => {
    const i = l.indexOf("\t");
    return { hash: l.slice(0, i), subject: l.slice(i + 1).trim() };
  });
  const kinds = all.map((x) => ({ ...x, c: classify(x.subject, n) })).filter((x) => x.c);
  const has = (k) => kinds.some((x) => x.c.kind === k);
  const iReview = kinds.findIndex((x) => x.c.kind === "reviewCode");
  // 自由写的 Execute 标题：审查之后的是验收时的修改；审查之前不该有，多半是段或 review fixes 的标题写错了
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i].c.kind === "other") kinds[i].c = { kind: iReview !== -1 && i > iReview ? "acceptanceEdit" : "unknown" };
  }
  st.unknown = kinds.filter((x) => x.c.kind === "unknown").map((x) => x.subject);
  const plans = kinds.filter((x) => x.c.kind === "plan");
  st.plan = plans.length ? plans[plans.length - 1].c.state : "none";
  st.planTitle = plans.length ? plans[plans.length - 1].subject : null;
  st.revised = plans.some((x) => x.c.revision);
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
  st.reviewCode = iReview !== -1;
  st.accepted = has("accepted");
  st.closeOnBranch = has("close");
  // 还没合并：要压缩哪几份、压过没有，看分支上的 Close commit 与它之后的 commit
  if (!st.merged) {
    const close = kinds.filter((x) => x.c.kind === "close").pop();
    st.toCompress = close ? toCompressOf(git, close.hash) : [];
    st.compressed = Boolean(close) && compressedAfter(git, close.hash, st.branch, st.toCompress);
  }
  // 审查之后、验收通过之前的修改：验收时改的、CI 修的，以及对它们再审一轮的
  const after = iReview === -1 ? [] : kinds.slice(iReview + 1).filter((x) => ["acceptanceEdit", "ciFix", "reviewAcceptance"].includes(x.c.kind));
  st.afterReview = after.map((x) => x.subject);
  const lastEdit = after.map((x) => x.c.kind).lastIndexOf("acceptanceEdit");
  st.acceptanceEdits = after.filter((x) => x.c.kind === "acceptanceEdit").length;
  st.acceptanceReviewed = lastEdit !== -1 && after.slice(lastEdit + 1).some((x) => x.c.kind === "reviewAcceptance");

  // 分支是照另一个 step 没合并的代码开的（提前 plan），那个 step 后来回滚了，这份 plan 就作废。
  // 按 commit 认，不按分支名认：分支上带着某个留底分支（attempt/step-*）里的 commit，就是照被回滚的那一版开的；
  // 那个 step 重新 plan、重做并合并之后分支名又有了，旧的 commit 仍然只在留底分支里
  st.staleFrom = null;
  if (st.branch) {
    const mine = new Set(all.map((x) => x.hash));
    for (const a of branchesLike(git, "attempt/step-*")) {
      const m = /^attempt\/step-0*(\d+[a-z]?)-/.exec(a);
      if (!m || m[1] === n) continue;
      if (linesOf(git("rev-list", "--no-merges", `${base}..${a}`)).some((h) => mine.has(h))) st.staleFrom = m[1];
    }
  }

  // 路线图标了「需重跑 plan」：只在还没开始写代码、标了之后又没有重做过 plan 时才拦。
  // 重做过没有，看分支上最新的 Plan commit 是不是在「标上去的那个 commit」之后（定稿会先合入 base）
  st.replan = false;
  if (marked && !st.merged && !st.executeStarted) {
    const statusAt = (rev) => (parseRoadmap(git("show", `${rev}:docs/planning/OVERVIEW.md`)).steps.find((x) => x.n === n) || {}).status || "";
    const touched = linesOf(git("log", "-60", "--format=%H", base, "--", "docs/planning/OVERVIEW.md"));
    const markedAt = touched.find((c) => /需重跑 plan/.test(statusAt(c)) && !/需重跑 plan/.test(statusAt(`${c}^`)));
    const lastPlan = plans.length ? plans[plans.length - 1].hash : null;
    st.replan = !(markedAt && lastPlan && git("merge-base", "--is-ancestor", markedAt, lastPlan) !== null);
  }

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

  // 能不能切到 step 分支（execute 主会话第零步第 3 条、plan-step 第零步第 2 条）
  if (!st.branch) st.switch = { ok: false, why: st.branches.length ? `有多个匹配的分支：${st.branches.join("、")}` : "本地没有这个 step 的分支" };
  else if (st.tree.onStepBranch) st.switch = { ok: true, already: true };
  else if (st.branchWorktree) st.switch = { ok: false, why: `分支检出在别的工作树里：${st.branchWorktree}` };
  else if (st.tree.marker) st.switch = { ok: false, why: `工作树有阶段标记 ${st.tree.marker}，多半有别的会话在用这个文件夹` };
  else if (st.tree.dirty) st.switch = { ok: false, why: "工作树有没提交的修改" };
  else if (cur && cur !== "main" && !st.tree.mergedIntoBase) st.switch = { ok: false, why: `当前分支 ${cur} 还没合入 ${base}` };
  else st.switch = { ok: true, already: false };

  st.planStart = st.merged || st.branches.length || st.remoteOnly.length ? null : planStart(git, base, roadmap, n);
  st.next = caveats(st) + nextAction(st);
  return st;
}

/**
 * 有这几种情况时，下面按 commit 推出来的「接着做」不能直接照做，先指给 skill 里管它的那一条。
 * 工作树上的三种只在这个工作树检出着这个 step 的分支、它又还没合并时才算：总会话问的 step 不一定检出着；
 * 合并之后主会话不再交出子会话（压缩在合并之前做），这时的标记是别的会话的。
 */
function caveats(st) {
  const out = [];
  if (st.replan) out.push("路线图把这个 step 标了「需重跑 plan」，之后还没有重做过：先问用户是重做 plan（/plan-step）还是照现在的 Plan 做");
  if (st.tree.onStepBranch && !st.merged) {
    if (st.tree.merging) out.push("合并停在半路：先把合入 main 的冲突合完、提交（main.md 第三步第 1 条）");
    if (st.tree.marker) out.push(`工作树有阶段标记 ${st.tree.marker}：多半有子会话在做或停着，先照 main.md 第零步「那件事已经交出过的，不重新交出」一条确认`);
    if (st.stashes.length) out.push("有大偏离时暂存的代码：先照 main.md 第零步讲暂存的那一条，Plan 修订之前不重新交出这一段");
  }
  return out.length ? `先处理：${out.join("；")}。然后：` : "";
}

/** 从第一件没做完的事接着做：哪个 skill 的哪一步。 */
function nextAction(st) {
  const n = st.n;
  if (st.merged) return `execute 第六步第 7 条：清空截图目录、汇报${st.toCompress.length && !st.compressed ? "（压缩没留下 commit：是没找到要压的还是没压成，照 main.md 第六步讲续接的那一条认，没压成的写进汇报）" : ""}`;
  if (st.branches.length > 1) return `有多个匹配的分支（${st.branches.join("、")}），先问用户是哪一个`;
  if (!st.branch) {
    if (st.remoteOnly.length) return `本地没有这个 step 的分支，origin 上有 ${st.remoteOnly.join("、")}：先 git switch 到它再重跑`;
    if (st.attempts.length) return `这个 step 回滚过（留底在 ${st.attempts.join("、")}），重新跑 /plan-step ${n}`;
    if (st.plan === "final") return `plan 已定稿而本地没有它的分支：先建 feat/step-${st.nn}-<slug> 再跑 /execute-step ${n}`;
    return st.planStart && st.planStart.ok ? `plan 还没开始：跑 /plan-step ${n}` : `plan 还不能开始：${st.planStart ? st.planStart.why : "见上"}`;
  }
  if (st.staleFrom) return `这个分支是照 Step ${st.staleFrom} 的代码开的，而 Step ${st.staleFrom} 已经回滚：这份 plan 作废，把分支改名留底（git branch -m ${st.branch} attempt/${st.branch.replace(/^feat\//, "")}），等 Step ${st.staleFrom} 重做并合并后重新跑 /plan-step ${n}`;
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
  if (!st.accepted) return "execute 第三步起：合入 main、等 CI、汇报并等用户验收（怎么接见 main.md 第零步「审查做完而还没有 `验收通过` 的」）";
  if (!st.closeOnBranch) {
    return st.tree.onStepBranch && st.tree.planningDirty
      ? "execute 第六步第 3 条做到一半：先读 git diff 看已经记了哪些，接着记剩下的"
      : "execute 第六步第 1 条：再合一次 main，然后收集、记账";
  }
  if (st.toCompress.length && !st.compressed) return `execute 第六步第 5 条：交出压缩文档${st.noOrigin ? "" : "（PR 已经开着的不用再压，只差合并：用 gh pr view <分支> 看）"}`;
  return st.noOrigin ? "execute 第六步第 6 条：在本地把分支合进 main" : "execute 第六步第 6 条：push、确认 CI、建 PR 并合并（PR 开没开用 gh pr view <分支> 看）";
}

function format(st) {
  if (st.error) return st.error;
  const yes = (b) => (b ? "是" : "否");
  const planName = { none: "没开始", draft: "写到一半（决议已存）", pending: "待定稿", final: "已定稿" }[st.plan];
  const out = [`Step ${st.n}（对照 ${st.base}${st.noOrigin ? "，没有 origin" : ""}）`];
  out.push(`已合并：${yes(st.merged)}`);
  const compress = () => [`要压缩：${st.toCompress.length ? st.toCompress.join(" ") : "无"}`, ...(st.toCompress.length ? [`压缩：${st.compressed ? "已做完" : "还没做完"}`] : [])];
  if (st.merged) {
    out.push(...compress());
  } else {
    out.push(`路线图：${st.inRoadmap ? `在${st.roadmapStatus ? `，状态「${st.roadmapStatus}」` : ""}，前面还有 ${st.before.length} 个 step${st.before.length ? `（Step ${st.before.join("、")}）` : ""}` : "没有它的条目"}`);
    const where = st.branchWorktree ? (st.tree.onStepBranch ? "（检出在当前工作树）" : `（检出在别的工作树：${st.branchWorktree}）`) : "（没有检出）";
    out.push(`分支：${st.branches.length === 1 ? st.branch + where : st.branches.length ? `多个：${st.branches.join("、")}` : st.remoteOnly.length ? `本地没有，origin 上有 ${st.remoteOnly.join("、")}` : "没有"}${st.attempts.length ? `；留底分支：${st.attempts.join("、")}` : ""}`);
    out.push(`plan：${planName}${st.planTitle ? `｜${st.planTitle}` : ""}${st.revised ? "｜修订过" : ""}`);
    if (st.planStart) out.push(`plan 从哪开分支：${st.planStart.ok ? (st.planStart.early ? `提前 plan，从 ${st.planStart.from} 开（Step ${st.planStart.prev} 已审查、还没合并），再合入 ${st.base}` : `从 ${st.planStart.from} 开`) : `不能开始：${st.planStart.why}`}`);
    out.push(`写代码：${st.executeStarted ? `开始了，Plan 分 ${st.segmentsTotal === null ? "?" : st.segmentsTotal} 段，已提交 ${st.segmentsDone.map((k) => `P${k}`).join("、") || "0 段"}` : "还没开始"}`);
    out.push(`审查：${st.reviewCode ? "做完" : st.reviewScope ? "做到一半（已有「范围与测试」）" : "没做"}`);
    if (st.afterReview.length) out.push(`审查之后的修改：${st.acceptanceEdits} 个验收时的修改${st.acceptanceEdits ? `，最后一个之后${st.acceptanceReviewed ? "已" : "还没"}再审一轮` : ""}\n${st.afterReview.map((s) => `  ${s}`).join("\n")}`);
    out.push(`验收通过：${yes(st.accepted)}`);
    out.push(`Close commit：${st.closeOnBranch ? "分支上有，还没合进 " + st.base : "没有"}`);
    if (st.closeOnBranch) out.push(...compress());
    out.push(`切到 step 分支：${st.switch.ok ? (st.switch.already ? "已在该分支" : "可以切过去") : `不能切：${st.switch.why}`}`);
    if (st.stashes.length) out.push(`大偏离时暂存的代码：${st.stashes.join("；")}`);
    if (st.unknown.length) out.push(`认不出的 commit 标题（没算进上面；审查之前出现的、既不是段也不是 review fixes 的 Execute 标题也在这里）：\n${st.unknown.map((s) => `  ${s}`).join("\n")}`);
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
  if (roadmap.unknown.length) out.push(`认不出的条目（像 step 而写法不对，没算进上面；写法是「#### Step N：标题」）：\n${roadmap.unknown.map((l) => `  ${l}`).join("\n")}`);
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

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error(`step-status: git 没跑成（${e.code || e.message}），下面的状态不可信，不照它做`);
    process.exit(2);
  }
}
module.exports = { normStep, padStep, classify, parseRoadmap, status, format, formatRoadmap, nextAction };
