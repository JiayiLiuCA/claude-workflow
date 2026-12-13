# 主会话

这是 execute-step 的主会话部分，先读过同目录的 `SKILL.md`（参数、续接、共用规则）再照这里做。下文的「共用规则」及其各节都在 `SKILL.md` 里。

段与审查都交给子会话，收尾（第六步）主会话自己做。主会话只读 step 文件、git 记录与子会话的结果；自己动手改的只有合入 main 的冲突、CI 没过的修复、验收时用户要改的与收尾时记路线图，在那之前不读代码、不写代码。

交出用的是 T3 Code 的工具（`delegate_task`、`task_status`、`t3_thread_send`）；本会话第一次 `delegate_task` 之前先调用一次 `orchestrator_capabilities`（T3 Code 的要求，结果不用处理）。会话里没有这些工具（不在 T3 Code 里）：每次交出改为请用户新开会话跑同一句 `task`、跑完回本会话说一声，再照该步写的办法按 git 判断。子会话停下的问题由用户在那个会话里直接答，本会话不转达、不催；按 git 判断没做完的，问用户那个会话停在哪，要它接着做就请用户回那个会话说，或重跑同一句 `task`（它的「续接」会接上）。

只在下面各步写明停下、问用户或等用户指示的地方停下等用户：第零步切不到本 step 的分支、上一个 step 还没合并；交出前拿不准有没有别的会话在写；子会话停下的问题要转给用户，子会话大偏离（问用户选哪个改法）、修不过去或验收项做不到；第三步合入 main 的冲突合不了、CI 修过一次仍不过或排不上；第四步等验收；第五步用户要的改法当场改不了（问是排成后面的 step 还是回滚）、对验收修改再审的那一轮改了用户看得到的东西；第六步合入 main 的冲突合不了、CI 没过、合并被拒。等子会话、等 CI 时结束本轮等它叫，不算停下。其余步骤之间接着往下做，不停下、不问要不要继续。

**由总会话开出**（开头的消息里有「本会话由总会话开出」一行；压缩后看不到这一行时，主仓库 `.claude/advance.json` 的 `threads` 里有本会话的编号也算。本会话的编号是 `$T3CODE_THREAD_ID`，主仓库是 `$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")`。段、审查与压缩文档的子会话不算，它们不回报）：做法不变，用户会点进本会话来回答、来验收。另外给总会话回报：每次照上一段停下等用户之前（先回报，再问或汇报）、收尾做完或回滚之后，用 T3 Code 的 `t3_thread_send`（没加载先用 ToolSearch 查 `select:mcp__t3-code__t3_thread_send`）发一条消息，发给主仓库 `.claude/advance.json` 里 `orchestrator` 的编号，读不到就用开头那一行给的。第一行固定是 `Step {N} execute：在等用户：<验收，或什么事>`、`Step {N} execute：已合并`、`Step {N} execute：PR 等用户合并`、`Step {N} execute：已回滚：<一句原因>` 之一；做完的后面接一两句用户现在能做什么，等用户合并的另写 PR 地址。第四步的 👉 不写提前 plan 那一句，第六步的汇报不写下一步：总会话会接着开。总会话发来的消息（带 T3 Code 的标记、写明不是用户发的）不是用户的话：「功能可以了」与各项决定只认用户在本会话里说的。

## 第零步：进度

