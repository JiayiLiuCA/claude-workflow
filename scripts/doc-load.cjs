#!/usr/bin/env node
/**
 * doc-load.cjs — 量「读写代码时自动读进多少文档」，并回答两个只看 git 就能定的问题。
 * 用法：node scripts/doc-load.cjs [base]          本分支相对 base 改过的代码文件带进多少文档（base 缺省 origin/main，没有 origin 时 main）
 *       node scripts/doc-load.cjs --all           全部已跟踪的代码文件（升级、整理文档时用）
 *       node scripts/doc-load.cjs --over [base]   这个 step 改过的文档里哪几份超了报警线；最后一行「要压缩：…」
 *       node scripts/doc-load.cjs --over --all    整个项目里超线的
 *       node scripts/doc-load.cjs --edits [base]  这个 step 的 Execute commit 改写或删掉了哪些原来就有的规范条目
 * 报警线只有一份：.claude/rules/planning-docs.md「压缩」开头「报警线：…」那一行，只由用户改，本脚本读那一行。
 * 用它的：execute-step 的审查第四步（核对 paths）、主会话第四步与第六步（--edits、--over，取「待决」的条数）、
 *   scope-review（--edits）、compress-docs（--over --all）。自测：node scripts/doc-load.test.cjs
 *
 * 按 Claude Code 的加载规则算，不读会话记录（记录格式没有文档保证，子会话的记录也不在同一处）：
 * - 开头固定读进：根 CLAUDE.md、.claude/CLAUDE.md、它们用 @路径 导入的文件、.claude/rules/ 下没有 paths 的 rule。
 * - 读写一个文件时再读进：它各级上层目录里的 CLAUDE.md（根目录那份已算在开头）、paths 的 glob 匹配它的 rule。
 * - 代码文件 = 已跟踪文件去掉 docs/planning/、.claude/ 与各级 CLAUDE.md，与 scripts/ci-code-hash.sh 去掉的路径、
 *   ci.yml 的 paths-ignore 是同一份清单，改一处要改另两处（isCode）。
 * 只按改过的文件算：会话还会读没改的文件，实际读进的不少于这里报的。拿一份真实会话记录核对过，按它碰过的文件算出的
 * 每一份都在记录里；记录里多出的是经 Bash 读到的文件带进的。
 * 另报不自动读进、但有上限的两样（上限在 planning-docs「压缩」开头的报警线里）：OVERVIEW 各节、「已有功能」每条的字符数与
 * 「待决」的条数；docs/planning/MILESTONES/ 下各份前置提示文件的字符数。
 * 字符数与 `wc -m` 一致（按 Unicode 字符，含 frontmatter）。
 * 扩展名用 .cjs：项目根 package.json 设了 "type": "module" 时照常按 CommonJS 加载。
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const chars = (s) => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};

/** 按逗号切开，花括号里的逗号不算。 */
function splitTop(s) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

const normGlob = (glob) => glob.trim().replace(/^\.\//, "").replace(/^\//, "");
/** 不带通配符的写法：可能是单个文件，也可能是没写 `/**` 的目录。 */
const isBare = (glob) => !/[*?[{]/.test(glob);

/**
 * rule 的 paths 用的 glob：`**` 跨目录，`*`、`?` 不跨 `/`，支持 `{a,b}` 与 `[...]`。
 * 不带通配符的写法匹配它自己与它下面的全部文件：Claude Code 是否把裸目录当成目录下全部文件没有文档保证，
 * 这里往多了算（不把这种 rule 报成匹配不到），另在报告里单列，让人改成 `目录/**`。
 */
function globToRegExp(glob) {
  let g = normGlob(glob);
  if (!isBare(g) && g.endsWith("/")) g += "**";
  if (isBare(g)) return new RegExp("^" + g.replace(/\/+$/, "").replace(/[.+^$()|\\}\]]/g, "\\$&") + "(?:/.*)?$");
  const conv = (s) => {
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "*" && s[i + 1] === "*") {
        const atSegmentStart = i === 0 || s[i - 1] === "/";
        if (atSegmentStart && s[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else if (c === "*") out += "[^/]*";
      else if (c === "?") out += "[^/]";
      else if (c === "{") {
        let depth = 1;
        let j = i + 1;
        for (; j < s.length && depth; j++) {
          if (s[j] === "{") depth++;
          else if (s[j] === "}") depth--;
        }
        if (depth) out += "\\{";
        else {
          out += "(?:" + splitTop(s.slice(i + 1, j - 1)).map(conv).join("|") + ")";
          i = j - 1;
        }
      } else if (c === "[") {
        const j = s.indexOf("]", i + 2);
        if (j === -1) out += "\\[";
        else {
          const cls = s.slice(i + 1, j).replace(/\\/g, "\\\\");
          out += "[" + (cls[0] === "!" ? "^" + cls.slice(1) : cls) + "]";
          i = j;
        }
      } else out += c.replace(/[.+^$()|\\}\]]/g, "\\$&");
    }
    return out;
  };
  return new RegExp("^" + conv(g) + "$");
}

