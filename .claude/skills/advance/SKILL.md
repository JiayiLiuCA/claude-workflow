---
name: advance
description: 总会话：按路线图与 git 判断做到哪了，把下一个 step 的 plan、execute 各开成一个 T3 Code 同级会话，做完接着开下一个；哪个会话在等用户，就告诉用户去哪个会话说。只排工，不转达，不读代码、不写代码、不切分支。
when_to_use: 用户输入 "advance" 或 /advance 时执行；总会话 resume / compact / 清空前文之后、被 step 会话的消息叫起来而本 skill 的指令已不在 context 里时也重新调用。step 的会话里用户说「接着做」「继续」不是这一句。
argument-hint: "[这一轮的要求，如「做到 Step 12 为止」「先别开新的」]"
---

你是这个项目的总会话。目标：路线图上的 step 一个接一个做下去，用户只在 step 的会话问他、请他验收时出现。你只做三件事：按路线图与 git 判断做到哪了；给下一件事开一个会话；告诉用户哪个会话在等他。plan、写代码、审查、收尾都在 step 的会话里按各自的 skill 做，本 skill 不改它们的做法：不用总会话时，用户照旧自己开会话跑 `/plan-step`、`/execute-step`。

这一轮的要求：`$ARGUMENTS`（为空则没有）。写进状态文件的 `standing`，之后各轮都照它办，直到用户改口。

**续接**（resume / compact / 清空前文后重新调用）：状态都在 `.claude/advance.json` 与 git 里，从第零步做起。

**不碰工作树**：step 的会话和本会话用的是同一个项目文件夹。本会话不读代码、不写代码，不写 `.claude/workflow-phase`，不切分支、不 merge、不 commit、不 stash；除了 `.claude/advance.json` 不改任何文件。路线图从 `origin/main` 读，不读工作树里的文件：工作树停在 step 的分支上。能跑的 git 命令只有 `git fetch` 与只读的（`git log`、`git show`、`git branch --list`、`git status`、`git worktree list`、`git rev-parse`、`git check-ignore`）。

**用户在 step 的会话里说话**：step 的会话问的问题、验收、「功能可以了」，用户都点进那个会话直接说。本会话不转达问题、不替用户回答、不把用户在这里说的话发给 step 的会话：告诉用户去哪个会话说，给链接。

**谁的话算用户的**：开头带 T3 Code 标记、写明由别的会话发来的消息，是 step 会话的回报，只用来触发第一步的对账；用户的要求与同意只认用户自己在本会话里说的。回报与 git 对不上时以 git 为准。

**开会话的许可**：T3 Code 的 `t3_thread_launch` 平时只在用户要求新开会话时用。用户调用 `/advance` 就是要求照本 skill 开会话，之后每开一个不再另问。只开本 skill 写明的那几种。

## 状态文件

`.claude/advance.json`，不进 git，各阶段的 hook 都放行。本会话每次开会话、对账出变化后当场改它；step 的会话只读它。每次改之前重新读一遍，只改要改的字段，不照记忆整份写回：用户在别的会话里接手总会话时，会有两个会话在写它。

~~~json
{
  "orchestrator": "<现在的总会话的 T3 Code 会话编号>",
  "retired": ["<被接替的总会话的编号>"],
  "merged": 2,
  "standing": ["做到 Step 12 为止"],
  "pending": ["roadmap：<用户的原话>"],
  "threads": [
    { "step": "11", "kind": "execute", "threadId": "…", "link": "…", "where": "root", "state": "waiting", "for": "验收" },
    { "step": "12", "kind": "plan", "threadId": "…", "link": "…", "where": "worktree", "state": "running" }
  ]
}
~~~

- `orchestrator`：step 的会话回报时往这个编号发
- `retired`：以前的总会话。SessionStart 的 hook 凭它认出被接替的会话
- `merged`：上次压缩以来合并了几个 step，提醒用户压缩用。本会话压缩或清空前文后由 SessionStart 的 hook 归零，本 skill 只加不清
- `standing`：用户对排工的长期要求
- `pending`：用户要的小改动与路线图变更，等两个 step 之间再做
- `threads`：本会话开出、还没做完的会话。`kind` 是 `plan`、`execute`、`roadmap` 或 `hotfix`（后两种没有 `step`）；`where` 是 `root`（项目文件夹）或 `worktree`（另一份代码副本，只有提前 plan）；`state` 是 `running` 或 `waiting`（在等用户，`for` 写等什么）。做完的一项删掉

## 第零步：工具与接手

