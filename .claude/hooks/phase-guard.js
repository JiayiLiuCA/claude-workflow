#!/usr/bin/env node
/**
 * phase-guard.js — PreToolUse hook：按当前工作流阶段限制文件写入范围。
 *
 * 阶段标记：.claude/workflow-phase（由各阶段 skill 通过 Bash 写入/清除）
 *   plan / roadmap / compress → 只允许写文档：docs/planning/ 与 .claude/rules/
 *   execute                   → 不许写它被对照着审的那几样：step 文件、OVERVIEW、前置提示文件
 *                               （docs/planning/ 下除 ARCHITECTURE.md 之外的）与流程自带的两份规则
 *                               .claude/rules/planning-docs.md（文档怎么写、报警线）、review-precedents.md（审查判例）；
 *                               随代码改的知识文档可写：ARCHITECTURE.md 与 .claude/rules/ 下其余文件
 *   标记不存在                → 不限制（execute 主会话收尾时记路线图与前置提示就在没有标记时做）
 * 域笔记（功能目录下的 CLAUDE.md，根目录与 .claude/ 下的除外）各阶段都可写：
 *   execute 随代码更新，plan / 压缩文档时发现过期就地修正。
 *
 * 覆盖的工具：
 *   - Write / Edit / MultiEdit / NotebookEdit：按 file_path / notebook_path 判断
 *   - Bash / PowerShell：从命令文本启发式提取「写入目标」再判断——
 *       重定向（> >> &> >|）、heredoc 首行、tee、sed -i、mv / cp / rm / touch / mkdir /
 *       truncate / dd of=、git rm / mv；PowerShell 的 Set-Content / Add-Content / Out-File /
 *       New-Item / Remove-Item / Move-Item / Copy-Item / Rename-Item / Clear-Content 等。
 *     auto 权限模式下 harness 会引导模型优先用 Bash 改文件，所以这一层不是可选项。
 *     启发式覆盖不了的写入（python -c / node -e 里的 fs 调用等）由 PostToolUse 的
 *     phase-audit.js 用 git status 兜底。
 *
 * 拦截方式：exit code 2 + stderr（阻止本次工具调用，消息反馈给 Claude）。
 * 只约束 repo 内的路径：repo 外（scratchpad、/tmp、/dev/null）、.claude/workflow-phase 本身、
 * .claude/verify/（截图与实测产物，gitignored，既非文档也非代码；execute 收尾时清空）与
 * .claude/advance.json（总会话的状态文件，gitignored；总会话与 step 的会话共用工作树，step 的标记不该拦它）不管；
 * 含 $VAR / $(...) / ~ 等无法解析的路径 fail-open，但文本里出现 docs/planning 或 .claude/rules 的一律按文档处理。
 */
const fs = require("fs");
const path = require("path");

const DOCS_ONLY = { plan: "Plan", roadmap: "Roadmap", compress: "压缩文档" };
const DOCS_RE = /(^|\/)(docs\/planning|\.claude\/rules)(\/|$)/; // 文档范围：planning 文档 + path-scoped rules
// 文档范围里 execute 也可写的两样：ARCHITECTURE.md，与 .claude/rules/ 下除流程自带的两份规则之外的文件
const ARCH_RE = /(^|\/)docs\/planning\/architecture\.md$/;
const RULES_RE = /(^|\/)\.claude\/rules(\/|$)/;
const WORKFLOW_RULES_RE = /(^|\/)\.claude\/rules\/(planning-docs|review-precedents)\.md$/;
/**
 * 文档范围内的路径（已规整、转小写）再分两种："knowledge" execute 可写；"planning" execute 不可写。
 * .claude/rules/ 下只有指明了哪一个文件、又不是那两份流程规则的才算可写：目录本身、以 / 结尾、带通配符、花括号、
 * 变量或引号的（`rules/*.md`、`rules/{a,b}.md`、`rules/$f.md`、`rm -rf .claude/rules`）说不准会不会碰到那两份，按不可写算。
 */
