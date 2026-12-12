---
name: close-step
description: Close 阶段：Step N 审查做完、CI 通过、用户验收通过后，把 execute 的 commit 正文与 Plan「文档影响」写到将来会被读到的地方（系统地图、路线图、前置提示、待决、架构规则、域笔记、已有功能），校验路线图，在 step 文件追加实录，建 PR 并合并。
when_to_use: execute 主会话在用户验收通过后交给子会话（task 为 "close step N"）；用户输入 "close step N"（可附 Execute 之外手动变更的说明）或 /close-step N 时同样执行。
argument-hint: "N [Execute 之外的手动变更说明]"
arguments: [step]
---

你现在处于 **Step {N}** 的 Close 阶段。目标：把本 step 产生的信息写到将来消费它的地方。只改文档，不写代码。信息去处与写作原则见 `.claude/rules/planning-docs.md`。

**参数**：N = `$step`（为空或不是 step 编号则从触发语取。编号是数字，中途插入的 step 带小写字母后缀，如 `10a`；`{NN}` 是补零到两位的编号，字母照留，如 `03`、`10a`）；`$ARGUMENTS` 去掉 N 与「本任务按 skill 在压缩文档后派只读 subagent 核对」一行（execute 主会话交出时给的派 subagent 授权，不是变更）后，是用户在 Execute 之外手动做的变更（如手改配置、手修数据），一并处理。
**续接**（resume / compact 后或新会话接着做时重新调用）：先看 `git status` 与 `git diff --stat` 判断哪些文档已改，跳过已完成的步骤，不重复 commit 或建 PR。
**停下**：只在下文写明停下的地方停，其余自己定、不问用户。停下时把问题或原因写成最后一条消息后结束本轮，不用 AskUserQuestion，不清阶段标记（第一步第 2 条缺 `验收通过` 的那一处除外）；被叫回来接着做时先重写阶段标记。

# 第零步：阶段标记与同步

1. 用 Bash 执行 `printf 'close' > "$(git rev-parse --show-toplevel)/.claude/workflow-phase"`
2. `git fetch origin` 后 `git merge origin/main`。冲突只在文档上的照两边的意思合好后 `git commit`（别人的条目照留，本 step 的照本分支）；碰到代码的先 `git merge --abort`（工作树回到合入之前），再停下，列出冲突文件：收尾不改代码，由 execute 主会话合好后叫回来。然后 `git push -u origin HEAD`（合入带进了代码时，CI 在写文档期间跑）。无 origin 时跳过本条，下文的 `origin/main` 换成本地 `main`

# 第一步：收集输入

只读这三样：

1. step 文件 Plan 节的「目标」「文档影响」「执行分段」：Grep 定位后读该段，不通读
2. Execute commit 正文：`git log --no-merges origin/main..HEAD --format='%h %s%n%b'`；合入 main 时合过冲突的 commit 是 merge commit，这条命令看不到，另跑 `git log --merges --grep='Execute: 合入 main' origin/main..HEAD --format='%h %s%n%b'` 读它的正文。核对各段、`review fixes（代码审查）` 与 `Step {N} Execute: 验收通过` 的 commit 齐全。缺前两样的 execute 未完成，停下。只缺 `验收通过` 的是用户还没验收：清掉阶段标记（`rm -f`，同第七步第 5 条；留着的话 execute 主会话会把它当成在跑的收尾）后停下，最后一条消息写明：回 execute 主会话验收；没有主会话（各阶段是用户自己逐个跑的）而用户已经看过、认可的，回一句「验收过了」，本会话补上这个 commit（`git commit --allow-empty`，正文四段，「验收」写用户在收尾时确认）后接着做
3. `git diff --stat origin/main...HEAD`：动了哪些文件，其中哪些功能目录的 CLAUDE.md 已被 execute 更新

之后只为写入而定点读要改的段落。不通读 diff，不读历史 step 文件。

# 第二步：路由

把 commit 正文（偏离 / 临场决策 / 遗留）、「文档影响」、用户的手动变更说明逐条按「信息去处」分配，列成清单，每条一行：