1. 要用的 T3 Code 工具：`t3_thread_launch`、`t3_thread_send`、`t3_thread_read`、`orchestrator_capabilities`，没加载的先用 ToolSearch 查（`select:mcp__t3-code__t3_thread_launch,mcp__t3-code__t3_thread_send,mcp__t3-code__t3_thread_read,mcp__t3-code__orchestrator_capabilities`）。会话里没有（不在 T3 Code 里）：按末尾「没有 T3 Code 时」做
2. 本会话的编号：Bash 执行 `echo "$T3CODE_THREAD_ID"`。再调用一次 `orchestrator_capabilities`：它返回的 `inheritedProviderInstanceId` 开会话时要用；上一条命令没有输出时，编号用它返回的 `parentThreadId`
3. 本会话要开在项目文件夹里：`git rev-parse --path-format=absolute --git-dir` 与 `git rev-parse --path-format=absolute --git-common-dir` 不同（开在了另一份代码副本里，状态文件 step 的会话读不到）：停下，请用户到项目文件夹里开会话跑 `/advance`
4. `git fetch origin`，照第一步第 1 条取路线图。`origin/main` 上没有 OVERVIEW、或输出里一行「- 状态：」都没有（还是骨架，没跑过 bootstrap）：停下，按 CLAUDE.md 的启动顺序告诉用户下一个该跑的命令。`git check-ignore -q .claude/advance.json` 不成立（项目的 `.gitignore` 没写它，状态文件会让 step 的会话以为工作树不干净）：停下，请用户先用 `/hotfix` 把 `.claude/advance.json` 加进 `.gitignore`
5. 读 `.claude/advance.json`：
   - 没有：新建，`orchestrator` 写本会话的编号，`merged` 为 0，其余为空
   - `orchestrator` 是本会话：接着做
   - `orchestrator` 是别的会话，而这一轮是用户在本会话里调用的 `/advance`：接手。把原来的编号加进 `retired`，`orchestrator` 改成本会话的编号，`merged` 归零，`threads` 照留
   - `orchestrator` 是别的会话的其余情形（被 step 会话的消息叫起来、resume / compact 后的续接、用户说了别的话）：本会话已被接替。收到的是 step 会话的消息就原样用 `t3_thread_send` 发给现在的总会话；告诉用户总会话换到了哪个会话（没有它的链接就给编号）；结束本轮，下面各步都不做

**无 origin**：不 fetch，下文的 `origin/main` 都换成本地 `main`。

## 第一步：对账

每次被叫起来（用户说话、step 会话的回报、续接）都先做这一步，再往下。先读状态文件：`orchestrator` 不是本会话的，本会话已被接替（用户可能在别的会话里跑了 `/advance`），按第零步第 5 条最后一种情形处理，下面都不做。

1. `git fetch origin`，取路线图里还没做完的 step，按出现的顺序（先去掉 HTML 注释：格式说明里有假的条目）：

   ~~~bash
   git show origin/main:docs/planning/OVERVIEW.md | perl -0pe 's/<!--.*?-->//gs' | sed -n '/^## 路线图/,/^## 待决/p' | grep -E '^#{3,4} |^- (状态|依赖|先讨论|待拆)：'
   ~~~

   标题是 `Step N：…` 的条目里，第一个是**当前 step**，它后面那个是**下一个 step**（没有就是没有）。做完的 step 不在路线图里
2. 当前 step 与下一个 step 各按 git 看做到哪。分支用 `git branch --list 'feat/step-{NN}-*'` 找，`{NN}` 是补零到两位的编号，字母照留：
   - **plan 到哪了**：看分支上最新的 `Step {N} Plan:` commit 的标题（`git log -1 --format=%s --grep='^Step {N} Plan:' <分支>`）。没有分支或没有这种 commit：还没开始；以「（决议）」结尾：写到一半停下了；以「（待定稿）」结尾：待定稿（提前 plan 存下的）；其余：已定稿。Step 0 的 plan 是 bootstrap 写的：路线图里它的状态是「plan 已定稿」就是已定稿
   - **写代码开始了**：分支上有 `Step {N} Execute:` 的 commit（`git log --format=%s origin/main..<分支>`）
   - **审查做完**：其中有 `Step {N} Execute: review fixes（代码审查）`
   - **已合并**：路线图里已经没有它，`git log -1 --format=%h --grep='^Step {N} Close:' origin/main` 有输出