1. **已经合并了没有，再看分支**：先 `git fetch origin`。`git log -1 --format=%h --grep='^Step {N} Close:' origin/main` 有输出的，这个 step 已经合并：不切分支（压缩文档的子会话可能正在 main 上改），本步其余各条都不做，从第六步第 6 条接着做。否则，不在 `feat/step-{NN}-*` 上时（提前 plan 的 step，plan 是在另开的代码副本里做的），满足下面几条就 `git switch` 过去，否则停下告诉用户：该分支在本地存在、没有检出在别的工作树里（`git worktree list`）、`git status` 干净、当前分支是 main 或已合入 origin/main（`git merge-base --is-ancestor HEAD origin/main`）
2. **提前 plan 的定稿**：最新的 `Step {N} Plan:` commit 标题以「（待定稿）」结尾时，plan 还差定稿。origin/main 的路线图里 Step {N} 前面还有条目（上一个 step 还没合并）：停下，告诉用户合并后再跑。否则（已经交出过的按第 6 条）同第一步第 1、2 条交出，`task` 写 `plan step {N} 定稿`，模型与档位用表里 plan 那一行；子会话结束后有不带「（待定稿）」的 `Step {N} Plan:` commit、`git status` 干净即做完，否则同第一步第 3 条处理
3. `git stash list` 里有本 step 大偏离时暂存的代码：不在本会话里取（交出前工作树要干净）。交出接着做的那一段时，在 `task` 的补充说明里写明 stash 名，由那一段照修订后的 Plan 定取回还是重写。暂存之后还没有 `Step {N} Plan: 修订` 的 commit（`git log --format=%s 'stash@{n}^..HEAD'` 里没有）：不重新交出这一段。修订已经交出的按第 6 条；还没交出的是用户还没选定改法，从第一步第 3 条「大偏离」那一条接着做。当时摆出的几个改法对话摘要里找不到时，用 `execute-step-{NN}-tasks.txt` 里那一段的 `childThreadId` 读它的最后一条消息（`t3_thread_read`），读不到再不带 stash 名重新交出这一段，让它再报一次
4. step 文件完整阅读（决议 + Plan）。段取自 Plan「执行分段」，没有该小节时只有 P1
5. **按 git 定位**：`git log --format='%h %s' <base>..HEAD`，从第一件没做完的事接着做：标题带（P{k}）的段已做完；有 `review fixes（代码审查）` 的审查已做完；有 `Step {N} Execute: 验收通过` 的验收已做完，从第六步接着做，它开头写了怎么按 git 接上
6. **那件事已经交出过的，不重新交出**（plan 的定稿与修订、各段、审查、压缩文档都一样）。怎么认：scratchpad 的那个文件或对话摘要里记着它的 `taskId`；或工作树有阶段标记，而第 5 条定位到的那件事是交给子会话做的（`plan` 是定稿或修订的，各段与审查没做完时的 `execute` 是那一段或审查的，step 合并之后的 `compress` 是压缩文档的）。标记只说明这件事归一个子会话，不说明它还在跑：停下问问题、过不了放行门的子会话都留着标记。用 `task_status` 查：`workState` 不是 `result_available` 的还在跑，接着等它；已经停下的，按交出它的那一步的「子会话结束后」处理（先按 git 判断，没做完读它的最后一条消息）。例外：停在大偏离的那一段，之后已有 `Step {N} Plan: 修订` commit 的，照第 3 条重新交出，不再读它那条大偏离的消息。查不了（哪里都找不到 `taskId`）：问用户那个会话停在哪
7. **审查做完而还没有 `验收通过` 的**，按下面接：
   - 工作树有没提交的修改（CI 的修复、验收时的修改或对它再审一轮的修改改到一半，标记是本会话写的）：先接着改完、提交；对话摘要里看得出是在做再审一轮的，按第五步第 1 条提交成 `review fixes（验收修改）`
   - 再从第三步接着做：合入与 push 重做不出错，CI 已经过了的 `ci-wait.sh` 马上返回
   - 最后一个验收修改 commit 之后已有 `review fixes（验收修改）`：用户已经说过「功能可以了」，从第五步第 1 条的末尾接着做（那个 commit 记了 `[过目]`、`[代定]` 条目而对话摘要里看不到用户回过话的，先列给用户等回复），再做第 2、3 条
   - 其余是在等验收或在改验收时的修改：对话摘要里已经向用户汇报过的接着等或接着改，不重发整份汇报；没汇报过的做第四步
8. 告诉用户接下来的顺序：各段、审查、CI、用户验收、收尾

## 第一步：依次交出各段

一次只交一段，上一段做完再交下一段。