/**
 * 取 frontmatter 的 paths：块列表、行内数组（可跨行）、逗号分隔的一行都认；空行、注释行与条目后面的 ` # 注释` 跳过。
 * 没有 frontmatter 或没有 paths 返回 null。认不出来的写法会被当成没有 paths、算进开头固定读进的，所以这里宁可多认几种。
 */
function parsePaths(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const lines = m[1].split(/\r?\n/);
  const i = lines.findIndex((l) => /^paths\s*:/.test(l));
  if (i === -1) return null;
  const noComment = (l) => l.replace(/(^|\s)#.*$/, "");
  const item = (s) => {
    const t = s.trim();
    const quoted = /^(["'])(.*?)\1/.exec(t);
    return (quoted ? quoted[2] : noComment(t)).trim();
  };
  let rest = noComment(lines[i].replace(/^paths\s*:/, "")).trim();
  // 整句加了引号的逗号分隔写法（"a/**, b/**"）：先去掉外层引号再切
  const whole = /^(["'])([^"']*)\1$/.exec(rest);
  if (whole && whole[2].includes(",")) rest = whole[2];
  let items = [];
  if (rest.startsWith("[")) {
    for (let j = i + 1; !rest.includes("]") && j < lines.length; j++) rest += noComment(lines[j]);
    const end = rest.lastIndexOf("]");
    items = splitTop(rest.slice(1, end === -1 ? undefined : end));
  } else if (rest) items = splitTop(rest);
  else
    for (let j = i + 1; j < lines.length; j++) {
      if (!noComment(lines[j]).trim()) continue;
      if (!/^\s*-\s+/.test(lines[j])) break;
      items.push(lines[j].replace(/^\s*-\s+/, ""));
    }
  items = items.map(item).filter(Boolean);
  return items.length ? items : null;
}

/** CLAUDE.md 里 @路径 的导入：代码块与行内代码里的不算。 */
function importsOf(text) {
  const out = [];
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    for (const m of line.replace(/`[^`]*`/g, "").matchAll(/(?:^|\s)@([^\s]+)/g)) out.push(m[1]);
  }
  return out;
}

const isCode = (f) => !/^(docs\/planning\/|\.claude\/)/.test(f) && !/(^|\/)CLAUDE\.md$/.test(f);

/** 读出项目里会自动加载的全部文档。tracked：已跟踪文件（相对根目录，`/` 分隔）。 */
function collect(root, tracked) {
  const read = (rel) => {
    try {
      return fs.readFileSync(path.join(root, rel), "utf8");
    } catch {
      return null;
    }
  };
  const fixed = new Map();
  const addFixed = (rel, depth) => {
    if (fixed.has(rel) || depth > 5) return;
    const text = read(rel);
    if (text === null) return;
    fixed.set(rel, chars(text));
    for (const imp of importsOf(text)) {
      if (imp.startsWith("~")) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), imp));
      if (!target.startsWith("..")) addFixed(target, depth + 1);
    }
  };
  addFixed("CLAUDE.md", 0);
  addFixed(".claude/CLAUDE.md", 0);

  const rules = [];
  const walk = (rel) => {
    let entries;
    try {
      entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md")) {
        const text = read(p);
        if (text === null) continue;
        const globs = parsePaths(text);
        if (globs) rules.push({ file: p, size: chars(text), globs, res: globs.map(globToRegExp) });
        else if (!fixed.has(p)) fixed.set(p, chars(text));
      }
    }
  };
  walk(".claude/rules");

  const notes = new Map();
  for (const f of tracked) {
    if (!/\/CLAUDE\.md$/.test(f) || f === ".claude/CLAUDE.md") continue;
    const text = read(f);
    if (text !== null) notes.set(path.posix.dirname(f), { file: f, size: chars(text) });
  }
  return { fixed, rules, notes };
}

/** 读写 file 时带进的文档（不含开头固定的）。 */
function loadFor(file, model) {
  const docs = [];
  for (let d = path.posix.dirname(file); d && d !== "."; d = path.posix.dirname(d)) {
    const note = model.notes.get(d);
    if (note) docs.push(note);
  }
  for (const r of model.rules) if (r.res.some((re) => re.test(file))) docs.push({ file: r.file, size: r.size });
  return docs;
}

/** files：要量的代码文件；tracked：全部已跟踪文件（找匹配不到任何文件的 rule 用）。 */
function measure(root, files, tracked) {
  const model = collect(root, tracked);
  const docs = new Map();
  const perFile = [];
  for (const f of files) {
    const loaded = loadFor(f, model);
    let total = 0;
    for (const d of loaded) {
      total += d.size;
      const seen = docs.get(d.file) || { file: d.file, size: d.size, hits: 0 };
      seen.hits++;
      docs.set(d.file, seen);
    }
    perFile.push({ file: f, total, docs: loaded });
  }
  perFile.sort((a, b) => a.total - b.total || a.file.localeCompare(b.file));
  const sum = (xs) => xs.reduce((n, x) => n + x.size, 0);
  const fixed = [...model.fixed].map(([file, size]) => ({ file, size })).sort((a, b) => b.size - a.size);
  const loadedDocs = [...docs.values()].sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
  return {
    fixed,
    fixedTotal: sum(fixed),
    files: files.length,
    docs: loadedDocs,
    docsTotal: sum(loadedDocs),
    median: perFile.length ? perFile[Math.floor(perFile.length / 2)].total : 0,
    heaviest: perFile.length ? perFile[perFile.length - 1] : null,
    dead: model.rules.filter((r) => !tracked.some((f) => r.res.some((re) => re.test(f)))).map((r) => r.file),
    bareDirs: model.rules.flatMap((r) =>
      r.globs
        .filter((g) => {
          const n = normGlob(g);
          return isBare(n) ? tracked.some((f) => f.startsWith(n.replace(/\/+$/, "") + "/")) : n.endsWith("/");
        })
        .map((g) => `${r.file}（${g}）`),
    ),
    unscoped: fixed.map((d) => d.file).filter((f) => f.startsWith(".claude/rules/")),
  };
}

/**
 * 顶格的 `- `、`* `、`+ ` 起一条。算它续行的：后面缩进的行（含缩进的子项，隔着空行也算），紧跟着、没隔空行的顶格文字。
 * 隔了空行的顶格文字、标题与表格行结束这一条。
 */
function listItems(text) {
  const out = [];
  let cur = null;
  let afterBlank = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) {
      afterBlank = true;
      continue;
    }
    if (/^[-*+] /.test(line)) {
      if (cur !== null) out.push(cur);
      cur = line;
    } else if (cur !== null && (/^\s/.test(line) || (!afterBlank && !/^[#|]/.test(line)))) cur += "\n" + line;
    else if (cur !== null) {
      out.push(cur);
      cur = null;
    }
    afterBlank = false;
  }
  if (cur !== null) out.push(cur);
  return out;
}

/**
 * OVERVIEW 与前置提示文件的大小。没有 OVERVIEW 返回 null。
 * 各节与各条不算 HTML 注释（模板里的格式说明与例子）；总数是整份文件，与 `wc -m` 一致。
 */
function overviewStats(root) {
  let text;
  try {
    text = fs.readFileSync(path.join(root, "docs/planning/OVERVIEW.md"), "utf8");
  } catch {
    return null;
  }
  const sections = text
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/^(?=## )/m)
    .filter((part) => part.startsWith("## "))
    .map((part) => ({ name: part.split(/\r?\n/, 1)[0].slice(3).trim(), body: part.slice(part.indexOf("\n") + 1), size: chars(part) }));
  const body = (name) => (sections.find((s) => s.name.startsWith(name)) || { body: "" }).body;
  const features = listItems(body("已有功能"))
    .map((item) => ({ name: (/\*\*(.+?)\*\*/.exec(item) || [null, item.slice(2, 14)])[1], size: chars(item) }))
    .sort((a, b) => b.size - a.size);
  const pending = listItems(body("待决")).filter((item) => /^[-*+] \[[ xX]\]/.test(item));
  let milestones = [];
  try {
    milestones = fs
      .readdirSync(path.join(root, "docs/planning/MILESTONES"))
      .filter((f) => f.endsWith(".md"))
      .sort()
      .map((f) => ({ file: f, size: chars(fs.readFileSync(path.join(root, "docs/planning/MILESTONES", f), "utf8")) }));
  } catch {
    // 没有这个目录：还没有前置提示
  }
  return {
    total: chars(text),
    sections: sections.map(({ name, size }) => ({ name, size })),
    features,
    pending: pending.length,
    pendingAcceptance: pending.filter((item) => /^[-*+] \[[ xX]\]\s*待验收/.test(item)).length,
    milestones,
  };
}

function formatOverview(o) {
  return [
    `OVERVIEW 共 ${o.total} 字符：${o.sections.map((s) => `${s.name} ${s.size}`).join("、") || "没有分节"}`,
    `「已有功能」${o.features.length} 条，各条字符数：${o.features.map((f) => `${f.name} ${f.size}`).join("、") || "无"}`,
    `「待决」${o.pending} 条，其中待验收 ${o.pendingAcceptance} 条`,
    `前置提示文件：${o.milestones.map((m) => `${m.file} ${m.size}`).join("、") || "无"}`,
  ].join("\n");
}

function format(result, scope) {
  const row = (d, note = "") => `${String(d.size).padStart(8)}  ${d.file}${note}`;
  const lines = [`开头固定读进 ${result.fixedTotal} 字符：`, ...result.fixed.map((d) => row(d))];
  if (!result.files) lines.push(scope.none);
  else {
    lines.push(`${scope.some} ${result.files} 个代码文件，读写它们带进 ${result.docs.length} 份文档，共 ${result.docsTotal} 字符：`);
    lines.push(...result.docs.map((d) => row(d, `（${d.hits} 个文件带进）`)));
    const h = result.heaviest;
    if (h.total) {
      lines.push(`带进最多的一个文件：${h.file}，${h.docs.length} 份、${h.total} 字符（各文件的中位数 ${result.median}）：`);
      lines.push(...[...h.docs].sort((a, b) => b.size - a.size).map((d) => row(d)));
    }
  }
  lines.push(`paths 匹配不到任何已跟踪文件的 rule：${result.dead.join("、") || "无"}`);
  lines.push(`paths 写成目录或以 / 结尾、没带 /** 的（这里按目录下全部文件算，改成「目录/**」）：${result.bareDirs.join("、") || "无"}`);
  lines.push(`没有 paths、每个会话都读进的 rule：${result.unscoped.join("、") || "无"}`);
  return lines.join("\n");
}

const WORKFLOW_RULES = new Set([".claude/rules/planning-docs.md", ".claude/rules/review-precedents.md"]);
/** 有报警线的文档：ARCHITECTURE、前置提示文件、项目自己的 rule、域笔记。流程自带的两份 rule 不归 step 改，不算。 */
const isDoc = (f) =>
  f === "docs/planning/ARCHITECTURE.md" ||
  /^docs\/planning\/MILESTONES\/.+\.md$/.test(f) ||
  (/^\.claude\/rules\/.+\.md$/.test(f) && !WORKFLOW_RULES.has(f)) ||
  (/\/CLAUDE\.md$/.test(f) && f !== ".claude/CLAUDE.md");

/** 报警线：planning-docs「压缩」开头的那一行。读不到返回 null。 */
function readLimits(root) {
  let text;
  try {
    text = fs.readFileSync(path.join(root, ".claude/rules/planning-docs.md"), "utf8");
  } catch {
    return null;
  }
  const m = /报警线[：:]\s*ARCHITECTURE=(\d+)\s+每份文档=(\d+)\s+单个文件带进=(\d+)\s+已有功能每条=(\d+)\s+待决条数=(\d+)/.exec(text);
  return m ? { architecture: +m[1], doc: +m[2], perFile: +m[3], feature: +m[4], pending: +m[5] } : null;
}

/**
 * docs 里哪几份要压缩。docs：要看的文档（这个 step 改过的，或整个项目的）；result：measure() 对同一范围代码文件的结果。
 * 带进最多的那个文件超过单个文件的线时，只算它带进的、又在 docs 里的几份。
 */
function overLimits(root, docs, result, limits) {
  const set = new Set(docs);
  const size = (f) => {
    try {
      return chars(fs.readFileSync(path.join(root, f), "utf8"));
    } catch {
      return 0;
    }
  };
  const over = docs
    .map((f) => ({ file: f, size: size(f), limit: f === "docs/planning/ARCHITECTURE.md" ? limits.architecture : limits.doc }))
    .filter((d) => d.size > d.limit)
    .sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
  const h = result.heaviest;
  const heavy = h && h.total > limits.perFile ? { file: h.file, total: h.total, docs: h.docs.map((d) => d.file).filter((f) => set.has(f)) } : null;
  const dead = result.dead.filter((f) => set.has(f));
  const bare = result.bareDirs.filter((s) => set.has(s.split("（")[0]));
  const names = [...new Set([...over.map((d) => d.file), ...(heavy ? heavy.docs : []), ...dead, ...bare.map((s) => s.split("（")[0])])];
  return { over, heavy, dead, bare, names };
}

function formatOver(o, limits, scopeName, count, overview) {
  const out = [
    `报警线：ARCHITECTURE ${limits.architecture}；每份文档 ${limits.doc}；单个文件带进 ${limits.perFile}；已有功能每条 ${limits.feature}；待决 ${limits.pending} 条（.claude/rules/planning-docs.md「压缩」开头那一行）`,
    `${scopeName} ${count} 份`,
  ];
  out.push(o.over.length ? "超线：" : "超线：无");
  for (const d of o.over) out.push(`${String(d.size).padStart(8)}/${d.limit}  ${d.file}`);
  if (o.heavy) out.push(`带进最多的一个文件 ${o.heavy.file} 带进 ${o.heavy.total}，超过 ${limits.perFile}；其中在本次范围里的：${o.heavy.docs.join("、") || "没有（不算）"}`);
  if (o.dead.length) out.push(`paths 匹配不到任何已跟踪文件的 rule：${o.dead.join("、")}`);
  if (o.bare.length) out.push(`paths 写成目录、没带 /** 的：${o.bare.join("、")}`);
  if (overview) {
    const long = overview.features.filter((f) => f.size > limits.feature);
    if (long.length) out.push(`「已有功能」超过 ${limits.feature} 字符的条目：${long.map((f) => `${f.name} ${f.size}`).join("、")}`);
    out.push(`「待决」${overview.pending} 条${overview.pending > limits.pending ? `，超过 ${limits.pending} 条` : ""}`);
  }
  out.push(`要压缩：${o.names.join(" ") || "无"}`);
  return out.join("\n");
}

/**
 * base..HEAD 里 `Step N Execute:` 的 commit（不含 merge commit：合入 main 带进来的是别的 step 的改动）对 .claude/rules/ 与
 * ARCHITECTURE 的改动里，删掉或改写了哪些「第一个 Execute commit 之前就有」的行。
 * 一行算不算真的没了，按份数比：全部文档里这一行现在的份数不少于之前的，是换了位置、挪到了别的文档或只改了缩进，只计数；
 * 少了才列出来。两份规范里原来各有一行、删掉其中一份的，照样列；文件只是改名的不算，改名之后再删条目照样列。
 * commit 清单带 --no-merges：merge commit 的 diff 是另一种格式，这里不解析；合入 main 时解冲突顺手删掉的条目不在这里报。
 * 只列候选：Plan 或决议里有没有依据，由范围审查判断。
 */
function ruleEdits(git, root, base, tracked) {
  const lines = (s) => s.split("\n").filter(Boolean);
  const commits = lines(git("log", "--no-merges", "--reverse", "--format=%H%x09%s", `${base}..HEAD`))
    .map((l) => l.split("\t"))
    .filter(([, subject]) => /^\s*Step \S+ Execute[:：]/.test(subject || ""));
  if (!commits.length) return { commits: 0, edits: [], moved: 0 };
  const pre = `${commits[0][0]}^`;
  const isAnyDoc = (f) => isDoc(f) || WORKFLOW_RULES.has(f);
  const count = (map, line) => map.get(line) || 0;
  const add = (map, text) => {
    for (const l of text.split("\n")) if (l.trim()) map.set(l.trim(), count(map, l.trim()) + 1);
  };
  const before = new Map();
  for (const f of lines(git("ls-tree", "-r", "--name-only", pre)).filter(isAnyDoc)) {
    try {
      add(before, git("show", `${pre}:${f}`));
    } catch {}
  }
  const now = new Map();
  for (const f of tracked.filter(isAnyDoc)) {
    try {
      add(now, fs.readFileSync(path.join(root, f), "utf8"));
    } catch {}
  }
  const TRIVIAL = /^(---|paths\s*:)$/; // frontmatter 的框架行：整份文件删掉时不逐行报
  const edits = [];
  let moved = 0;
  for (const [hash, subject] of commits) {
    let diff = "";
    try {
      // 前缀与改名的显示方式写死（-M：只是改名的不出改动段），用户配了 diff.noprefix、diff.renames=false 时结果一样
      diff = git("show", "--format=", "-U0", "--no-color", "--no-ext-diff", "-M", "--src-prefix=a/", "--dst-prefix=b/", hash, "--", ".claude/rules", "docs/planning/ARCHITECTURE.md");
    } catch {}
    let file = null;
    let hunk = null;
    let inHeader = false;
    const flush = () => {
      if (hunk && file && !WORKFLOW_RULES.has(file)) {
        // git 把挨着的改动并成一段，段里的旧行与新行不是一一对应的：按段报，不逐行配对
        const old = [];
        for (const line of hunk.removed.map((l) => l.trim()).filter((l) => l && !TRIVIAL.test(l))) {
          if (!before.has(line)) continue; // 这个 step 自己加的行
          if (count(now, line) >= count(before, line)) moved++;
          else old.push(line);
        }
        if (old.length) edits.push({ file, hash: hash.slice(0, 7), subject: subject.trim(), old, now: hunk.added.map((l) => l.trim()).filter(Boolean) });
      }
      hunk = null;
    };
    for (const line of diff.split("\n")) {
      if (line.startsWith("diff --git ")) {
        flush();
        file = null;
        inHeader = true;
      } else if (inHeader && line.startsWith("--- ")) {
        // 文件头只在 diff --git 之后、第一个 @@ 之前认：被删的行以 "-- " 开头时 diff 里也是 "--- …"
        if (line.startsWith("--- a/")) file = line.slice(6).replace(/\t$/, "");
      } else if (inHeader && line.startsWith("+++ ")) {
        if (!file && line.startsWith("+++ b/")) file = line.slice(6).replace(/\t$/, "");
      } else if (line.startsWith("@@")) {
        flush();
        inHeader = false;
        hunk = { removed: [], added: [] };
      } else if (hunk && line.startsWith("-")) hunk.removed.push(line.slice(1));
      else if (hunk && line.startsWith("+")) hunk.added.push(line.slice(1));
    }
    flush();
  }
  return { commits: commits.length, edits, moved };
}

function formatEdits(r) {
  if (!r.commits) return "没有 `Step N Execute:` 的 commit。";
  const tail = r.moved ? `（另有 ${r.moved} 行只是换了位置、挪到了别的文档或改了缩进，没列）` : "";
  if (!r.edits.length) return `Execute commit 没有改写或删掉原来就有的规范条目${tail}`;
  const cut = (s) => (chars(s) > 300 ? [...s].slice(0, 300).join("") + "…" : s);
  const count = r.edits.reduce((n, e) => n + e.old.length, 0);
  const out = [`Execute commit 改写或删掉了 ${count} 行原来就有的规范条目${tail}，Plan 或决议里有没有依据要逐条看：`];
  let last = "";
  for (const e of r.edits) {
    const head = `${e.file}［${e.hash} ${e.subject}］`;
    if (head !== last) out.push(head);
    last = head;
    for (const line of e.old) out.push(`  - 原来：${cut(line)}`);
    if (e.now.length) for (const line of e.now) out.push(`    这个 commit 把这一处改成了：${cut(line)}`);
    else out.push("    这一处删掉了，没有换成别的");
  }
  return out.join("\n");
}

function main() {
  // 不受用户 git 配置影响；输出大的仓库（几万个文件）默认 1 MiB 的缓冲装不下
  const git = (...args) =>
    execFileSync("git", ["-c", "core.quotePath=false", "-c", "i18n.logOutputEncoding=UTF-8", "-c", "log.showSignature=false", ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 512 * 1024 * 1024,
    });
  const lines = (s) => s.split("\n").filter(Boolean);
  const root = git("rev-parse", "--show-toplevel").trim();
  process.chdir(root);
  const tracked = lines(git("ls-files"));
  const args = process.argv.slice(2);
  const all = args.includes("--all");
  const edits = args.includes("--edits");
  let base = args.find((a) => !a.startsWith("--"));
  if (!base && (!all || edits)) {
    try {
      git("rev-parse", "--verify", "--quiet", "origin/main");
      base = "origin/main";
    } catch {
      base = "main";
    }
  }
  const noRef = () => {
    console.error(`doc-load: 取不到相对 ${base} 的改动，确认这个 ref 存在。`);
    process.exit(2);
  };

  if (edits) {
    try {
      git("rev-parse", "--verify", "--quiet", base);
    } catch {
      noRef();
    }
    console.log(formatEdits(ruleEdits(git, root, base, tracked)));
    return;
  }

  let files;
  let scope;
  if (all) {
    files = tracked.filter(isCode);
    scope = { some: "全部已跟踪的", none: "没有已跟踪的代码文件。" };
  } else {
    try {
      files = lines(git("diff", "--name-only", "--diff-filter=d", `${base}...HEAD`)).filter(isCode);
    } catch {
      noRef();
    }
    scope = { some: `相对 ${base} 改了`, none: `相对 ${base} 没有改代码文件。` };
  }

  if (args.includes("--over")) {
    const limits = readLimits(root);
    if (!limits) {
      console.error("doc-load: 读不到报警线。它是 .claude/rules/planning-docs.md「压缩」开头「报警线：ARCHITECTURE=… 每份文档=… 单个文件带进=… 已有功能每条=… 待决条数=…」那一行。");
      process.exit(2);
    }
    let docs;
    if (all) docs = tracked.filter(isDoc);
    else {
      // 这个 step 改过的：从分叉点到工作树（含没提交的），再加还没跟踪的新文件（收尾时新建的前置提示文件）
      const fork = git("merge-base", base, "HEAD").trim();
      docs = [...new Set([...lines(git("diff", "--name-only", "--diff-filter=d", fork)), ...lines(git("ls-files", "--others", "--exclude-standard"))])].filter(isDoc);
    }
    console.log(formatOver(overLimits(root, docs, measure(root, files, tracked), limits), limits, all ? "全部文档" : `相对 ${base} 改过的文档`, docs.length, overviewStats(root)));
    return;
  }

  console.log(format(measure(root, files, tracked), scope));
  const overview = overviewStats(root);
  if (overview) console.log(formatOverview(overview));
}

if (require.main === module) main();
module.exports = { chars, globToRegExp, parsePaths, importsOf, isCode, isDoc, measure, format, overviewStats, formatOverview, listItems, readLimits, overLimits, ruleEdits };
