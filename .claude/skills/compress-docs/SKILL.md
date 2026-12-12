---
name: compress-docs
description: 压缩文档：ARCHITECTURE、域笔记、`.claude/rules/` 下的规范与局部规则、前置提示文件超过报警线，或读写单个文件带进的文档太多时，按 planning-docs「压缩」删、并、挪、拆，再派只读 subagent 核对。只改文档，不改代码；在 step 合并之后单独做，不卡 step 的合并。
when_to_use: execute 主会话在 step 合并后量出文档超线时交给子会话（task 为 "compress docs"）；用户输入 "compress docs"、"压缩文档" 或 /compress-docs 时同样执行。
argument-hint: "[只压哪几份文件；不写就压全部超线的]"
---

你现在在压缩文档。目标：让每个会话自动读进的文档回到报警线以内，仍在生效的约束一条不丢。只改文档，不写代码。判据、允许的操作与报警线都在 `.claude/rules/planning-docs.md`「压缩」，本 skill 只管顺序。

**参数**：`$ARGUMENTS` 去掉「本任务按 skill 在压缩后派只读 subagent 核对」一行（execute 主会话交出时给的派 subagent 授权）后，是点名要压的文件：execute 主会话交出时给的是那个 step 改过、又超线的几份。为空（用户手动跑、没点名）则压整个项目里全部超线的。
**续接**（resume / compact 后或新会话接着做时重新调用）：先看 `git status` 与 `git diff --stat` 判断哪些文档已改，scratchpad 里有没有存下的改前版本，跳过已完成的步骤，不重复 commit。
**停下**：只在下文写明停下的地方停，其余自己定、不问用户。被 execute 主会话交出时，停下的原因写成最后一条消息后结束本轮，不用 AskUserQuestion。

# 第零步：阶段标记与分支

1. 工作树已有阶段标记（`.claude/workflow-phase` 存在）、又不是本会话自己写的时，这个文件夹多半正被别的会话用着：停下，请用户确认它已结束，或到另一份代码副本（git worktree）里跑同一句。否则用 Bash 执行 `printf 'compress' > "$(git rev-parse --show-toplevel)/.claude/workflow-phase"`（此后 hook 只允许写文档）
2. 压缩在 main 上做。当前分支有未提交的修改：停下问用户。当前在 step 分支、它还没合入 origin/main（`git fetch origin` 后 `git merge-base --is-ancestor HEAD origin/main` 不成立）：停下，告诉用户等这个 step 合并后再压（现在压，会和它分支上的文档改动冲突）。否则 `git fetch origin` 后切到 main，`git merge --ff-only origin/main`，快进失败停下问用户。main 受保护时改为从 `origin/main` 建 `docs/compress-<日期>` 分支。无 origin 跳过同步，在本地 main 上做

# 第一步：量

1. 跑 `node scripts/doc-load.cjs --all`，记下改前的数
2. 点名了文件的只做那几份：逐份 `wc -m` 对照 planning-docs「压缩」开头的报警线；其中有 `paths` 的 rule 另看它是不是匹配不到文件、写成了裸目录、比内容适用范围宽（单个文件带进的文档太多时，交出方会点到这类文件）
3. 没点名的做整个项目：超线的 ARCHITECTURE、域笔记、`.claude/rules/` 下的文件、前置提示文件；带进最多的那个文件超过单个文件的线时它带进的几份；`paths` 匹配不到任何文件、写成裸目录的 rule
4. 没有要处理的：清除阶段标记（同第四步第 3 条），最后一条消息写「没有要压缩的文档」，结束

# 第二步：压缩

1. 要改的每一份先存一份改前的到 scratchpad，第三步核对用
2. 逐份按 planning-docs「压缩」做。一份文档整份过一遍，不是刚到线下就停：下一个 step 加一两条不该又超
3. 留下的约束对它引用的代码位置 Grep 定点核对，以代码为准

# 第三步：核对

1. 派一个不带本会话上下文的只读 subagent，给它改前版本的路径与本次全部改动（`git diff`），对照 planning-docs「压缩」逐条核对：挪走的在去处找得到，删掉的符合判据，留下的意思没被改弱，局部规则的 `paths` 覆盖所列功能。等它返回，等的时候不结束本轮
2. 不符合的补回，再核对一遍
3. 再跑一次 `node scripts/doc-load.cjs --all`，记下前后的数

# 第四步：提交

1. commit：`Workflow: 压缩文档（<哪几份>）`。正文写：每份改前、改后的字符数；删除与合并清单，挪走的写明去处，每条一行原因；核对结论；仍超线的哪一份、超多少、为什么压不动也拆不开
2. 在 main 上的直接 push（无 origin 不推）。`docs/compress-<日期>` 分支 push 后建 PR，正文按根 CLAUDE.md「Git 约定」的 PR 正文；根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时接着执行 `gh pr merge --merge`，没有时把 PR 地址写进最后一条消息
3. 用 Bash 执行 `rm -f "$(git rev-parse --show-toplevel)/.claude/workflow-phase"`
4. 最后一条消息：第一行固定 `✅ 文档已压缩：N 份`，之后每份一行（改前、改后的字符数），⚠️ 仍超线的与原因；能改成自动检查的条目（planning-docs「压缩」）记进了哪个 step 的前置提示