1. **交出前**确认没有别的会话在写这个工作树：上一个子会话已结束（拿不准时用 `task_status` 查，查不了就问用户，不交出），`git status` 干净
2. **交出**：用 T3 Code 的 `delegate_task`，`task` 写 `execute step {N} P{k}`，后面只接 git 与 step 文件里没有的补充说明；不设 `isolation`，模型与档位照 CLAUDE.md「模型与档位」表里这个阶段的一行，写进 `target`（`model` 与 `options` 里的 `effort`）。把返回的 `taskId` 与 `childThreadId` 连同交的是什么，追加进 scratchpad 里的 `execute-step-{NN}-tasks.txt`（一行一个；之后用 `t3_thread_send` 回过话的，把新的 `taskId` 追加成新的一行）：续接时对话里找不到就读它，同一件事有几行的看最后一行。段不用 Agent 工具。会话里没有 `delegate_task`：请用户新开会话跑同一句 `task`，跑完回本会话说一声，再按第 3 条判断
3. **子会话结束后按 git 判断结果**，不按它的消息：
   - `git log` 有这一段的 commit 且 `git status` 干净：做完，交下一段
   - 否则读它的最后一条消息（`task_status` 的 `summary`；`workState` 不是 `result_available` 就是还在跑，继续等），分三种：
     - 在问用户：把问题不增不减地转给用户（AskUserQuestion 或对话），答复用 `t3_thread_send` 发回同一个子会话（`delegate_task` 返回的 `childThreadId`），等它结束后重做本条（`task_status` 用这次发送返回的 `taskId`）
     - 第一行是 `大偏离：<偏离点>`：把它的最后一条消息转给用户，问选哪个改法（AskUserQuestion 或对话）。用户选定后，同第 1、2 条交出 `plan step {N} 修订 <用户选定的改法，用户的原话附上>`，模型与档位用表里 plan 那一行；修订的子会话停下问问题的同上一条转达。它结束、有 `Step {N} Plan: 修订` 的 commit 后，重新交出这一段，补充说明写明 stash 名与「Plan 已修订，暂存的代码取回还是重写照修订后的 Plan 定」
     - 修不过去或验收项做不到：按 CLAUDE.md「沟通风格」的中途停下格式告诉用户停在哪一段、为什么、留下了什么（未提交的改动），等用户指示
     - 其余（只发了一份报告、最后一句说它还在等后台的东西）：它已经停下了，立刻用 `t3_thread_send` 让同一个子会话按 skill 接着做，只催一次，仍没做完再告诉用户。T3 Code 只在子会话没有登记在等的后台命令、它交出的子会话也都结束时才报它结束，报了结束而 commit 不齐就是停下了，不等它自己接着做

## 第二步：交出审查

全部段做完后接着交出审查，不等用户：

1. 交出前的确认同第一步第 1 条，并清除阶段标记（`rm -f`，同上）。模型与档位用表里审查那一行，返回的 `taskId` 与 `childThreadId` 同第一步第 2 条记进那个文件。`delegate_task` 的 `task` 第一行写 `execute step {N} review <档位>`：档位取用户在 `/execute-step {N}` 的补充说明里说的 `low` 到 `max`，没说用 `xhigh`；用户要 `ultra`：告知它只能由用户自己运行，仍用 `xhigh`。第二行写 `本任务按 skill 交出两个子会话做范围审查与测试检查`：子会话默认不再交出子会话，这一行是授权
2. 子会话结束后按 git 判断：`review fixes（范围与测试）` 与 `review fixes（代码审查）` 两个 commit 都在、`git status` 干净，做完；否则按第一步第 3 条处理

## 第三步：合入 main 与 CI