- 遗留与给后续的提示（前置提示）：写进目标 step 所属 milestone 的前置提示文件（`docs/planning/MILESTONES/` 下，没有就新建；文件名与写法见 planning-docs「OVERVIEW 与前置提示」）里目标 step 的小节；目标还没拆成 step 的，写进它所在 milestone 的「整个 milestone」一节；没有明确目标的进「待决」。还没验收的行为写成「待验收」进「待决」，用产品语言写明预期结果
- 新增的功能目录、功能间依赖的变化：ARCHITECTURE「系统地图」，每个功能一行，写目录、技术职责、依赖。从 `git diff --stat` 看新目录，从 commit 正文看依赖变化
- 仍约束后续工作的决定与知识：涉及多个功能的按 planning-docs「ARCHITECTURE」分全局规则与局部规则，局部规则的正文写进 `.claude/rules/<规则名>.md` 并在 ARCHITECTURE 加索引行；单个功能内的进该功能的域笔记。功能目录的 CLAUDE.md 由 execute 写，这里核对，缺了补
- `paths` 核对：对照 `git diff --stat`，本 step 新增的文件、首次受某条局部规则约束的已有功能的相关文件，要被所受约束的局部规则覆盖；plan 预先加的按实际文件名改，缺的补；所属功能不在索引「约束的功能」里的加上
- 本 step 出过的错（各个 review fixes commit，用户验收时修改的与 CI fixes 的 commit）：同类错误能被 lint / 测试 / hook 拦住（固定写法、禁用的 API、文件放错位置），且出过不止一次、或漏了的后果重（泄露数据、上线后不可用），检查又不会误拦正常写法的，写进下一个 step 的「前置提示」，写明「plan 须纳入：加 <检查>」（下一个 step 还没拆出的，写进「整个 milestone」一节）；其余的只收下一个写这类代码的 session 不知道就会再犯的：写成这类代码的做法与原因，不写这一次的经过与 Step 编号，进对应层的代码规范（整层都要用的进 `.claude/rules/<layer>.md`，只在改某一类文件时才用的进 `<layer>-<主题>.md`，判据见 planning-docs「信息去处」），只涉及单个功能的进该功能的域笔记；只出过一次、换个场景碰不到的不写，commit 正文就是记录
- 各段与 review fixes 的 commit 正文里，测试检查、范围审查的条目被判断不成立的：同一类情形以后还会被报的，写进 `.claude/rules/review-precedents.md` 对应的一节，一条一句（哪类情形不算问题，原因），不写 Step 编号；收不收照那份文件开头的条件，只此一次的不写。新加的条目逐条列进总结
- 本 step 决定了的「待决」项：从「待决」删除，结论已落在上面某处

「文档影响」为「无」、commit 正文的偏离 / 临场决策 / 遗留都是「无」、本 step 也没出过错：跳过第三步。

# 第三步：定点写入

按第二步的清单写入。写进 ARCHITECTURE 与域笔记前，对涉及的代码 Grep 定位核对，以代码为准。

# 第四步：OVERVIEW

先跑一次 `node scripts/doc-load.cjs`（无 origin 时 `node scripts/doc-load.cjs main`），取它报的「已有功能」每条的字符数与「待决」的条数，第 1、6 条用。

1. **已有功能**：更新或新增相关功能的两三句，每条不超过 planning-docs「OVERVIEW 与前置提示」的字数；这次要改的条目已经超了的，压回两三句：只留用户现在能做什么与明显的限制
2. **路线图校验**：逐条看后续 step 与 milestone 是否仍成立（依赖、范围、顺序、是否该新增或删除）。有变化按「路线图」开头的规则改，动到的 step 的前置提示跟着条目挪（planning-docs「OVERVIEW 与前置提示」），已 plan 未 execute 的标「需重跑 plan」，涉及取舍的停下问用户；原因写进 commit 正文与实录
3. 删除 Step {N} 的路线图条目，在「已完成」表顶部插入一行：`| {N} | [<标题>](STEPS/{NN}-<slug>.md) | {日期} | <用户得到了什么，一句话> |`；所属 milestone 的 step 全部完成且没有「待拆」的，状态改为「已完成（{日期}，Step x–y）」，只留标题、目标与状态。前置提示文件里删掉 Step {N} 的小节（它的提示已由 plan 用过）；milestone 完成时删这份文件，「整个 milestone」一节里还要留给后面的，先挪进下一个 milestone 的文件或「待决」
4. 「待决」里预计由路线图中下一个 step 决定的超过 2 条：总结的 👉 里点名这几项，建议跑下一个 step 的 `/plan-step` 时作为特殊关注点先问
5. 下一个 step 还没拆出：总结里建议下一步 `/roadmap 拆 Milestone X`
6. 「待决」的条数超过 planning-docs「OVERVIEW 与前置提示」的上限：不自己删，总结的 👉 里列出排在最前面的 5 条，请用户定每条是删、做还是留

# 第五步：压缩检查

1. 再运行一次 `node scripts/doc-load.cjs`（第三、四步改过文档，数变了）。它列出：开头固定读进的文档；本 step 改过的代码文件带进的每一份文档与字符数；带进最多的一个文件；`paths` 匹配不到任何文件、写成目录没带 `/**`、没有 `paths` 的 rule；OVERVIEW 各节的字符数、「已有功能」每条的字符数、「待决」的条数、各份前置提示文件的字符数。本次碰过（execute 或 close 改过）而它没列到的文档（如这次新建、还没有文件匹配的）另用 `wc -m` 量
2. 按 planning-docs「压缩」一节判断并执行，各条线的数都在那一节：ARCHITECTURE 与本次碰过的文档超报警线的，压缩或拆开（脚本列出、本次没碰的不压）；带进最多的那个文件超过单个文件的线的，收窄其中 `paths` 过宽的一份；匹配不到文件的 rule 改 `paths` 或删，写成目录的改成 `<目录>/**`；本次碰过的前置提示文件超线的照「压缩」里它的那一条做
3. 第 2 条动过文档的再跑一次。记下三个数给 PR 的「收尾时定的」：开头固定读进多少、本 step 改的文件带进几份共多少、单个文件最多带进多少

