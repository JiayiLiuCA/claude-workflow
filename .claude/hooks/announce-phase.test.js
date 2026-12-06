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
const run = (...args) => {
  const r = spawnSync(process.execPath, [ANNOUNCE, ...args], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
  });
  return { status: r.status, out: r.stdout };
};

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

fs.rmSync(root, { recursive: true, force: true });
console.log(`\n${total - failed}/${total} passed`);
process.exit(failed ? 1 : 0);