function docKind(lower) {
  if (ARCH_RE.test(lower)) return "knowledge";
  const m = /(^|\/)\.claude\/rules(\/.*)?$/.exec(lower);
  if (!m) return "planning";
  const rest = (m[2] || "").replace(/^\//, "");
  if (!rest || rest.endsWith("/") || /[$`*?\[\]{}"']/.test(rest)) return "planning";
  return WORKFLOW_RULES_RE.test(lower) ? "planning" : "knowledge";
}
const VERIFY_RE = /(^|\/)\.claude\/verify(\/|$)/; // 截图与实测产物：各阶段都可写
const ADVANCE_RE = /(^|\/)\.claude\/advance\.json$/; // 总会话（/advance）的状态文件：各阶段都可写
const SEP = Symbol("sep"); // 命令分隔哨兵（; | || && 换行）
const REDIR = /^(\d*|&)>{1,2}\|?$/; // > >> 2> &> >|  → 下一个 token 是写入目标
const FDDUP = /^(\d*|&)>{1,2}&\d*$/; // 2>&1 >&2      → fd 复制，不是文件
const INPUT = /^\d*<{1,3}$/; // < << <<<        → 下一个 token 是输入 / heredoc 分隔符
const WRAPPERS = new Set(["sudo", "command", "builtin", "exec", "env", "nohup", "time", "nice", "xargs"]);

const PS_WRITE = new Set([
  "set-content", "sc", "add-content", "ac", "out-file", "new-item", "ni",
  "remove-item", "rm", "del", "ri", "rmdir", "rd", "erase",
  "move-item", "mv", "mi", "move", "copy-item", "cp", "ci", "copy",
  "rename-item", "ren", "rni", "clear-content", "clc", "set-item", "si",
  "tee-object", "tee", "export-csv", "export-clixml", "set-itemproperty",
]);
const PS_PATH_PARAM = /^-(path|literalpath|filepath|destination|newname|target|outfile)$/i;
const PS_SWITCH = /^-(force|recurse|confirm|whatif|append|noclobber|passthru|nonewline|verbose|debug|asbytestream|raw|container)$/i;

// ---------- 通用 ----------
function readPhase(root) {
  try {
    // 容错各种编码（PowerShell 重定向可能写出 UTF-16 / BOM）：只保留字母
    return fs
      .readFileSync(path.join(root, ".claude", "workflow-phase"))
      .toString("utf8")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
  } catch {
    return "";
  }
}

const unq = (t) => String(t).trim().replace(/^(["'])([\s\S]*)\1$/, "$2");

/** 域笔记：repo 内子目录下的 CLAUDE.md；根目录与 .claude/ 下的是项目指令，不算 */
const isNote = (rel) => rel.includes("/") && !rel.startsWith(".claude/") && path.posix.basename(rel) === "claude.md";

/** 路径分类："planning" | "knowledge" | "note" | "code" | "ignore"（repo 外 / 标记文件 / 截图目录 / 无法判断） */
function classify(rawToken, root) {
  // 目标末尾粘着的 ) & ;（子 shell、后台执行）与开头的 ( 不是路径的一部分
  const t = unq(unq(rawToken).replace(/^\(+/, "").replace(/[)&;]+$/, ""));
  if (!t || t === "-") return "ignore";
  let n = t.replace(/\\/g, "/");
  // 先把 ./、//、.. 规整掉再判断，否则 `.claude/rules/./planning-docs.md`、经 rules 目录绕到别处的写法会按字面漏过去；
  // 带变量的路径规整不了 ..，只去掉 ./ 与重复的 /
  const tail = /\/$/.test(n) ? "/" : "";
  n = /[$`~]/.test(n) ? n.replace(/\/(\.\/)+/g, "/").replace(/([^:])\/{2,}/g, "$1/") : path.posix.normalize(n).replace(/\/$/, "") + tail;
  const lower = n.toLowerCase();
  if (lower.includes(".claude/workflow-phase") || VERIFY_RE.test(lower) || ADVANCE_RE.test(lower)) return "ignore";
  if (DOCS_RE.test(lower)) return docKind(lower);
  if (/[$`~]/.test(n)) return "ignore"; // 变量 / 命令替换 / home 展开：无法确定
  if (process.platform === "win32") {
    // MSYS 的 /dev/null、/tmp 是虚拟路径，resolve 会误落到盘符根下；POSIX 上靠下面的 repo 前缀判断即可，
    // 不能先按 /tmp 前缀放行，否则 repo 本身在 /tmp 下时守卫对绝对路径失效
    if (/^\/(dev|tmp|proc|sys)(\/|$)/.test(lower)) return "ignore";
    n = n.replace(/^\/([a-zA-Z])\//, "$1:/"); // MSYS 风格 /d/foo
  }
  const isAbs = /^[a-zA-Z]:\//.test(n) || n.startsWith("/");
  const resolved = (isAbs ? path.resolve(n) : path.resolve(root, n)).replace(/\\/g, "/").toLowerCase();
  const rootN = path.resolve(root).replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "") + "/";
  if (!resolved.startsWith(rootN)) return "ignore";
  const rel = resolved.slice(rootN.length);
  if (DOCS_RE.test(rel)) return docKind(rel);
  return isNote(rel) ? "note" : "code";
}

function judge(phase, kind, target) {
  if (phase === "execute" && kind === "planning") {
    return `[phase-guard] 当前处于 Execute 阶段，禁止修改 step 文件、OVERVIEW、前置提示文件（docs/planning/ 下除 ARCHITECTURE.md 之外的文件）与流程自带的两份规则 .claude/rules/planning-docs.md、review-precedents.md（目标：${target}）。Plan 要改的按「大偏离」；留给后面 step 的事写进 commit 正文「遗留」，由主会话收尾时记。.claude/rules/ 下项目自己的规范与局部规则、ARCHITECTURE.md 与功能目录下的 CLAUDE.md 域笔记不受此限。`;
  }
  if (DOCS_ONLY[phase] && kind === "code") {
    const hint = phase === "compress" ? "代码注释里还没有的「为什么」先留在该功能的域笔记。" : "";
    return `[phase-guard] 当前处于 ${DOCS_ONLY[phase]} 阶段，只允许修改 docs/planning/、.claude/rules/ 下的文档与功能目录下的 CLAUDE.md 域笔记，不允许改动代码或其他文件（目标：${target}）。${hint}`;
  }
  return null;
}

// ---------- 命令解析 ----------
/** 反斜杠续行合并；heredoc 只保留首行（重定向目标在首行），正文跳过 */
function stripHeredocs(command) {
  const lines = command.replace(/\\\r?\n/g, " ").split(/\r?\n/);
  const out = [];
  let delim = null;
  for (const line of lines) {
    if (delim !== null) {
      if (line.trim() === delim) delim = null;
      continue;
    }
    out.push(line);
    const m = line.match(/<<-?\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z_][A-Za-z0-9_]*))/);
    if (m) delim = m[1] || m[2] || m[3];
  }
  return out.join("\n");
}

/** 按空白切 token，保留引号；; | || && 换行 → SEP；重定向符独立成 token。
 *  escapes：bash 里反斜杠是转义符；PowerShell 里是路径分隔符，不转义 */
function tokenize(text, escapes = true) {
  const out = [];
  let cur = "";
  let has = false;
  let quote = null;
  const flush = () => {
    if (has) out.push(cur);
    cur = "";
    has = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (quote) {
      // 双引号里的 \" 是转义的引号，不结束这一段：commit 说明里带引号又带 > 的不该被当成重定向
      if (escapes && quote === '"' && c === "\\" && n !== undefined) {
        cur += c + n;
        i++;
        continue;
      }
      cur += c;
      if (c === quote) quote = null;
      continue;
    }
    if (escapes && c === "\\" && n !== undefined) {
      cur += n;
      has = true;
      i++;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      cur += c;
      has = true;
      continue;
    }
    if (c === "\n" || c === ";") {
      flush();
      out.push(SEP);
      continue;
    }
    if (c === "|") {
      flush();
      out.push(SEP);
      if (n === "|") i++;
      continue;
    }
    if (c === "&" && n === "&") {
      flush();
      out.push(SEP);
      i++;
      continue;
    }
    if (c === ">" || c === "<") {
      let op = "";
      if (/^\d+$/.test(cur) || cur === "&") {
        op = cur;
        cur = "";
        has = false;
      } else {
        flush();
      }
      op += c;
      while (text[i + 1] === c) {
        op += c;
        i++;
      }
      if (c === ">" && text[i + 1] === "&") {
        op += "&";
        i++;
        while (/\d/.test(text[i + 1] || "")) op += text[++i];
      } else if (c === ">" && text[i + 1] === "|") {
        op += "|";
        i++;
      }
      out.push(op);
      continue;
    }
    if (/\s/.test(c)) {
      flush();
      continue;
    }
    cur += c;
    has = true;
  }
  flush();
  return out;
}

function splitSegments(tokens) {
  const segs = [[]];
  for (const t of tokens) {
    if (t === SEP) segs.push([]);
    else segs[segs.length - 1].push(t);
  }
  return segs.filter((s) => s.length);
}

/** 取出重定向目标，返回其余参数 */
function extractRedirects(seg, targets) {
  const args = [];
  for (let i = 0; i < seg.length; i++) {
    const tok = seg[i];
    if (FDDUP.test(tok)) continue;
    if (REDIR.test(tok)) {
      if (seg[i + 1] !== undefined) {
        targets.push(seg[i + 1]);
        i++;
      }
      continue;
    }
    if (INPUT.test(tok)) {
      i++;
      continue;
    }
    args.push(tok);
  }
  return args;
}

function bashSegmentTargets(seg) {
  const targets = [];
  const args = extractRedirects(seg, targets);
  while (args.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(args[0]) || WRAPPERS.has(args[0]))) args.shift();
  if (!args.length) return targets;
  const cmd = path.posix.basename(unq(args[0]).replace(/\\/g, "/")).toLowerCase();
  const rest = args.slice(1);
  const nonOpt = rest.filter((a) => !a.startsWith("-"));
  switch (cmd) {
    case "tee":
      targets.push(...nonOpt);
      break;
    case "sed": {
      const inPlace =
        rest.some((a) => /^-[a-zA-Z]*i/.test(a) && !a.startsWith("--")) ||
        rest.some((a) => a.startsWith("--in-place"));
      if (!inPlace) break;
      const scriptOpt = rest.some((a) => /^-(?!i)[a-zA-Z]*[ef]$/.test(a) || /^--(expression|file)/.test(a));
      let files = nonOpt;
      if (!scriptOpt) files = unq(files[0] || "x") === "" ? files.slice(2) : files.slice(1); // 跳过脚本（macOS 的 -i '' 也跳）
      targets.push(...files);
      break;
    }
    case "mv": // 源被移走、目标被写入：都算改动
      targets.push(...nonOpt);
      break;
    case "cp":
    case "rsync":
    case "install":
    case "ln":
      if (nonOpt.length >= 2) targets.push(nonOpt[nonOpt.length - 1]);
      break;
    case "rm":
    case "rmdir":
    case "unlink":
    case "touch":
    case "mkdir":
    case "truncate":
    case "shred":
      targets.push(...nonOpt);
      break;
    case "dd":
      targets.push(...rest.filter((a) => a.startsWith("of=")).map((a) => a.slice(3)));
      break;
    case "git": {
      // restore / checkout -- / clean 只回到已提交状态，不算写入（audit 提示回滚时要能用）
      const sub = nonOpt[0];
      if (sub === "rm" || sub === "mv") targets.push(...nonOpt.slice(1));
      break;
    }
    default:
      break;
  }
  return targets;
}

function bashTargets(command) {
  const targets = [];
  for (const seg of splitSegments(tokenize(stripHeredocs(command)))) targets.push(...bashSegmentTargets(seg));
  return targets;
}

const looksLikePath = (t) => {
  const u = unq(t);
  return /[\\/]/.test(u) || /\.[A-Za-z0-9]{1,8}$/.test(u);
};

function psSegmentTargets(seg) {
  const targets = [];
  const args = extractRedirects(seg, targets);
  if (!args.length) return targets;
  const cmd = unq(args[0]).toLowerCase();
  if (!PS_WRITE.has(cmd)) return targets;
  const rest = args.slice(1);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith("-")) {
      if (PS_PATH_PARAM.test(a)) {
        if (rest[i + 1] !== undefined) {
          targets.push(rest[i + 1]);
          i++;
        }
      } else if (!PS_SWITCH.test(a) && rest[i + 1] !== undefined && !rest[i + 1].startsWith("-")) {
        i++; // 带值参数（-Value / -Encoding / -ItemType …）：跳过其值
      }
      continue;
    }
    if (looksLikePath(a)) targets.push(a);
  }
  return targets;
}

function psTargets(command) {
  // here-string 正文（@'…'@ / @"…"@）不当命令解析
  const stripped = command.replace(/@'[\s\S]*?\n'@/g, "''").replace(/@"[\s\S]*?\n"@/g, '""');
  const targets = [];
  for (const seg of splitSegments(tokenize(stripped, false))) targets.push(...psSegmentTargets(seg));
  return targets;
}

// ---------- 入口 ----------
let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const phase = readPhase(root);
  if (!phase) process.exit(0); // 无标记 → 不限制

  const input = data.tool_input || {};
  const tool = data.tool_name || "";
  let targets = [];
  let how = "";

  if (tool === "Bash" || tool === "PowerShell") {
    if (typeof input.command !== "string") process.exit(0);
    targets = tool === "Bash" ? bashTargets(input.command) : psTargets(input.command);
    how = `${tool} 命令：${input.command.replace(/\s+/g, " ").slice(0, 160)}`;
  } else {
    const filePath = input.file_path || input.notebook_path;
    if (!filePath) process.exit(0);
    targets = [filePath];
    how = `${tool} ${filePath}`;
  }

  for (const t of targets) {
    const msg = judge(phase, classify(t, root), unq(t));
    if (msg) {
      console.error(
        `${msg}\n（${how}）\n不要换用其他写法绕过阶段边界。阶段标记可能是这个工作树里别的会话的：确认是已结束会话留下的残留（拿不准问用户）之后，才手动清除：rm .claude/workflow-phase`
      );
      process.exit(2);
    }
  }
  process.exit(0);
});
