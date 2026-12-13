# {项目名}

<!-- bootstrap：替换 {项目名}，其余章节保持不动。项目定位写在 ARCHITECTURE「概述」，这里不重复 -->

## 沟通风格

语言与通用沟通风格在 `~/.claude/CLAUDE.md`。本流程的 ARCHITECTURE、step 文件、域笔记与 commit 正文写给后续 session 的 Claude，保持技术精确，不改成大白话。

阶段汇报按下面的顺序，已定的在上、要用户处理的在下，没内容的段不写；各阶段用哪些段见各 skill：

1. 一句话结论，写明有几件事等用户处理
2. 用户现在能做什么、和之前哪里不同
3. ✅ 验收结果
4. ⚠️ 风险与遗留
5. 👀 需要用户亲自看。某个决定会改变要看的东西时，这项等决定落实后再发
6. ❓ 需要用户决定，每项给推荐和对用户的影响。用 AskUserQuestion 时它就是这一段，正文写到上一段为止
7. 👉 下一步

中途停下问用户时：卡在哪 → 情况 → ❓ → 👉。标记只用上面五个加 ❌（没做成），含义固定，只放在状态与行动行上，不加在每个标题前。

## 文档

| 文件 | 内容 | 谁读 |
|---|---|---|
| `docs/planning/OVERVIEW.md` | 已有功能、路线图、待决 | plan 读本 step 的条目，roadmap，总会话；各阶段照它向用户汇报 |
| `docs/planning/ARCHITECTURE.md` | 概念、约束、目录惯例、系统地图、架构规则 | 每个 session 启动时自动导入，见本文件末尾 |
| `docs/planning/STEPS/NN-slug.md` | 每 step 一个文件：决议、Plan | 当前 step 使用，合并后是存档 |
| `docs/planning/MILESTONES/MM-slug.md` | 前置提示：之前的 step 留给这个 milestone 后面的事，每个 milestone 一份 | plan 读「整个 milestone」与本 step 两节，roadmap；milestone 完成后删除 |
| 功能目录下的 `CLAUDE.md` | 域笔记：该功能放不进代码的知识 | 读到该功能的代码时自动加载 |
| `.claude/rules/*.md` | 按层的代码规范；只约束几个功能的架构规则 | 读到对应文件时自动加载 |
| `docs/brief/PRODUCT.md`、`TECH.md`（有的话） | 项目启动前备好的产品说明与技术方案 | bootstrap 用一次，之后不读也不更新 |
| `docs/design-reference/`（有的话） | 设计稿：样式数值、组件、页面稿与页面对照表 | bootstrap；做界面的 plan / execute 读，execute 新增公用组件时更新组件库 |

知识先放进代码：类型、命名、测试和必要的注释，规则见各层 rules 的「注释与测试」；以后写这类代码要守的规矩，测试或 lint 拦得住的写成检查，不写文字。放不进代码的才写文档，文档只写当前状态，历史交给 git。写入规则与信息去处见 `.claude/rules/planning-docs.md`，读写这些文件时自动加载。找功能先看末尾导入的「系统地图」，再进对应目录；除 ARCHITECTURE 外，hotfix 与普通会话不预读 planning 文档。

## 记忆分工

项目事实只进上面的文档：它们进 git、团队可见、由各阶段维护。auto memory 只存个人偏好与本机环境怪癖，不存决定、契约、进度；两者冲突以文档为准。

## 工作流程

项目启动跑一次 `/bootstrap`，之后每个 step 走 **Plan → Execute**，都从 plan 开始；小改动走 hotfix，路线图变化走 roadmap。收到触发语必须调用对应 skill 按其步骤执行，不要直接开工。自然语言（`plan step 3`）与斜杠形式等价，触发语后的补充说明是该阶段的特殊关注点。不在任何阶段中时，用户要改代码或提新需求却没给触发语，同样不直接开工：按 hotfix 的适用判据判断，小改动提议走 `/hotfix`，新需求、砍功能、拆 milestone、调顺序提议走 `/roadmap`，其余提议开正式 step；`docs/planning/` 还是骨架（尚未 bootstrap）时，提议先跑 `/bootstrap`。