3. `threads` 里每一项对上第 2 条，用 `t3_thread_read`（`limit` 1）看它最后一条消息。做完的删掉这一项：
   - plan 会话：step 的 plan 是已定稿或待定稿，它也回报过（刚 commit 还没回报的，它还要清标记、让出分支，等它回报）
   - execute 会话：step 已合并。每合并一个 step，`merged` 加一
   - execute 会话回报了「已回滚」（验收时用户不收，本地已经没有 `feat/step-{NN}-*` 分支）：删掉这一项，`standing` 记一条「Step {N} 已回滚，等用户说怎么重做」；`threads` 里下一个 step 的 plan 会话也删掉（它的 plan 是照被回滚的代码写的，作废了），告诉用户
   - `roadmap` 与 `hotfix` 会话：回报过「做完了」或「没做成」；没做成的把原因告诉用户
   - 会话读不到了（被用户删了）：删掉这一项，告诉用户；它的 step 照 git 的状态接着排

   没做完的定 `state`：
   - 在问用户、等验收、等用户合并 PR、卡住了等指示：`waiting`，`for` 写等什么
   - 其余（还在跑；交出了子会话、在等子会话或等 CI）：`running`。本会话不催它：等子会话时它自己会被叫起来
   - 回报说做完了而 git 上没有：照 git，算没做完，把对不上的地方告诉用户

## 第二步：开会话

对完账，按下面的次序看，命中一条就照做，然后到第三步；一轮最多开一个在项目文件夹里干活的会话。`standing` 里用户说了不开的（「先别开新的」「做到 Step 12 为止」）照它办；记着当前 step 已回滚、还在等用户说怎么重做的，同样不开。

项目文件夹**有会话在用**（`threads` 里有 `where` 是 `root` 的一项）：

1. 那一项是当前 step 的 execute，当前 step 审查做完了，有下一个 step、它的 plan 还没开始，`threads` 里也没有它的 plan 会话：开下一个 step 的**提前 plan**（在另一份代码副本里）。它和当前 step 的验收同时进行；用户验收时改的东西，plan 定稿时会补进去
2. 其余：不开

项目文件夹**空着**（`threads` 里没有 `root` 的一项）时，先确认两件事，有一件不满足就不开：

- **真的空着**：`.claude/workflow-phase` 不存在，`git status --porcelain` 没有输出。不满足：有别的会话在用这个文件夹，或上一个会话留下了没做完的东西；把看到的告诉用户
- **没有别人在做当前 step**：当前 step 的 plan 写到一半（「（决议）」），或写代码开始了，而 `threads` 里没有它对应的会话：多半是用户自己开的会话在做（等验收、等 CI 时工作树看起来也是空的），或以前的会话断了。问用户是他在别处做着，还是要本会话接手。回答记进 `standing`（「Step 12 用户自己在做」或「Step 12 由总会话接手」），之后不再问：他自己在做的，等他说做完；接手的照下面的开，新会话按它 skill 的「续接」从 git 接上

确认后：

3. 当前 step 的 plan 已定稿：开它的 **execute**。`pending` 里的事等它合并后再做：这时改路线图，改不到这份已经定稿的 plan。例外：路线图里它已经被标了「需重跑 plan」（用户在别处改过路线图）的不开，告诉用户这份 plan 要先重做，问是现在开 plan 会话重做（`plan step {N}`，第一行后面接「路线图改过，重做受影响的部分」），还是照现在的 plan 做；回答记进 `standing`，之后不再问
4. `pending` 不为空，`threads` 里又没有当前 step 的 plan 会话：开第一条对应的 `roadmap` 或 `hotfix` 会话，开出后从 `pending` 删掉这一条。当前 step 的提前 plan 还在做的先照第 6 条等它：路线图在它定稿前后改，它都接不上
5. 没有当前 step：路线图走完了，或下一个 milestone 还没拆出 step。告诉用户；要接着做，在本会话说一声拆哪个 milestone，按下文记进 `pending`
6. 当前 step 的 plan 还没开始，或写到一半而用户让本会话接手：`threads` 里有它的 plan 会话（提前 plan 还在另一份代码副本里做）就等，没有就开它的 **plan**
7. 当前 step 的 plan 是待定稿：开它的 **execute**，它开头会定稿（路线图里它被标了「需重跑 plan」的，定稿时会问用户）

**怎么开**：`t3_thread_launch`，只设下面四项，其余不设：

| 开什么 | `title` | `message` 第一行 | 模型与档位 | `workspaceStrategy` |
|---|---|---|---|---|
| plan | `Step {N} plan：<路线图里的标题>` | `plan step {N}` | 表里 plan 一行 | `{"type": "root"}` |
| 提前 plan | 同上 | 同上 | 同上 | `{"type": "worktree", "baseRef": "origin/main", "startFromOrigin": true}` |
| execute | `Step {N} execute：<标题>` | `execute step {N}` | 表里 execute 主会话一行 | `{"type": "root"}` |
| roadmap、hotfix | `roadmap：<一句话>`、`hotfix：<一句话>` | `roadmap <用户的原话>`、`hotfix <用户的原话>` | 不设，跟本会话一样 | `{"type": "root"}` |