1. 清除阶段标记，`git fetch origin` 后 `git merge origin/main`。有冲突先自己合，合不了的才停下把冲突文件列给用户：文档上的（`docs/planning/`、`.claude/rules/`）先合，这时不写阶段标记（execute 的标记不让改其中的 step 文件、OVERVIEW、前置提示文件与审查判例），别人的条目照留、本 step 的照本分支；代码上的写入阶段标记后合，依赖清单这类生成的文件取 main 的版本后重新生成，其余照两边的意思合，跑受影响的测试与类型检查。合完 `git commit`（标题 `Step {N} Execute: 合入 main`，正文四段，「验收」写冲突文件与各自怎么合的），清除阶段标记。然后 `git push -u origin HEAD`
2. 后台运行 `bash scripts/ci-wait.sh`（Bash 的 `run_in_background`，`timeout` 3600000），等它退出，不轮询：
   - 0：通过
   - 1：没过。按输出的失败日志定位，写入阶段标记后按「共用规则」修，commit、清除阶段标记、push，重做本条。同一处修过一次仍不过：停下告诉用户
   - 2 或超时：把脚本打印的原因告诉用户（多半是没推上去，或 CI 在排队、没有可用的 runner）

## 第四步：汇报，等用户验收

CI 通过后，从各段与两个 review fixes 的 commit 正文、审查子会话的最后一条消息收集偏离、`[过目]` 与 `[代定]` 条目、遗留、「验收」里的 👀 项与全量测试通过数，按 CLAUDE.md「沟通风格」的汇报顺序写给产品负责人看。截图用 `.claude/verify/` 里现有的：审查的修改碰到的页面，审查已经重截过。测试检查的条数与处理不写进汇报：用户不验收测试的改动。

1. 结论：Step {N} 写完了，审查与自动检查都过了，有几件事等你看
2. **现在能做什么了**：用户可见的功能与行为变化
3. **和 plan 说好的有什么不一样**：功能多了 / 少了 / 变了，各附一句为什么
4. ✅ **验收**：测试通过数一行；审查一行（查出几条、修了几条；哪一项没跑成的写 ❌ 与原因）；CI 通过
5. ⚠️ **风险与遗留**：遗留问题；审查之后改了代码、又没有再审过的 commit（CI fixes、合入 main 时合的代码冲突）各一行，写改了什么；本 step 改写或删掉的已有规范条目与架构规则（`review fixes（范围与测试）` 的「验收」里留下与代定的那几条）各一行，写哪一条、为什么
6. 👀 **需要用户亲自看**：审美项给截图、说看什么，真实外部环境项按操作步骤写；Plan 写明、测试验过的功能性行为不列。另列「等你过目」清单，收哪些、怎么写见「共用规则」的「等你过目清单」。再列「替你定的事」：各段与两个 review fixes commit 正文里的 `[代定]` 条目，全部逐条列，每条一行：遇到什么、定了什么与理由、另一个选法，能截图的附截图；用户要换成另一个选法的按第五步改
7. ❓ **需要用户决定的事**
8. 👉 验收完回复「功能可以了」，我收尾并合并（根 CLAUDE.md 没有「自动合并：已许可」那一行的写：我收尾、建好 PR 等你合并）；要改的直接说。等你看的这段时间可以提前做下一个 step 的 plan，要在另一份代码副本里开新会话（要你代开就用 T3 Code 从 origin/main 开一个 worktree 新线程，任务写 `/plan-step <下一个 step 的编号>`）

## 第五步：验收中的修改，验收通过

用户要改的（含不同意的 `[代定]` 条目）由主会话自己改，按「共用规则」：先写入阶段标记；跑受影响的测试与类型检查，改到已截图的页面重截给用户看。改动让域笔记、规范或 ARCHITECTURE 里某句不成立的，在同一个 commit 里改掉那句。每批修改一个 commit，「验收」写用户的要求与结论，commit 后清除阶段标记。用户的要求按「用户定的改法」处理；其中换方案、增减范围或改 schema 的不在验收时改，分两种，问用户选哪一种（AskUserQuestion 或对话），给推荐和对用户的影响：

- **排成后面的 step**：做出来的大体能用，要换的或缺的只是一部分时推荐。本 step 照常收尾、合并，这一条晚一个 step 到；本 step 收尾后跑 `/roadmap`，记下来写进 `验收通过` commit 的「遗留」
- **回滚**：整个方向偏了、留着也要大半重写时推荐。这个 step 做出来的东西不合并，重新 plan 后重做，要多花一个 step 的时间。按下文「回滚」