| 触发 | 做什么 |
|---|---|
| `/bootstrap` | 项目启动（仅一次）：读用户给的简介与事先备好的 `docs/brief/`、`docs/design-reference/`（缺的补问），实例化文档、rules、CI 与 Step 0 plan。用完后用户说「删掉 bootstrap」时按它末尾一节删 |
| `/plan-step N` | 先读代码、写完 step 文件的 Plan 节，再把要用户定的事一次问完、写进决议，没有要问的直接定稿、不等确认；路线图写明要先讨论的 step 先问再写。含路线图对齐闸门。上一个 step 审查做完、还没合并时可以提前 plan（在另一份代码副本里），合并后由 execute 开头定稿 |
| `/execute-step N` | 按 step 文件写代码，功能与行为不超出 Plan、代码怎么组织由 Claude 定：主会话把各段依次交给子会话（分了段的 step，每段提交前先做一次测试检查；放不进代码的知识由写代码的段随代码写进域笔记、规范与 ARCHITECTURE），写完把审查交给子会话（范围审查与测试检查 → 修 → 代码审查 → 修 → 对这批修改再审一轮 → 修 → 需要时安全审查 → 修 → 核对这个 step 写的文档；原先要问用户的小事按推荐定、验收时列出），之后 push 跑 CI，通过后请用户验收；用户要改的主会话当场改，对这批修改再审一轮、重跑 CI；当场改不了的大改动，大体能用的排成后面的 step，整体偏离太大的回滚（不合并，分支留底，重新 plan）；验收通过后主会话自己收尾：从路线图删掉这个 step、把留给后面 step 的事记进前置提示与待决，CI 通过后建 PR 并合并；这个 step 改过的文档里有超过报警线的，合并后交给子会话压缩。`/execute-step N Pk`、`/execute-step N review` 单独跑一段、审查。交给子会话用的是 T3 Code 的工具，会话里没有时由用户新开会话跑这几句 |
| `/compress-docs` | 压缩文档：超过报警线的 ARCHITECTURE、域笔记、规范与前置提示文件按 planning-docs「压缩」删、并、挪、拆，再派只读 subagent 核对。只改文档；execute 主会话把 step 改过又超线的几份在合并后交给子会话，用户手动跑、不点名文件时压整个项目里超线的 |
| `/hotfix <描述>` | 小改动快速通道，判据见 skill |
| `/advance` | 总会话（可选，要在 T3 Code 里用）：按路线图把下一个 step 的 plan、execute 各开成一个会话，做完接着开下一个；当前 step 等验收时提前开下一个 step 的 plan。哪个会话在等用户，就告诉用户去那个会话说。只排工，不碰代码、不切分支。不用它时照旧自己开会话跑各阶段 |
| `/roadmap <描述>` | 新需求 / 砍功能 / 拆 milestone / 拆合 step / 调顺序 / 中途插入 step（编号如 10a）。拆出 step 时问清用户已定的事、明确不做的事、要不要先讨论 |

Execute 的权威输入是 step 文件，不是对话：plan 时用户的回答须回写 step 文件，execute 的收尾以 commit 正文为准。plan 与 execute 之间开新会话或 `/clear`（小 step 可以同会话连跑）。resume 或 compact 后按 SessionStart 的提示重新调用当前阶段的 skill；新会话接着做未完成的阶段（如隔天继续回答 plan 的问题）同样先重新调用该阶段的 skill，它的「续接」说明会从中断处接上。bootstrap 不设阶段标记，execute 主会话在等用户验收、等 CI、收尾时工作树也没有标记，这两种情况 resume 或 compact 后没有提示，同样自己重新调用当前的 skill（execute 主会话是 `/execute-step N`）。总会话没有阶段标记，SessionStart 凭 `.claude/advance.json` 里记的会话编号认出它，提示重新调用 `/advance`。

## 模型与档位

各阶段用哪个模型、哪一档 effort。交出子会话的一方照这张表指定，用户自己开会话时也照它选。这张表只由用户改。

| 阶段 | 模型 | 档位 |
|---|---|---|
| plan（含定稿） | Claude Fable 5.2（`claude-fable-5-2`） | `xhigh` |
| execute 主会话（含验收时的修改） | Claude Opus 5.5（`claude-opus-5-5`） | `high` |
| 写代码的各段 | Claude Opus 5.5 | `high` |
| 审查 | Claude Opus 5.5 | `xhigh` |
| 压缩文档 | Claude Opus 5.5 | `high` |
| 总会话（`/advance`） | Claude Opus 5.5 | `high` |

