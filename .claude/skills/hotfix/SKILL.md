---
name: hotfix
description: 小改动快速通道：typo / 一行修复 / 依赖 bump / 文档小修，不走 plan / execute / close 循环。触及接口契约 / DB schema / 新依赖时必须升级为正式 step。
when_to_use: 用户输入 "hotfix <描述>" 或 /hotfix <描述> 时执行。
argument-hint: "<改动描述>"
---

你现在处于 Hotfix 快速通道。本次改动描述：`$ARGUMENTS`（为空则以用户触发语为准）。目标：以最小仪式完成一个小改动，同时不让文档与代码脱节。除自动加载的 ARCHITECTURE 外不预读 planning 文档，用系统地图定位功能目录。

# 适用判据（先自检，不满足则停）

全部满足才可走本通道：

1. 改动小而局部（量级参考：≤3 个文件、≤50 行）
2. 不改 API 契约、不改 DB schema、不新增依赖、不改架构规则
3. 不属于任何进行中 step 的范围（属于的话应在该 step 内做）

任何一条不满足：停下，告诉用户这需要走正式 step（`/plan-step N`）并说明理由。

# 流程

1. **同步 main**：工作树有阶段标记（`.claude/workflow-phase` 存在）、又不是本会话自己写的时，这个文件夹多半正被别的会话用着（如 execute 交出的子会话）：停下，请用户确认它已结束，或到另一份代码副本（git worktree）里跑同一句。当前分支有未提交工作时先停下向用户确认（stash 或先完成）。`git fetch origin` 后切到 main，`git merge --ff-only origin/main`，快进失败停下问用户。main 受保护或用户要求时，改为从 origin/main 建 `fix/<slug>` 分支走 PR。无 origin 时跳过同步，直接在本地 main 上改。
2. **改动**：修 bug 先写复现测试，确认它以该 bug 的症状失败，再修到通过。其他改到的行为没有测试覆盖的，能在量级内补就补。写不出测试的自己实测并说明方式。最后跑受影响的测试 / 类型检查。
3. **文档**：改动让某句文档不再成立时，在同一 commit 里改掉那句。通常是该功能的域笔记（改了 edge case 行为），少数是 OVERVIEW「已有功能」（用户可见的能力变了）。否则不动文档，commit message 就是记录。
4. **commit**：`Hotfix: <描述>`；直接推 main（无 origin 不推）。走 PR 时（见第 1 步）推 `fix/<slug>` 分支：`git push -u origin HEAD`。
5. **等 CI**：这次 commit 改到会触发 CI 的路径（`docs/planning/`、`.claude/` 与各级 CLAUDE.md 之外的文件）时，推完后台运行 `bash scripts/ci-wait.sh`（Bash 的 `run_in_background`，`timeout` 3600000），等它退出，不轮询：0 通过；1 没过，按输出的失败日志修，commit（`Hotfix: <描述>（CI fixes）`）、push、重做本条，同一处修过一次仍不过告诉用户；2 或超时把脚本打印的原因告诉用户（多半是没推上去，或 CI 在排队、没有可用的 runner）。只改文档的、无 origin 的不等。
6. **建 PR 并合并**（走 PR 时）：CI 通过后（只改文档的不用等）创建，标题同 commit，正文按 `.claude/skills/close-step/SKILL.md` 第七步的 PR 格式，各段一两行：一句话结论、用户能看到什么不同、✅ 验收（怎么验证的）、⚠️ 合并风险。根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时接着执行 `gh pr merge --merge`；没有时把 PR 地址告诉用户，等用户合并。
7. **切回**：第 1 步从 step 分支切过来的，上面几条做完切回该分支。
8. **汇报**：一行 `✅ <改了什么，用户能感知的变化>：<怎么验证的>`。有遗留或要用户处理的事，才按 CLAUDE.md「沟通风格」的汇报顺序往下加段。

# 禁止事项

- 不顺手做描述之外的任何改动：发现别的问题只报告，不修
- 不把多个不相关小修打包成一个 hotfix：一事一个
- 本通道不设阶段标记（hook 不限制写入范围），纪律全靠上述判据自律