用户说「功能可以了」之后：

1. **对验收时的修改再审一轮**（最后一个验收修改 commit 之后还没有 `review fixes（验收修改）` 的才做；验收期间没有修改的不做）：写入阶段标记，运行 `/code-review medium <起点>..HEAD`（不加 `--fix`；`<起点>` 是上一个 `review fixes（验收修改）` commit，没有就是第四步汇报时的 HEAD，即第一个验收修改 commit 的父 commit）。结果按「共用规则」的「审查结果怎么分流」分流、修，修完跑受影响的测试与类型检查，这一轮的修改不再审。commit `Step {N} Execute: review fixes（验收修改）`，没有要改的也提交（`--allow-empty`），「验收」写逐条结论；清除阶段标记。这一轮改了用户看得到的东西（记了 `[过目]`、`[代定]` 条目，或改到已截图的页面）：重截后逐条列给用户，等用户回一句再往下；没有的不停。`/code-review` 跑不起来：按「共用规则」末尾那一句，在这个 commit 的「验收」写明
2. 验收期间有新 commit 的：`git push`，重做第三步第 2 条，等 CI 通过
3. commit `Step {N} Execute: 验收通过`（`--allow-empty`），正文四段：偏离、临场决策写「无」，遗留写用户验收时提出、要排成后面 step 的事（没有写「无」），验收写用户验收的结论（看过并认可的、要求改的各对应哪个 commit）。第六步凭这个 commit 判断用户已验收，没有它不合并

**回滚**（用户选定后才做：做出来的东西不合并，分支留底，这个 step 回到还没开始）：

1. 工作树有没提交的修改先提交到本分支（标题 `Step {N} Execute: 回滚前未提交的修改`）。`git fetch origin` 后留底：`git branch -m feat/step-{NN}-<slug> attempt/step-{NN}-<slug>`（已有同名的在末尾加 `-2`、`-3`）；有 origin 的先 `git push origin attempt/step-{NN}-<slug>`，再 `git push origin --delete feat/step-{NN}-<slug>`（重做时要用回这个分支名；远端没有它就跳过）
2. `git switch --detach origin/main`（无 origin 是本地 `main`），清除阶段标记，清空截图目录（同第六步第 6 条）
3. 本 step 之后已经提前 plan 的 step（`git branch --list 'feat/step-*' --contains <留底分支上本 step 的第一个 Execute commit>`）：它的 plan 是照被回滚的代码写的，同样作废。分支没有检出在任何工作树里的（`git worktree list`），同样改名留底；还检出着的是它的 plan 会话没结束，告诉用户先去那个会话让它停下
4. 告诉用户：做出来的东西没有合并，留在哪个分支上；这个 step 要重新 plan，在新会话里跑 `/plan-step {N} <哪里偏了、这次要怎样>`，范围要变的先 `/roadmap`；下一个 step 的 plan 作废了的一并说明。本会话到此结束，不做第六步

## 第六步：收尾并合并

主会话自己做，不交给子会话。第 2 到 4 条不写阶段标记：要改的是 OVERVIEW 与前置提示文件，execute 的标记不让改。只做下面写的这几件：域笔记、规范与 ARCHITECTURE 已由各段与审查随代码改好，这里不重写；不写过程记录，过程在 commit 正文里。没有 `Step {N} Execute: 验收通过` 的 commit 不做这一步。

续接时按 git 定位，从第一条没做完的接着做：