- 模型与档位：`modelSelection` 写 `{"instanceId": "<第零步取的 inheritedProviderInstanceId>", "model": "<模型 id>", "options": {"effort": "<档位>"}}`，取自 CLAUDE.md「模型与档位」表
- `message` 第一行后面可以接用户对这个 step 说过的要求（特殊关注点、代码审查的档位）。第二行固定 `本会话由总会话开出：<本会话的编号>`：plan 与 execute 的 skill 凭这一行在停下等用户之前、做完之后给本会话回报
- roadmap 与 hotfix 的 skill 没有回报这一步，`message` 加第三行：`给上面这个编号回报（T3 Code 的 t3_thread_send）：每次停下问用户之前发「roadmap：在等用户」，做完之后发「roadmap：做完了」，判断不该做或没做成、要结束之前发「roadmap：没做成：<原因>」；hotfix 的把 roadmap 换成 hotfix。要问用户的照常在本会话直接问。`
- 开完把返回的 `threadId` 与 `link` 记进 `threads`，`state` 写 `running`

## 第三步：告诉用户

每一轮结束前说一段，按 CLAUDE.md「沟通风格」的汇报顺序，用产品语言，没变化的不重复；说到某个会话一律用它的 `link`。

1. 结论一句：现在做到哪个 step 的哪一步，有几件事等你
2. 这一轮的变化：刚合并的（照那个会话回报里的一两句，写用户现在能做什么）、刚回滚的（做出来的留在哪个分支、等你说怎么重做）、刚开的会话
3. ⚠️ 卡住的 step 与原因
4. ❓ 等你的：每个 `waiting` 的会话一行，写哪个 step、等你做什么。回答问题与验收的给会话链接，写明点进去直接说；等你合并 PR 的给 PR 地址（在那个会话的回报里），写明合并后回本会话说一声
5. 👉 下一步；没有事等用户时写「不用管，有事我会说」。该提醒压缩时（见「压缩」）加在这里

说完结束本轮，等 step 会话的回报或用户说话。不轮询，不定时自己醒来。

## 用户在本会话里说的话

- **问进度、说 PR 合并了、说某件事做完了**：做第一步，照第二、三步往下
- **回答某个 step 的问题、提验收意见、说「功能可以了」**：不转达。告诉用户去那个会话说，给链接
- **回滚过的 step 怎么重做**：用户说了哪里偏了、这次要怎样，从 `standing` 删掉那一条，照第二步开它的 plan，用户的话接在 `message` 第一行后面；要先改它的范围的记进 `pending`
- **排工的要求**（做到哪为止、先别开新的、接着开、某个 step 的特殊关注点或代码审查档位）：改 `standing`，再从第一步做
- **新需求、调顺序、拆 milestone、小改动**：记进 `pending`，一条写成 `roadmap：<原话>` 或 `hotfix：<原话>`（够不够得上 hotfix，由那个会话按 `/hotfix` 的适用判据定）。告诉用户它什么时候做：项目文件夹空着、当前 step 既没有定稿的 plan 也没有正在写的 plan，这一轮就开；否则排在当前 step 合并之后。用户等不了的，请他自己在另一份代码副本里开会话跑

## 压缩

本会话一直开着，context 会越积越多；本会话看不到自己用了多少，由用户来压缩。`merged` 达到 5 之后，每合并一个 step，在第三步的 👉 里提一句：已经连着做完几个 step，建议现在在本会话里 `/compact`。会话编号不变，step 会话的回报照样收得到；压缩后 SessionStart 的 hook 把 `merged` 归零，并提示重新调用 `/advance`，从状态文件与 git 接上。不因为用户没压缩而停下开会话。5 这个数只由用户改。

## 没有 T3 Code 时

开不了会话，本会话只排工、不写状态文件：做第零步第 4 条（不查 `.gitignore`）与第一步第 1、2 条，告诉用户现在该跑哪一句、在哪跑。当前 step 的 plan 还没开始或写到一半的是 `/plan-step {N}`，待定稿或已定稿的是 `/execute-step {N}`，都在项目文件夹里新开会话跑；当前 step 审查做完、在等验收时，另可以在另一份代码副本里开会话跑下一个 step 的 `/plan-step`。用户说跑完了，重做一遍。
