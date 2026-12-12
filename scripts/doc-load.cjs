#!/usr/bin/env node
/**
 * doc-load.cjs — 量「读写代码时自动读进多少文档」。只报数、不判断：报警线写在 .claude/rules/planning-docs.md「压缩」，只在那一处改。
 * 用法：node scripts/doc-load.cjs [base]   本分支相对 base 改过的代码文件（base 缺省 origin/main，没有 origin 时 main）
 *       node scripts/doc-load.cjs --all    全部已跟踪的代码文件（升级、整理文档时用）
 * 用它的：execute-step 的审查第四步（核对 paths）、主会话第六步（合并前量这个 step 改过的文档、取「待决」的条数），
 *   compress-docs（--all）。自测：node scripts/doc-load.test.cjs
 *
 * 按 Claude Code 的加载规则算，不读会话记录（记录格式没有文档保证，子会话的记录也不在同一处）：
 * - 开头固定读进：根 CLAUDE.md、.claude/CLAUDE.md、它们用 @路径 导入的文件、.claude/rules/ 下没有 paths 的 rule。
 * - 读写一个文件时再读进：它各级上层目录里的 CLAUDE.md（根目录那份已算在开头）、paths 的 glob 匹配它的 rule。
 * - 代码文件 = 已跟踪文件去掉 docs/planning/、.claude/ 与各级 CLAUDE.md，与 scripts/ci-code-hash.sh 去掉的路径、
 *   ci.yml 的 paths-ignore 是同一份清单，改一处要改另两处（isCode）。
 * 只按改过的文件算：会话还会读没改的文件，实际读进的不少于这里报的。拿一份真实会话记录核对过，按它碰过的文件算出的
 * 每一份都在记录里；记录里多出的是经 Bash 读到的文件带进的。
 * 另报不自动读进、但有上限的两样（上限在 planning-docs「OVERVIEW 与前置提示」）：OVERVIEW 各节、「已有功能」每条的字符数与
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

function main() {
  const git = (...args) => execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8" });
  const lines = (s) => s.split("\n").filter(Boolean);
  const root = git("rev-parse", "--show-toplevel").trim();
  process.chdir(root);
  const tracked = lines(git("ls-files"));
  const arg = process.argv[2];
  let files;
  let scope;
  if (arg === "--all") {
    files = tracked.filter(isCode);
    scope = { some: "全部已跟踪的", none: "没有已跟踪的代码文件。" };
  } else {
    let base = arg;
    if (!base) {
      try {
        git("rev-parse", "--verify", "--quiet", "origin/main");
        base = "origin/main";
      } catch {
        base = "main";
      }
    }
    try {
      files = lines(git("diff", "--name-only", "--diff-filter=d", `${base}...HEAD`)).filter(isCode);
    } catch {
      console.error(`doc-load: 取不到相对 ${base} 的改动，确认这个 ref 存在。`);
      process.exit(2);
    }
    scope = { some: `相对 ${base} 改了`, none: `相对 ${base} 没有改代码文件。` };
  }
  console.log(format(measure(root, files, tracked), scope));
  const overview = overviewStats(root);
  if (overview) console.log(formatOverview(overview));
}

if (require.main === module) main();
module.exports = { chars, globToRegExp, parsePaths, importsOf, isCode, measure, format, overviewStats, formatOverview, listItems };