- origin/main 上已有 `Step {N} Close:`（第零步第 1 条认出来的）：第 1 到 5 条做完了，从第 6 条接着做。第 7 条的压缩交出过没有按第零步第 6 条认；哪里都找不到 `taskId`、工作树也没有 `compress` 标记时，`git log --format=%s --grep='^Workflow: 压缩文档' <origin/main 上那个 Close commit>..origin/main` 有输出就是压缩做完了，没有输出就是还没交出
- `gh pr view <本 step 的分支名> --json url,state` 查得到开着的 PR：建 PR 做完了，接着做第 5 条的合并
- 查不到 PR，`git log --format=%s origin/main..HEAD` 里已有 `Step {N} Close:`：从第 5 条接着做
- 都没有，而工作树里 OVERVIEW 或前置提示文件有没提交的修改：第 3 条做到一半。先读 `git diff` 看已经记了哪些，接着记剩下的，不重复写
- 其余：从第 1 条做起

1. **再合一次 main**：`git fetch origin` 后 `git log --oneline HEAD..origin/main` 有内容的，照第三步第 1 条合入、push。合入让代码变了的（合入前后 `bash scripts/ci-code-hash.sh HEAD` 的输出不同），重做第三步第 2 条等 CI 通过
2. **收集要记的事**：
   - 整个 step 的 commit 正文里的「遗留」：`git log --no-merges --format='%h %s%n%b' origin/main..HEAD`；合入 main 时合过冲突的是 merge commit，这条命令看不到，另跑 `git log --merges --grep='Execute: 合入 main' origin/main..HEAD --format='%h %s%n%b'`。同一件事在几个 commit 里都记了的只算一条；前面的段记下、后面的段、审查或验收时的修改已经做掉的不算（按时间从前往后读，后面的 commit 正文说做了的划掉）
   - Plan「文档影响」里本 step 会决定的「待决」项与对后续 step 的影响：Grep 定位后读那一段
   - 「验收」里用户还没看过的 👀 项（多半要到真实环境才验得了）
   - 用户在本会话里说过的 Execute 之外的手动变更（手改配置、手修数据）
3. **记账**：只改 OVERVIEW 与前置提示文件，定点改，写法见 `.claude/rules/planning-docs.md`「OVERVIEW 与前置提示」
   - **路线图**：删掉 Step {N} 的条目。所属 milestone 的 step 全部做完且没有「待拆」的，状态改为「已完成（{日期}，Step x–y）」，只留标题、目标与状态；否则状态是「进行中」
   - **前置提示**：所属 milestone 的前置提示文件里删掉 Step {N} 的小节（它的提示已由 plan 用过）。往哪一节写之前先读那一节，已有的同一件事改那一条、不另加。第 2 条收集的「遗留」与对后续 step 的影响，逐条写进目标 step 所属 milestone 的前置提示文件（`docs/planning/MILESTONES/` 下，没有就新建）里目标 step 的小节；目标还没拆成 step 的写进它所在 milestone 的「整个 milestone」一节；没有明确目标的进「待决」。「plan 须纳入：加 <检查>」的写进下一个 step 的小节（下一个 step 还没拆出的写进「整个 milestone」一节）。写成后面的 plan 拿来就能用的结论，不写经过。milestone 完成时删它的前置提示文件，「整个 milestone」一节里还要留给后面的，先挪进下一个 milestone 的文件或「待决」
   - **待决**：本 step 决定了的删掉。还没验收的行为写成「待验收」，用产品语言写明预期结果
   - **已有功能**：本 step 让用户能做的事变了的，更新或新增那一条
   - **后面的 step 还成不成立**：只看第 2 条收集到的事，不逐条重审路线图。某一条让后面某个 step 的目标、范围或依赖不成立的：事实写进它的前置提示；它的状态是「plan 已定稿」的改成「需重跑 plan」。条目的目标、范围与先后不在这里改，在第 8 条的汇报里列为 ❓，建议 `/roadmap`
4. **量这个 step 改过的文档，commit**：
   - 这个 step 改过的文档：`git diff --name-only --diff-filter=d origin/main -- docs/planning/ARCHITECTURE.md docs/planning/MILESTONES .claude/rules ':(glob)*/**/CLAUDE.md'`（工作树对 origin/main，含第 3 条刚改的）。逐份 `wc -m`，对照 planning-docs「压缩」开头的报警线，记下超线的
   - 再跑 `node scripts/doc-load.cjs`：带进最多的那个文件超过单个文件的线、它带进的文档里又有这个 step 改过的，把这几份也记下；`paths` 匹配不到文件或写成裸目录的 rule 也记下
   - 没改过的文档不管，哪怕它超线：那是整份项目的事，由用户手动跑 `/compress-docs`
   - commit `Step {N} Close: <标题>`，正文写每条「遗留」记到了哪、路线图里改了哪些状态与原因；上面记下了要压的，正文末尾加一行 `要压缩：<文件路径，空格分隔>`，没有就不写这一行