`/code-review` 的档位是那个命令自己的参数，默认 `xhigh`，见 execute-step，和这张表是两回事。写代码降到 `high` 之后，拿审查查出的条数、CI 失败的次数、验收时用户要求改的次数和以前比；变差了先把写代码调回 `xhigh`。

## 阶段纪律（hooks 强制）

阶段 skill 把阶段名写入 `.claude/workflow-phase`。Plan / Roadmap / 压缩文档只允许写 `docs/planning/` 与 `.claude/rules/`；Execute 的段与审查可以随代码改 `.claude/rules/` 下的规范、局部规则与 `docs/planning/ARCHITECTURE.md`，禁止写 step 文件、OVERVIEW、前置提示文件与流程自带的两份规则（`.claude/rules/planning-docs.md`、`review-precedents.md`）（路线图与前置提示由主会话在收尾时、没有标记的情况下记）。功能目录下的 CLAUDE.md 域笔记各阶段都可写；总会话的状态文件 `.claude/advance.json` 不受阶段限制。**被 hook 拦下即越界，不要换写法（`python -c`、`node -e` 等）绕过。** 新会话开头不清标记：同一工作树里可能有别的会话（如 execute 交出的子会话）正在用它，要并行做别的事在另一份代码副本（git worktree）里开会话；确认是已结束会话留下的残留、又误拦时才手动 `rm .claude/workflow-phase`。

## Git 约定

- 每个 step 一个分支 `feat/step-NN-<slug>`（NN 补零到两位；中途插入的 step 带字母后缀，如 `feat/step-10a-<slug>`、`Step 10a Plan: …`），plan 开始时 `git fetch origin` 后从 `origin/main` 创建；上一个 step 有 `Step N Execute: review fixes（代码审查）` 的 commit（代码写完并审查过）、PR 还没 merge 时，可以在另一份代码副本里从它的本地分支创建、提前 plan，标题带（待定稿）先 commit，merge 后补进上一个 step 后来的改动再定稿；execute 只在上一个 step merge 后开始；execute 审查后合入最新 `origin/main` 再 push，CI 在 step 分支上跑，通过后用户验收；验收通过后收尾时再合一次，CI 通过后建 PR 合回 main，merge 后可选打 tag `step-NN`；验收时回滚的 step，分支改名为 `attempt/step-NN-<slug>` 留底，不合并
- 比较与同步一律以 `origin/main` 为基准：PR 在 GitHub 上 merge 后本地 main 不会自动更新
- **自动合并**：已许可。CI 通过的 PR 由 Claude 用 `gh pr merge --merge` 合并，不等用户点；用户已经验收过的才会走到这一步。删掉这一行，就改回每个 PR 由用户自己合并
- 阶段 commit：`Step N Plan|Execute: <标题>`，execute 的各段加 `（Pk）`，不分段的是 `（P1）`；execute 正文固定四段：偏离 / 临场决策 / 遗留 / 验收。收尾时记路线图与前置提示的那个 commit 是 `Step N Close: <标题>`，每个 step 一个：各处凭 `origin/main` 上有没有它判断这个 step 合并了没有
- PR 正文：写给核对合并的人，用产品语言，分段与「沟通风格」的汇报顺序一致，各段一两行，没有内容的段不写，不重复 commit 清单：一句话结论（合并后用户能做什么）；用户能看到什么不同；和计划不一样的地方；✅ 验收（测试通过数、用户亲自看过的项）；⚠️ 合并风险与遗留（能否直接撤回、可能受影响的功能、遗留去了哪个 step）
- 其他：`Bootstrap: …`、`Hotfix: …`、`Roadmap: …`、`Workflow: …`（改流程与说明文件本身：`.claude/` 下的 skills、hooks、rules 与本文件，以及整理 planning 文档与域笔记），默认直接在 main：提交前快进到 `origin/main`，提交后 push（main 受保护则分支 + PR）。改了路线图的 commit，正文写原因
- 还没有 origin 时：跳过同步、push、等 CI 与建 PR，各 skill 里的 `origin/main` 换成本地 `main`；execute 收尾时在本地把分支 merge 进 main（没有上面「自动合并」那一行时先经用户确认）

## 项目架构（自动导入）

@docs/planning/ARCHITECTURE.md
