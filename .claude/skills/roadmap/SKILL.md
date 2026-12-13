---
name: roadmap
description: 路线图变更快速通道：新需求、砍功能、拆 milestone、合并 / 拆分 step、调整顺序。只改 OVERVIEW 的路线图、待决与「不做」，以及 milestone 的前置提示文件，不写代码，不改历史 step 文件。
when_to_use: 用户输入 "roadmap <变更描述>"、"调整路线图" 或 /roadmap <描述> 时执行。
argument-hint: "<变更描述>"
---

你现在处于 Roadmap 变更通道。变更描述：`$ARGUMENTS`（为空则从对话取）。目标：把路线图改到与最新认知一致，原因留在 commit 正文里。
**续接**（resume / compact 后或新会话接着做时重新调用）：先看 `git diff` 里 OVERVIEW 与前置提示文件已改了什么，跳过已完成的步骤，不重复 commit。

# 第零步：阶段标记与分支

1. 工作树已有阶段标记（`.claude/workflow-phase` 存在）、又不是本会话自己写的时，这个文件夹多半正被别的会话用着（如 execute 交出的子会话），覆盖标记会拦住它写代码：停下，请用户确认它已结束，或到另一份代码副本（git worktree）里跑同一句。否则用 Bash 执行 `printf 'roadmap' > "$(git rev-parse --show-toplevel)/.claude/workflow-phase"`（此后 hook 只允许写文档）
2. 选分支：`git branch --show-current` 看进行中的是哪个 step。当前在 step 分支、且变更只涉及该 step，就留在该分支。否则在 main 上改：当前分支有未提交工作先停下问用户；`git fetch origin` 后切到 main，`git merge --ff-only origin/main`，快进失败停下问用户。main 受保护时改为从 `origin/main` 建 `docs/<slug>` 分支。无 origin 跳过同步

# 第一步：读取

1. OVERVIEW 开头的「不做」、「路线图」与「待决」；`ls docs/planning/STEPS/`（做完的 step 不在路线图里，plan 过的 step 都有一份 step 文件，文件名开头就是编号，和路线图一起用来确定最大编号与用过的字母）；受影响 milestone 的前置提示文件（`docs/planning/MILESTONES/` 下，有的话）
2. 受影响的 step 若已有 step 文件，读其 Plan 的「目标」「范围内」

# 第二步：提出变更方案

按 CLAUDE.md「沟通风格」的汇报顺序列出：改哪些 step 的目标 / 范围 / 顺序，新增或删除哪些；对交付节奏的影响；⚠️ 哪些已有 plan 会失效；❓ 涉及取舍的交用户拍板（AskUserQuestion）。新需求与「不做」里的某条冲突时也列为 ❓，说明当初不做的原因；用户决定要做，落笔时从「不做」删掉那条，原因写进 commit 正文。

# 第三步：落笔

- 拆 milestone：拆出所有说得清的 step，其余留在「待拆」（规则见 OVERVIEW「路线图」开头），该 milestone 状态改为「进行中」
- 新需求先归入 milestone（现有的或新增的）：说得清的拆成 step，说不清的进「待拆」
- 拆出或新增 step 时，把只有用户给得出来的三样问清、写下来：用户对它已经定过的事、它明确不做的事（都写进所属 milestone 前置提示文件里这个 step 的小节，标「用户定」与日期）；写 plan 之前要不要先和用户讨论、讨论什么（写进条目的「先讨论」一行，没有不写）。plan 是先写完再问用户的，动笔之前能依据的就是这几样；现在问不清的不硬问，记成「先讨论」
- 已有 step 编号不变，带字母的也一样；调顺序只挪条目在路线图里的位置，挪完核对各 step 的「依赖」都排在它前面，排不开就列为 ❓ 问用户。新增 step 排在最后的，编号接在最大编号之后；要插在已有 step 之间的（多为需求变化后要先做的调整），编号为前面那个数字 step 加下一个没用过的小写字母，如 Step 10 与 Step 11 之间依次为 10a、10b。废弃的 step 直接删除条目，数字与字母都不复用
- 动到的 step 与 milestone，前置提示跟着条目挪：在 milestone 的前置提示文件里做，做法见 planning-docs「OVERVIEW 与前置提示」
- 已 plan 未 execute 的受影响 step，状态改为「需重跑 plan」。plan 过没有用 `node scripts/step-status.cjs <N>` 看：「plan 已定稿」这个状态只写在它自己的分支上，main 的路线图里看不出
- 变更带出的未决问题写进「待决」
- 历史 step 文件不改

# 第四步：收尾

1. commit：`Roadmap: <描述>`，正文写改了什么、为什么，新需求的原话附在正文里
2. 在 main 上的直接 push，下一个 step 从 `origin/main` 建分支才拿得到；`docs/<slug>` 分支 push 后建 PR，正文按根 CLAUDE.md「Git 约定」的 PR 正文，各段一两行：一句话结论、用户能看到什么不同（路线图改了什么、为什么）、⚠️ 合并风险（哪些 plan 要重跑），根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时接着执行 `gh pr merge --merge`，没有时把 PR 地址告诉用户；step 分支上的不单独 push，随该 step 的 PR 合入
3. 用 Bash 执行 `rm -f "$(git rev-parse --show-toplevel)/.claude/workflow-phase"`
4. 第零步从 step 分支切过来的，切回该分支
5. 按 CLAUDE.md「沟通风格」的汇报顺序输出摘要：结论一句；改了什么、影响哪些 step；⚠️ 哪些 plan 需要重跑；👉 建议的下一步