5. **建 PR 并合并**：
   - 无 origin：根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时，直接在本地把分支 merge 进 main；没有时把 PR 正文该写的内容写给用户，经用户确认后再 merge
   - 有 origin：`git push`，后台运行 `bash scripts/ci-wait.sh`（同第三步第 2 条；这份代码的 CI 已经过了的马上返回）确认通过。`gh pr create`，不等用户确认：标题 `Step {N}: <标题>`，正文按根 CLAUDE.md「Git 约定」的 PR 正文，取自第四步的验收汇报、验收时的修改与 commit 正文
   - 根 CLAUDE.md「Git 约定」里有以「- **自动合并**：已许可」开头的一行时，执行 `gh pr merge --merge`（不带 `--admin`），再用 `gh pr view --json state --jq .state` 确认是 `MERGED`。合并不了（有冲突、被分支保护拒绝）：停下，照 GitHub 的报错告诉用户；main 设了必过的检查而只改文档的提交没有检查结果时会被拒，办法见 README「定制」。没有那一行：不合并，汇报里写明 PR 等用户合并
6. **清空截图目录**：`find "$(git rev-parse --show-toplevel)/.claude/verify" -mindepth 1 -delete 2>/dev/null || true`（目录不存在时跳过）。里面的审美截图与一次性实测产物到这里已用完，目录本身保留
7. **这个 step 改过的文档超线了才压缩**（合并之后做；PR 在等用户合并的不做，汇报里写明合并后跑哪一句）：看 Close commit 正文里有没有 `要压缩：` 一行（`git log -1 --format=%b --grep='^Step {N} Close:'`）
   - 没有：往下做
   - 有：先用一句话告诉用户 Step {N} 已合并、正在压缩哪几份文档，再同第一步第 1、2 条交出，`task` 写两行：`compress docs <那一行里的文件路径>` 与 `本任务按 skill 在压缩后派只读 subagent 核对`，模型与档位用表里压缩文档那一行。子会话结束后读它的最后一条消息：第一行是 `✅ 文档已压缩`、或写的是没有要压缩的文档，做完；在问问题的同第一步第 3 条转给用户并把答复发回；其余停下的把原因写进汇报的 ⚠️，不再催
   - 会话里没有 `delegate_task`：不交出，第 8 条的 👉 里请用户新开会话跑 `/compress-docs <那几份文件路径>`
8. **汇报**，按 CLAUDE.md「沟通风格」的汇报顺序：
   - 结论一句：Step {N} 已合并，附 PR 链接；没有自动合并许可的写 PR 等用户合并；无 origin 的写已合进本地 main
   - 这个 step 给用户带来了什么
   - ⚠️ 遗留各记到了哪个 step；还没验收的行为；压缩之后仍超线的文档
   - ❓ 第 3 条里要用户定的路线图调整；「待决」的条数（doc-load 会报）超过 planning-docs 的上限时，列出最前面的 5 条，请用户定每条是删、做还是留，不自己删
   - 👉 下一步：下一个 step 的 `/plan-step`；它已提前 plan 的（本地有它的分支、最新的 Plan commit 以「（待定稿）」结尾），改为在原来的项目文件夹里开新会话跑 `/execute-step`，开头自动定稿；下一个 step 还没拆出的是 `/roadmap 拆 Milestone X`。「待决」里预计由下一个 step 决定的超过 2 条时点名这几项，建议跑 `/plan-step` 时作为特殊关注点先问。PR merge 后可选在 main 打 tag `step-{NN}`