# 第六步：追加实录

在 step 文件末尾追加：

~~~markdown
## 实录（{日期}）

### 结果
交付了什么；测试通过数；分支。

### 偏离与临场决策
- 描述 + 原因（来源 commit 正文；无则写「无」）

### 信息去向
- <条目>：写进了 <去处>（第二步的路由清单；无则写「无」）

### 路线图校验
无变化，或改了什么 + 为什么。
~~~

决议与 Plan 节保持原样。

# 第七步：收尾

1. commit：`Step {N} Close: <标题>`；正文写路线图变更原因（如有）与压缩的删除与合并清单（如有）
2. 无 origin：跳过本条与第 3、4 条。根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时，直接在本地把分支 merge 进 main；没有时停下，把第 3 条 PR 正文的内容写成给用户的消息，经用户确认后再 merge。之后做第 5 条起的各条。有 origin：`git push`，后台运行 `bash scripts/ci-wait.sh`（Bash 的 `run_in_background`，`timeout` 3600000）等它退出，确认这份代码的 CI 通过。退出码 1、2 或超时：停下，照脚本打印的原因写明（CI 没过、没找到 run、取不到 run 列表或还在排队），附 run 地址；close 不改代码，由 execute 主会话或用户修好后叫回来
3. `gh pr create`，不等用户确认。标题 `Step {N}: <标题>`；正文写给要核对这次改动的人，用产品语言，分段与 CLAUDE.md「沟通风格」的汇报顺序一致，没有内容的段不写，不重复 commit 清单：

   ~~~markdown
   <一句话结论：合并后用户能做什么；有几处要核对的人留意>

   ## 用户能看到什么不同
   - **<短语>**：<一两句：用户现在能做什么、和之前哪里不同>

   ## 和计划不一样的地方
   - **<短语>**：<计划怎么说、实际怎样、为什么>

   ## ✅ 验收
   <测试通过数；用户亲自看过的项>

   ## ⚠️ 合并风险与遗留
   - 能否直接撤回：能 / 不能（不能的写原因，如改了数据格式、删了数据）
   - 可能受影响：<功能>
   - 遗留：<本 step 不解决的问题，去了哪个 step>

   ## 收尾时定的
   - 加检查：<哪类错、下个 step 要加什么检查；没加的写进了哪条规范>
   - 压缩：<哪几份文档、独立核对的结论；仍超线的写明哪一份、超多少、为什么拆不开>
   - 文档读入量：<会话开头固定读进多少字符；这个 step 改的文件带进几份、共多少字符；单个文件最多带进多少，超过线的写明收窄了哪一份或为什么不动>

   ## 👀 建议重点看
   - <地方>：<为什么值得看>

   详细记录在 `docs/planning/STEPS/{NN}-<slug>.md`。
   ~~~

   「用户能看到什么不同」取自 Plan「目标」与第四步写进「已有功能」的内容；「和计划不一样的地方」取自 commit 正文「偏离」，本 step 引起的路线图调整也写在这里；「✅ 验收」「遗留」取自 commit 正文「验收」「遗留」；「收尾时定的」取自第二步「出过的错」与第五步；「👀 建议重点看」列 review 修复过的、验收时用户要求改过的、`review fixes（代码审查）` 之后没有经过审查的 commit、改了数据格式或会删数据的地方。
4. **合并**：根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时，执行 `gh pr merge --merge`（不带 `--admin`），再用 `gh pr view --json state --jq .state` 确认是 `MERGED`。合并不了（有冲突、被分支保护拒绝）：停下，照 GitHub 的报错写明；main 设了必过的检查而只改文档的提交没有检查结果时会被拒，办法见 README「定制」。没有那一行：不合并，总结里写明 PR 等用户合并
5. 用 Bash 执行 `rm -f "$(git rev-parse --show-toplevel)/.claude/workflow-phase"`
6. 清空截图目录：`find "$(git rev-parse --show-toplevel)/.claude/verify" -mindepth 1 -delete 2>/dev/null || true`（目录不存在时跳过）。里面的审美截图与一次性实测产物到这里已用完，目录本身保留
7. 按 CLAUDE.md「沟通风格」的汇报顺序输出总结：结论一句（Step {N} 收尾完成并已合并，附 PR 链接；没有自动合并许可的写 PR 等用户合并；无 origin 时写已合进本地 main）；这个 step 给用户带来了什么；路线图有无调整；⚠️ 合并风险，同 PR 正文；👀 只列 `review fixes（代码审查）` 之后没有经过审查的 commit，`[过目]` 与 `[代定]` 条目已由 execute 主会话在验收汇报时逐条列给用户或只报条数，不列，也不算进结论里等用户处理的事；👉 下一步建议（下一个 step 的 `/plan-step`，或按第四步先 `/roadmap`；下一个 step 已提前 plan 的，即本地有它的分支、最新的 Plan commit 以「（待定稿）」结尾，改为 PR merge 后在原来的项目文件夹里开新会话跑 `/execute-step`，开头自动定稿），PR merge 后可选在 main 打 tag `step-{NN}`
