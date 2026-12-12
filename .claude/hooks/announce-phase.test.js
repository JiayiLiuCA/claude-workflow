#!/usr/bin/env node
/**
 * announce-phase.test.js — announce-phase.js 的自测。改动 announce 后必跑。
 * 用法：node .claude/hooks/announce-phase.test.js
 * 在系统临时目录造一个工作树，断言两种调用方式的输出，以及新会话不清除别的会话的阶段标记。
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ANNOUNCE = path.join(__dirname, "announce-phase.js");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "announce-phase-test-"));
const marker = path.join(root, ".claude", "workflow-phase");
fs.mkdirSync(path.dirname(marker), { recursive: true });

const setMarker = (v) => (v === null ? fs.rmSync(marker, { force: true }) : fs.writeFileSync(marker, v));
// 本机在 T3 Code 里跑自测时环境里有 T3CODE_THREAD_ID：先去掉，要用的用例自己给
const baseEnv = { ...process.env, CLAUDE_PROJECT_DIR: root };
delete baseEnv.T3CODE_THREAD_ID;
const runEnv = (env, ...args) => {
  const r = spawnSync(process.execPath, [ANNOUNCE, ...args], {
    env: { ...baseEnv, ...env },
    encoding: "utf8",
  });
  return { status: r.status, out: r.stdout };
};
const run = (...args) => runEnv({}, ...args);
const advance = path.join(root, ".claude", "advance.json");

let failed = 0;
let total = 0;
const check = (name, ok) => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
};

setMarker(null);
let r = run("new");
check("没有标记：新会话不输出", r.status === 0 && r.out === "");
r = run();
check("没有标记：续接不输出", r.status === 0 && r.out === "");

setMarker("execute");
r = run("new");
check("新会话：保留别的会话的标记", fs.readFileSync(marker, "utf8") === "execute");
check("新会话：播报阶段且说明不清除", r.status === 0 && r.out.includes("Execute") && r.out.includes("不清它"));
check("新会话：不让本会话重新调用阶段 skill", !r.out.includes("重新调用 /execute-step"));
check("新会话：交出的子会话照 skill 接着做，不停下问", r.out.includes("交出的子会话") && r.out.includes("照 skill 写入自己的标记"));

r = run();
check("续接：提示重新调用阶段 skill", r.out.includes("重新调用 /execute-step") && r.out.includes("不清标记"));
check("续接：保留标记", fs.readFileSync(marker, "utf8") === "execute");
check("续接 execute：等审查子会话的主会话也对得上号", r.out.includes("某一段或审查"));

setMarker("close");
r = run();
check("续接 close：等收尾的 execute 主会话不调用 /close-step", r.out.includes("不调用 /close-step"));

setMarker("plan");
r = run();
check("续接 plan：等定稿的 execute 主会话不调用 /plan-step", r.out.includes("不调用 /plan-step") && r.out.includes("重新调用 /execute-step"));

setMarker("plan\r\n");
r = run("new");
check("新会话：容错换行与大小写", r.out.includes("Plan"));

setMarker("bogus");
r = run("new");
check("不认识的标记：不输出", r.status === 0 && r.out === "");

// 总会话（/advance）
fs.writeFileSync(advance, JSON.stringify({ orchestrator: "t-1", threads: [] }));
setMarker(null);
r = runEnv({ T3CODE_THREAD_ID: "t-1" });
check("总会话续接、没有标记：提示重新调用 /advance", r.status === 0 && r.out.includes("重新调用 /advance"));
r = runEnv({ T3CODE_THREAD_ID: "t-1" }, "new");
check("总会话清空前文：同样提示重新调用 /advance", r.out.includes("重新调用 /advance"));
r = runEnv({ T3CODE_THREAD_ID: "t-2" });
check("别的会话、没有标记：不输出", r.status === 0 && r.out === "");
setMarker("execute");
r = runEnv({ T3CODE_THREAD_ID: "t-1" });
check("总会话续接、有 step 的标记：只提示 /advance，不让它调用阶段 skill", r.out.includes("重新调用 /advance") && !r.out.includes("重新调用 /execute-step"));
check("总会话续接：保留 step 会话的标记", fs.readFileSync(marker, "utf8") === "execute");
r = runEnv({ T3CODE_THREAD_ID: "t-2" });
check("step 会话续接：照常提示阶段 skill，不提 /advance", r.out.includes("重新调用 /execute-step") && !r.out.includes("/advance"));
r = run();
check("没有会话编号的续接：两句都给", r.out.includes("本会话是总会话") && r.out.includes("重新调用 /execute-step"));
r = run("new");
check("没有会话编号的新会话：不提 /advance", !r.out.includes("/advance"));
fs.writeFileSync(advance, JSON.stringify({ orchestrator: "t-9", retired: ["t-1"], threads: [] }));
r = runEnv({ T3CODE_THREAD_ID: "t-1" });
check("被接替的总会话续接：提示把消息转给现在的总会话，不让它调用阶段 skill", r.out.includes("已被接替") && !r.out.includes("重新调用 /execute-step") && !r.out.includes("重新调用 /advance"));
r = runEnv({ T3CODE_THREAD_ID: "t-9" });
check("接替之后：新的总会话被认出来", r.out.includes("重新调用 /advance"));
// merged 只在总会话压缩或清空前文后归零
const readMerged = () => JSON.parse(fs.readFileSync(advance, "utf8")).merged;
fs.writeFileSync(advance, JSON.stringify({ orchestrator: "t-1", merged: 6, threads: [{ step: "12" }] }));
r = runEnv({ T3CODE_THREAD_ID: "t-1" });
check("总会话被唤起（resume）：merged 不动", readMerged() === 6 && !r.out.includes("已归零"));
r = runEnv({ T3CODE_THREAD_ID: "t-2" }, "compact");
check("别的会话压缩：merged 不动", readMerged() === 6);
r = runEnv({ T3CODE_THREAD_ID: "t-1" }, "compact");
check("总会话压缩：merged 归零，别的字段照留", readMerged() === 0 && r.out.includes("已归零") && r.out.includes("重新调用 /advance") && JSON.parse(fs.readFileSync(advance, "utf8")).threads.length === 1);
fs.writeFileSync(advance, JSON.stringify({ orchestrator: "t-1", merged: 3, threads: [] }));
r = runEnv({ T3CODE_THREAD_ID: "t-1" }, "new");
check("总会话清空前文：merged 归零", readMerged() === 0);
fs.writeFileSync(advance, "{not json");
r = runEnv({ T3CODE_THREAD_ID: "t-1" });
check("状态文件坏了：照常按标记播报", r.status === 0 && r.out.includes("重新调用 /execute-step"));
fs.rmSync(advance);

fs.rmSync(root, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
