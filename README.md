# claude-workflow

Claude Code 项目工作流脚手架：bootstrap 读一份项目简介搭好架子；之后 **Plan → Execute** 两阶段循环，配 hotfix 与 roadmap 两条快速通道。plan 写完把要你定的事一次问完；之后写代码、审查、CI 由一个主会话依次交给子会话连着跑完，你验收后主会话自己收尾、合并 PR。人只在回答 plan 的问题和验收时出现。另有一个可选的总会话（`/advance`），按路线图一个 step 接一个 step 地开会话。

源自一个 10 周 / 26 step / 137 commit 的生产项目（Electron + FastAPI 桌面应用，OCR / 本地 LLM / 模型训练三类重集成）的完整实践，并按实践教训做了系统性修订：plan 不写实现代码、文档只写当前状态、信息写到消费点、阶段纪律由 hooks 确定性强制。之后在另一个生产项目上继续迭代，把 execute 到建 PR 这一段改成了现在的自动流程。目标场景：中大型项目起步时搭好架子，把项目拆成线性的 step，step 之间把握大方向不跑偏。

## 核心理念

- **文档都是写给 Claude 的**：你一份都不用打开。`OVERVIEW.md` 是各阶段向你汇报现状与进度的依据，其余是 Claude 的记忆；所以只写某个阶段会读的，没有阶段读的不写（过程记录、做完的 step 的清单都在 git 里）
- **Claude 先看全局，再逐层深入**：ARCHITECTURE 随根 CLAUDE.md 在每个 session 启动时自动加载，其中的系统地图一眼看全所有功能在哪、负责什么、依赖谁；进入某个功能的代码时，该功能的域笔记再自动加载
- **知识先放进代码**：代码只有 Claude 读，所以类型、命名、测试名和少量注释承担大部分说明，放不进代码的才写文档
- **确定的判断交给脚本**：一个 step 做到哪了、该从哪一步接着做，哪几份文档超了报警线，execute 改写了哪些已有规范，由带自测的脚本回答（`scripts/step-status.cjs`、`scripts/doc-load.cjs`），skill 里只留「跑它、照它报的做」；交出去的子会话还在不在跑、对话摘要里的事这类判断不了的才留给文字
- **规矩先做成检查**：「以后写这类代码必须怎样」，测试或 lint 拦得住、漏了后果重或反复犯的，由定下它的那一段当场写成检查，不写文字；检查不占每次会话的读入量，也不会过期
- **谁写的代码，谁写它的文档**：放不进代码的知识由写那段代码的会话在同一个 commit 里写进域笔记、规范或 ARCHITECTURE，审查时核对，不经别的会话转述
- **文档只写当前状态**：决定被推翻就改写，不留删除线；过程与理由在 commit 正文，历史交给 git
- **信息写到消费点**：给后续 step 的提示写进它所属 milestone 的前置提示文件，功能知识写进功能目录，后续 session 不翻历史
- **读取成本不随项目增长**：启动时只带固定上限的全局文档，plan 只读本 step 的路线图条目、留给它的前置提示和相关代码，历史 step 文件没有人读
- **Plan 描述行为与契约，不写实现代码**；「范围外」和「范围内」同等重要，防越界是这套流程的核心价值
- **Execute 的权威输入是 step 文件，不是对话**；每一段、审查各在一个干净 context 的子会话里做，交接只靠 git commit 与 step 文件
- **验收先写成测试，用户只看审美**：plan 给每条验收标准标明验证层级，功能性行为默认自动化测试；各段过放行门（测试绿、没有做不到的验收项、没有大偏离、测试检查查出的都处理过）就自行提交，全部写完、审查与 CI 都过了之后用户验收一次
- **人只在该出现的地方出现**：plan 写完后回答要你定的问题，审查与 CI 过了之后验收；PR 由 Claude 合并（可以关掉）；其余步骤之间主会话接着往下做，不停下问要不要继续
- **小事 Claude 定，验收时列出**：用户看不到的实现细节直接定；界面上有先例或有易用性理由的照做并记下；写代码与审查里原先要问用户的事按推荐定，验收时逐条列给用户，不同意的当场改。审美与偏好上拿不准的也逐条列，其余只报条数
- **写代码的会话拥有代码**：Plan 只管功能与行为，代码怎么组织由 Claude 定，碰到重复就合并、结构挡路就先理顺，整理不改变行为
- **审查与 CI 在你验收之前自动跑完**：范围审查、测试检查、代码审查、对修改的复查、需要时的安全审查依次做，查出的当场修；CI 在 step 分支上通过后才请你验收，你看到的就是要合并的那一份
- **阶段纪律由 hooks 确定性强制**，不止靠模型自律
- **汇报用产品语言、固定顺序**：进展与总结只讲用户能看到什么，已定的结论与现状在上，要用户看和决定的在下，👉 下一步收尾；技术细节进 commit 正文与给 Claude 的文档
- **PR 写给人核对**：正文和阶段汇报同一套分段，各段一两行：一句话结论、用户能看到什么不同、和计划不一样的地方（有才写）、✅ 验收、⚠️ 合并风险与遗留；commit 清单 GitHub 已按阶段列出，不重复。step、hotfix 与路线图改动建的 PR 都用这个格式，写在根 `CLAUDE.md`「Git 约定」里

## 快速开始

### 新项目

1. GitHub 上点 **Use this template**（或 clone 后删 `.git` 重新 `git init`）
2. `/bootstrap <项目简介或文件路径>`：读你给的简介（brief / PRD / 备忘 / 口头描述都行），缺的一次问完，然后实例化 OVERVIEW 与 ARCHITECTURE、按技术栈生成代码规范 rules 与 CI、产出 Step 0 plan。事先写好了产品说明、技术方案或设计稿的，放在约定的位置它会直接采用，详见下面「项目启动」
3. Review milestone 划分、Milestone 1 的 step 与 Step 0 plan，然后 `/execute-step 0` 做出能跑的空项目。bootstrap 只用这一次，确认时可以让它把自己删掉
4. 之后每个 step 循环：

```text
/plan-step N         → 读代码、写完 Plan → 把要你定的事一次问完（没有就直接定稿）
/execute-step N      → 主会话依次交出各段 → 审查（查出的自己修）→ CI → 你验收（要改的当场改）
                       → 收尾，建 PR 并合并

/hotfix <描述>       （小改动：typo / 一行修复 / 依赖 bump，不走这两个阶段）
/roadmap <变更描述>  （新需求 / 砍功能 / 拆 milestone / 合并拆分 step / 调顺序 / 中途插入 step，编号如 10a）
/advance             （可选，要 T3 Code：总会话按路线图一个接一个地开上面两种会话，见「总会话」）
```

`/execute-step N Pk`（只做一段）、`/execute-step N review`（只做审查）可以单独手动跑。`/compress-docs`（文档超过报警线时压缩）平时不用自己跑：一个 step 改过的文档里有超线的，execute 主会话在合并后把它交给子会话；想把整个项目里超线的都压一遍时手动跑。

**全自动需要 T3 Code**：主会话「交给子会话」用的是 T3 Code 的工具（`delegate_task` 等）。在普通 Claude Code 里流程同样能走完，只是每次交出改成主会话请你新开会话跑一句命令（如 `/execute-step N P1`、`/execute-step N review`、`/compress-docs`），跑完回主会话说一声。总会话 `/advance` 只能在 T3 Code 里用：它靠 T3 Code 开会话、收会话的回报。

**PR 由 Claude 合并**：根 `CLAUDE.md`「Git 约定」里有一行「自动合并：已许可」，CI 通过、你验收过的 PR 由 Claude 合并。删掉这一行，就改回每个 PR 你自己合并；自己合并时用 merge commit，不用 squash 或 rebase：流程凭 main 上那个 `Step N Close` commit 与 step 分支是否已合入来认这个 step 合并了没有，squash 之后两样都认不出，下一个 step 会被挡住。

斜杠形式是确定性调用，自然语言形式（`plan step 3`）同样有效，两种都可以在后面追加补充说明。

**版本要求**：Claude Code 2.1.337 及以上。`scope-review`、`test-check` 两个审查 skill 用 `context: fork` 加 `background: false`（调用等结果返回才结束），在这个版本上实测；其余用到的是 skill frontmatter 的 `when_to_use` / `arguments`、path-scoped rules、skill 占位符（2.1.198 起）。另需装好并登录 `gh`：等 CI 与建 PR 用它。

### 已有项目

只支持按功能分目录的项目；代码按层分目录的（见「域怎么划分」）用 `legacy-by-layer` 分支的旧版，那一版不再更新。

把 `CLAUDE.md`、`.claude/`、`docs/planning/` 与 `scripts/` 下的六个脚本（`ci-wait.sh`、`ci-code-hash.sh`、`doc-load.cjs`、`doc-load.test.cjs`、`step-status.cjs`、`step-status.test.cjs`）复制进项目（还没有 CI 的再带上 `.github/ci.yml.example`），跑 `/bootstrap`（会读取现状后实例化文档），技术栈以现有代码为准。已有 `CLAUDE.md` 或 `.claude/settings.json` 时**合并而非覆盖**：把本脚手架的 PreToolUse / PostToolUse / SessionStart 条目并入既有 hooks 数组。已有 CI 的，照 `.github/ci.yml.example` 开头改触发条件（推 main、`feat/step-**`、`fix/**` 时跑，四行 `paths-ignore`），workflow 文件名用 `ci.yml`。`.gitignore` 加上 `.claude/workflow-phase*`、`.claude/verify/` 与 `.claude/advance.json`。如果设置了 `claudeMdExcludes`，不要排除功能目录下的 CLAUDE.md，否则域笔记不会自动加载。

### 从旧版升级

按层分目录、域笔记用 `.claude/rules/<feature>.md` 的项目不要升到本版：新版的 skill 与 `planning-docs.md` 不再有这种写法，覆盖后 plan 与 execute 不再维护这些文件的 `paths`。这类项目停在 `legacy-by-layer` 分支的版本，之后自行维护。

用新版覆盖 `.claude/hooks/`、`.claude/skills/`、`.claude/rules/planning-docs.md` 与 `CLAUDE.md` 的工作流章节，包括末尾导入 ARCHITECTURE 的一节，并加上新版才有的 `.claude/rules/review-precedents.md`、`scripts/ci-wait.sh`、`scripts/ci-code-hash.sh`、`scripts/doc-load.cjs`、`scripts/doc-load.test.cjs`、`scripts/step-status.cjs`、`scripts/step-status.test.cjs`（保留项目自己的 rules 与 `settings.local.json`；旧版的「关于本项目」按第 12 条处理；`planning-docs.md` 里项目自己记的报警线例外不再保留，按第 21 条处理）。升级放在两个 step 之间做，进行中的 step 先按旧版做完并合并。然后开一个新会话，让 Claude 按下面的清单搬家，单独一个 PR：

1. `STEPS/STEP_NN_{discuss,plan,close}.md` 按 step 合并成 `STEPS/NN-<slug>.md`，依次放决议、Plan 两节，旧的 close 记录接在后面作「实录」存档，内容原样搬，不改写
2. `PROGRESS.md` 的 step 索引与 hotfix log 删除，git log 里有
3. 每个 `domains/<domain>.md`：删掉契约索引和表索引；决议与行为参考改写成当前状态，去掉删除线和被推翻的原文，放进对应功能目录的 `CLAUDE.md`；在 ARCHITECTURE「系统地图」为该功能加一行，写目录、技术职责、依赖；在 OVERVIEW「已有功能」为它写两三句产品语言，不写目录
4. OVERVIEW：核心概念移到 ARCHITECTURE；路线图变更日志删除；决议台账里未决的进「待决」，已决的写进 ARCHITECTURE 架构规则或域笔记，被推翻的删除；旧 close 记录里仍未处理的遗留写进目标 step 的「前置提示」（位置见第 23 条）
5. ARCHITECTURE 的 ADR 改为「架构规则」：删掉删除线条目，被推翻的只留新结论；目录结构只留顶层与分层惯例；其余写法按第 12 条
6. 项目已有的各层代码规范 `.claude/rules/<layer>.md` 补上或同步「注释与测试」一节，内容照 bootstrap skill 第四步
7. 删除 `PROGRESS.md`、`domains/`、`STEPS/README.md`
8. `.gitignore` 加 `.claude/verify/`。有 UI 但还没有 e2e 框架的项目，下一个 UI step 的 plan 把「e2e 框架就位」纳入范围内；在那之前 UI 的功能性验收用 `[实测]`
9. OVERVIEW「路线图」改为 milestone 与 step 两层：开头说明与格式注释换成新版模板的；现有 step 条目按产品目标归入 milestone（数字编号，带状态行），还说不清的后续范围写进所属 milestone 的「待拆」；「已完成」表按第 26 条删
10. `CLAUDE.md` 删掉「语言」一节（已移到用户级 `~/.claude/CLAUDE.md`），「沟通风格」换成新版的一节
11. 删除 `.claude/skills/discuss-step/`：discuss 已并入 plan（要你定的事由 plan 写完后一次问完），用新版覆盖不会删掉这个旧目录。残留的 `discuss` 阶段标记不再生效，按需 `rm .claude/workflow-phase`
12. ARCHITECTURE 精简，按下面「ARCHITECTURE 精简」的步骤做
13. 域笔记精简，按下面「域笔记精简」的步骤做，在第 12 条之后
14. 确认 `.claude/hooks/package.json` 存在，内容为 `{ "type": "commonjs" }`，逐个复制 hook 文件覆盖的会漏掉它。项目根 `package.json` 设了 `"type": "module"` 时，缺了它 hook 一启动就因 `require is not defined` 退出，Claude Code 把这种退出当作放行且不提示，阶段拦截等于没有。补上后在项目根跑三个 hook 自测
15. OVERVIEW 开头定位句下加一行 `不做：…`，从原需求文档与已有决定里取产品明确不做的事，每条带半句原因，没有写「暂无」；`/roadmap` 加需求时会对照它。设计稿不是带组件库的 HTML 格式的（没有 `tokens.css` 与页面对照表），execute 不会去维护它的组件库
16. 删除 `.claude/hooks/clear-phase.js`（用新版覆盖不会删掉它）；`.claude/settings.json` 里 SessionStart 的 `startup|clear` 一条改成 `node "$CLAUDE_PROJECT_DIR/.claude/hooks/announce-phase.js" new`，删掉 `env.CLAUDE_CODE_ENABLE_TODO_TOOLS`（skill 不再用任务清单工具）。改完在项目根跑三个 hook 自测
17. CI 改到合并前跑：`.github/workflows/ci.yml` 的触发改成推 main、`feat/step-**`、`fix/**`，加上 `docs/planning/**`、`.claude/**`、`CLAUDE.md`、`**/CLAUDE.md` 四行 `paths-ignore`，去掉 `pull_request` 触发（否则建 PR 后同一份代码再跑一遍）；workflow 文件名不是 `ci.yml` 的改名，或改 `scripts/ci-wait.sh` 里的名字
18. 各层代码规范的「注释与测试」一节照 bootstrap skill 第四步的新版补齐，新增四条：一条行为只在最低一层测全、测试数据要让错的实现失败、只断言「没有」的要有正向断言、过期的测试按 bug 处理。测试检查只按这一节判
19. OVERVIEW「路线图」开头讲 step 大小的那一句换成新版模板的（按功能拆、装到接近约 6000 行）
20. 量读入量（先量一次）：在项目根跑 `node scripts/doc-load.test.cjs` 确认通过，再跑 `node scripts/doc-load.cjs --all`，它列出读写代码时自动带进的每一份文档与字符数、带进最多的一个文件、`paths` 匹配不到任何文件或写成裸目录的 rule。把这次的数记下来，第 22 条做完后再量一次
21. 报警线统一（数见新版 `planning-docs.md`「压缩」开头）：各层代码规范与其他文档同一条线，另有一条管读写单个文件带进的总量；压缩时不再调高，也不给单个文件记例外。`planning-docs.md` 用新版覆盖后，原来调高过的线与记下的例外都不带过来。超线的文件按 compress-docs skill 末尾「压缩的规则」处理：先压，压不动的拆开（代码规范按第 22 条拆）；拆开后仍超的不删仍在生效的约束，在 PR 里写明哪一份仍超多少
22. 各层代码规范按文件类别拆开：每份 `<layer>.md` 只留改这一层任何文件都要用的（技术选型、类型、错误处理、日志、命名、测试约定、「注释与测试」、「设计稿」）；只在改某一类文件时才用的节（e2e 用例的写法、迁移的写法、测试辅助件的用法、抄下来的 design tokens 与组件清单等）挪进 `<layer>-<主题>.md`，`paths` 只写这类文件，`<layer>.md` 末尾留一句指路，判据见 bootstrap skill 第四步。同时核对每份 `<layer>.md` 的 `paths`：写全这一层的文件（含测试与 e2e 用例），又不盖到别的层，前后端文件在同一个功能目录里的按文件类别写、不写整个功能目录；`paths` 里的裸目录改成 `<目录>/**`。逐份做，每份一个提交，做完派一个不带本会话上下文的 subagent 对照改前版本核对：每一条都还在，挪走的在去处找得到，`paths` 盖得住它管的文件。全部做完再跑一次 `node scripts/doc-load.cjs --all`：前后两次的数写进 commit 正文；仍有文件带进的文档超过单个文件那条线的，按新版「压缩」收窄 `paths` 过宽的那一份；匹配不到文件的 rule 改 `paths` 或删
23. OVERVIEW 瘦身，三件事各一个提交，写法见新版 `planning-docs.md`「OVERVIEW 与前置提示」。一、路线图里每个 milestone 与 step 条目的「前置提示」行搬进 `docs/planning/MILESTONES/MM-<slug>.md`，每个没完成的 milestone 一份，分「整个 milestone」与各 step 的小节；搬的时候按 compress-docs skill「压缩的规则」里前置提示文件那一条清理：已落实的删，已成现状的决定写进域笔记、ARCHITECTURE 或「已有功能」后删，哪天改过第几条这类经过不留；做完派一个不带本会话上下文的 subagent 对照改前的 OVERVIEW 核对，每条提示要么在新文件里、要么在它被写进的去处、要么确属已落实。路线图开头的格式注释还在的，换成新版模板的。二、「已有功能」每条压回两三句、不超过新版规定的字数，只留用户现在能做什么与明显的限制；删掉的细节 git 里都在。三、「待决」超过新版规定条数的，把全部条目分成「看起来已落实」「仍未定」「待验收」三类列给你，由你定每条去留，Claude 不自己删。做完跑 `node scripts/doc-load.cjs --all`，它会报 OVERVIEW 各节、「已有功能」每条与「待决」的数
24. 流程改成了「plan 写完再问、审查在验收之前、验收后自动合并」，并多了总会话。`.gitignore` 加 `.claude/advance.json`；加上新版才有的 `.claude/skills/advance/`；`.claude/rules/review-precedents.md`「范围审查」一节里关于「用户验收」的两条按新版改（审查时用户还没验收）。根 `CLAUDE.md` 换成新版的工作流章节后看两处：「Git 约定」里「自动合并：已许可」一行，不想让 Claude 合并 PR 就删掉；「模型与档位」表按手上能用的模型改。OVERVIEW 路线图的格式注释换成新版的（step 条目多了「先讨论」一行）。改完在项目根跑三个 hook 自测
25. 启动前的三个 skill 移出了本脚手架：删掉 `.claude/skills/product/`、`.claude/skills/design-draft/`、`.claude/skills/tech-stack/`（用新版覆盖不会删掉这三个旧目录）。项目里已有的 `docs/brief/` 与 `docs/design-reference/` 照留，plan 与 execute 照旧读设计稿、维护组件库。已经跑过 bootstrap 的项目，bootstrap skill 也用不上了：对 Claude 说「删掉 bootstrap」，它连同 `CLAUDE.md` 里讲启动的几处一起删、提交（做法在 bootstrap skill 末尾）；以后每次用新版覆盖 `.claude/skills/` 都会把它带回来，升级完再删一次
26. close 阶段取消。验收通过后由 execute 主会话自己收尾（从路线图删掉这个 step、记前置提示与待决、建 PR、合并）；放不进代码的知识由写代码的段随代码写、审查时核对；文档压缩改成单独的 `/compress-docs`，这个 step 改过的文档超线了才在合并后跑。进行中的 step 先按旧版做完并合并再升级。删掉 `.claude/skills/close-step/`（用新版覆盖不会删掉这个旧目录），加上新版才有的 `.claude/skills/compress-docs/`；残留的 `close` 阶段标记不再生效，按需 `rm .claude/workflow-phase`。根 `CLAUDE.md` 换成新版的工作流章节后看「模型与档位」表：「收尾」一行改成了「压缩文档」。OVERVIEW 删掉「已完成」表（记录在 git 与 `STEPS/` 里），开头的注释换成新版模板的；step 文件里已有的「实录」节照留，新的 step 不再写。`.claude/rules/review-precedents.md` 开头一段换成新版的（各阶段不再自动往里加）。`.claude/skills/execute-step/` 现在是四个文件（`SKILL.md` 与 `main.md`、`segment.md`、`review.md`），覆盖时整个目录带上。加上新版才有的 `scripts/step-status.cjs` 与它的自测，`scripts/doc-load.cjs` 用新版覆盖：各 skill 现在靠这两个脚本判断 step 做到哪了、哪几份文档超线、execute 改了哪些已有规范。`planning-docs.md` 用新版覆盖后，报警线只在「压缩」开头「报警线：…」那一行，项目改过数的把数填回这一行；execute 的阶段标记下 hook 现在也拦着这份文件。改完在项目根跑三个 hook 自测。项目自己的子笔记里写着「execute 写不了…由 close 写进来」的句子已经不成立，删掉。现有的文档不会因此变少：不带参数的 `/compress-docs` 只处理超过报警线的那几份，没超线的不动；要把每一份都逐条清一遍，得另外安排一次整理

第 3 到 5 条是改写，让 Claude 在 commit 正文列出删除与合并清单，审这份清单即可。第 12、13、21、22 条与第 23 条的第一件事由独立的 subagent 核对，不需要你审；第 23 条的第三件事要你定。

#### ARCHITECTURE 精简

ARCHITECTURE 每个 session 都会加载。目标是去掉 Claude 不是每次都要用的内容，留下的写得短而准，挪走的知识一条不丢。不以字数为目标：已经低于 1 万字符、仍有冗余的，继续删。格式以 `.claude/rules/planning-docs.md`「ARCHITECTURE」一节为准。

1. `wc -m` 记下改前字符数，另存一份改前的 ARCHITECTURE 到仓库外，给第 5 步用。根 `CLAUDE.md` 旧版的「关于本项目」也一并处理：定位与 ARCHITECTURE「概述」重复的删掉，其余按下表归类，然后删掉这一节
2. 每一节、每一条归入下面一类：

   | 类别 | 判据 | 处理 |
   |---|---|---|
   | 留下 | 每个 session 都要用，又不能从代码和配置一眼看到 | 按 planning-docs 的格式改写 |
   | 挪走 | 只在改某一层或某几个功能的代码时才用 | 技术栈 → 各层代码规范；只约束几个功能的规则 → 正文合并成一份 `.claude/rules/<规则名>.md`，`paths` 覆盖索引里列出的每个功能，ARCHITECTURE 留索引行，各功能怎么落实可留在各自域笔记；各功能域笔记里与它重复的段落这里不删，留到第 13 条由那里的核对把关；只约束一个功能的 → 该功能的域笔记，不留索引；规则里的实现细节 → 每个功能都要用的进层规范，只和一个功能有关的进该功能域笔记，只和一处代码有关的进代码注释；指向不会自动加载的文件（如设计稿目录）的指路 → 最相关的层规范 |
   | 删除 | 代码、配置、目录一看就知道的（目录树、字段名、枚举值、rule 文件 `paths` 里已有的文件清单）；Step 编号；指向 rule 文件或域笔记的指路（读到相关代码时会自动加载；「改这里要连带看另一个功能」不算指路，按局部规则处理）；Claude 默认就会做的指令（如避免过度设计）；与别处重复的 | 直接删 |

3. 复核「挪走」：约束每个 step 都会写的代码的规则（如状态由谁写入、断点续跑、对外分数口径）留在全局。挪进只覆盖几个文件的 rule 文件后，新写的代码读不到它
4. 挪走的内容在同一个提交里写进目标文件。目标文件已有的逐句对照，不重复写；两处说法不一致时以代码为准
5. 独立核对：派一个不带本会话上下文的 subagent，给它改前的 ARCHITECTURE 和本次全部改动，逐条确认改前的每条约束都能在改后的 ARCHITECTURE、rule 文件或域笔记里找到；归入「删除」的，逐条对照第 2 步的删除判据，不符合的补回。补回后再核对一遍
6. commit 正文写：改前、改后字符数；「挪走」清单，每条写内容与去处；「删除」清单，每条一行原因；核对结论

#### 域笔记精简

域笔记在读到该功能任一文件时加载。目标同上：去掉碰这个功能时不需要的内容，挪走的一条不丢。写法以 `.claude/rules/planning-docs.md`「域笔记」一节为准。逐个功能做，每个功能一个提交。

1. `wc -m` 记下改前字符数，另存一份改前的笔记到仓库外
2. 每条归入一类：

   | 类别 | 判据 | 处理 |
   |---|---|---|
   | 留下 | 跨文件的行为、有取舍的决定与否决的方案、实测数据、踩坑、外部依赖改造点、已知缺陷 | 按 planning-docs 的写法改写；实测数字保留测量条件，用户拍板的决定写明 |
   | 挪走 | 只和一处代码有关的「为什么」 | 写成那段代码的注释；注释里已有同样内容的直接删 |
   | 挪走 | 约束几个功能的规则 | 正文合并成一份 `.claude/rules/<规则名>.md`，ARCHITECTURE 加索引行 |
   | 挪走 | 只在部分文件用到的（前端特有、外部包改造点） | 加载范围更窄的笔记或 rule 文件 |
   | 挪走 | 打算做的事、还没验收的行为 | 打算做的事进目标 step 或 milestone 的「前置提示」，没有目标的进 OVERVIEW「待决」；没验收的进「待决」，写成「待验收」，用产品语言写明预期结果 |
   | 删除 | 代码能看到的常量、键清单、公式、函数做了什么；Step 编号；指向在同一场景下会自动加载的文件的指路（「改这里要连带看另一个功能」不算指路，留下或写成局部规则）；与 ARCHITECTURE、层规范或局部规则文件重复的 | 直接删 |

3. 挪走的内容在同一个提交里写进目标文件。新建 rule 文件的 `paths` 要核对到真正读写这些数据的文件，不按文件名猜
4. 独立核对：派一个不带本会话上下文的 subagent，给它改前的笔记与本次全部改动，逐条确认：留下的意思没被改弱；挪走的在去处找得到；删掉的符合判据，说「代码注释里有」的要打开代码核实，说「与某文件重复」的要打开该文件核对，本功能特有的细节没被一起删；新 rule 文件的 `paths` 覆盖所列功能。不符合的补回后再核对一遍。试改 autograder 的标注笔记时，第一遍自己改丢了 5 条、改弱 4 条，都是这一步查出来的
5. commit 正文写法同上

## 项目启动

`/bootstrap` 一个命令：读你给的简介，缺的一次问完，产出 OVERVIEW、ARCHITECTURE、各层代码规范、CI 与 Step 0 plan；你 review 路线图与 Step 0 plan 后提交，接着跑 `/execute-step 0`。

- **事先备好的输入放在约定的位置**，bootstrap 有就读、直接采用，没有就问：

  | 位置 | 内容 | bootstrap 拿它做什么 |
  |---|---|---|
  | `docs/brief/PRODUCT.md` | 产品说明，分节：定位、用户与场景、核心名词、功能、不做什么、约束、待定 | 功能成为 milestone 与 step 的目标；核心名词进 ARCHITECTURE「核心概念」；「不做什么」进 OVERVIEW 开头，`/roadmap` 加需求时对照 |
  | `docs/brief/TECH.md` | 技术方案，分节：形态与平台、技术栈、测试工具、样式系统、整体结构决定、部署与发布、开发方式、待定 | 各层代码规范、CI、初始架构规则、Step 0 plan |
  | `docs/design-reference/` | 设计稿 | 前端代码规范的「设计稿」一节；Step 0 把样式数值接进代码 |

  怎么产出这三份不在本脚手架里：以前的 `/product`、`/design-draft`、`/tech-stack` 已移出，手写或别的 skill 产出的都行，没有按上面分节写的 bootstrap 按内容找。
- **设计稿两种格式**：带组件库的 HTML 设计稿（`tokens.css` 放全部样式数值，`components.css` 与 `components.html` 放公用组件，`pages/` 一页一文件，`README.md` 有页面对照表与组件表），plan 与 execute 按页面对照表读对应页面稿，execute 随代码维护组件库；其他格式（Figma 导出、截图），bootstrap 把用到的样式数值与组件清单抄进前端代码规范，之后不维护设计稿本身。
- **生命周期不同**：`docs/brief/` 两份只给 bootstrap 用一次，之后需求变化走路线图，技术约定以代码规范为准；`docs/design-reference/` 在每个做界面的 step 都会被读。
- **不设阶段标记**：还没有代码要保护。也因此 resume / compact 后没有 SessionStart 提示，接着做时自己重新调用 `/bootstrap`。
- **开工后设计稿由 execute 随代码维护**（带组件库的那种）：新增组件库里没有的公用组件，或改了已有组件的样子、样式数值，在同一个提交里更新 `components.css`、`components.html`、README 组件表与 `tokens.css`，两边不一致时以代码为准。没有设计稿的页面，plan 写明按已有组件与样式做，视觉交给 step 验收时用户看。
- **用完可以删**：bootstrap 只用一次，但不自己删。它请你确认路线图时会提一句，你说删，它连同 `CLAUDE.md` 里讲启动的几处一起删，放进同一个提交；当时没删的，之后对 Claude 说「删掉 bootstrap」。不要自己动手删文件夹：没提交的删除会让 `/execute-step` 认为工作树不干净而停下。删了以后要重做，从 git 记录里取回。

## 两个阶段、两条通道与压缩文档

| 阶段 | 触发语 | 产出 | 纪律（hooks 强制） |
|---|---|---|---|
| Plan | `/plan-step N` | step 文件「Plan」节；要你定的事在写完后一次问完，答复写进「决议」节（路线图写明先讨论的 step 先问再写），没有要问的直接定稿；路线图对齐闸门。上一个 step 审查做完后就可以提前 plan | 只能写文档 |
| Execute | `/execute-step N` | 主会话依次交出：各段（代码 + 测试 + 随代码改的文档 + 设计稿组件库同步，过放行门自行提交）→ 审查与修改（含核对这个 step 写的文档）→ CI → 用户验收 → 收尾（主会话自己做：从路线图删掉这个 step、记前置提示与待决，CI 通过后建 PR 并合并）；commit 正文记偏离 / 临场决策 / 遗留 / 验收 | 段与审查**禁止**写 step 文件、OVERVIEW、前置提示文件与流程自带的两份规则（文档写作规则、审查判例） |
| hotfix | `/hotfix <描述>` | 小改动直接提交，文档有句子失效就顺手改 | 无标记 |
| roadmap | `/roadmap <描述>` | 路线图、待决与前置提示文件 | 只能写文档 |
| 压缩文档 | `/compress-docs`（step 改过的文档超线时，合并后由 execute 交出；手动跑压整个项目的） | 超过报警线的文档删、并、挪、拆，独立 subagent 核对；一个 `Workflow: 压缩文档` commit | 只能写文档 |

「文档」= `docs/planning/` + `.claude/rules/`。功能目录下的 `CLAUDE.md` 域笔记各阶段都可写。execute 的段与审查可以写文档里随代码改的两样：`.claude/rules/` 下的规范与局部规则（审查判例除外）与 ARCHITECTURE。总会话 `/advance` 不是阶段，没有标记，见下面「总会话」。

```mermaid
flowchart LR
    P["plan step N<br/>读代码，写完 Plan 节"] --> R{"有要你定的事"}
    R -->|有：一次问完<br/>答复写进决议| S["各段 P1…Pk<br/>子会话写代码<br/>过放行门自行提交"]
    R -->|没有：直接定稿| S
    S --> RV["审查子会话<br/>范围 · 测试 · 代码 · 安全<br/>查出的当场修"]
    RV --> CI["合入 main，push<br/>CI 在 step 分支上跑"]
    CI -->|没过，主会话修| CI
    CI -->|通过| V{用户验收}
    V -->|要改的，主会话改<br/>再审一轮、重跑 CI| V
    V -->|功能可以了| C["主会话收尾<br/>记路线图与前置提示<br/>建 PR 并合并"]
    C --> M["下一个 step"]
    C -.->|这个 step 改过的文档超线| Z["压缩文档子会话"]
```

### 验收层级与放行门

plan 给每条验收标准标明验证层级，execute 按层级逐条自检：

| 层级 | 含义 | 谁做 |
|---|---|---|
| `[自动]` | 写成测试，plan 写出测试名；功能性行为（点了之后发生什么、表单校验、路由、错误呈现）默认在这一层 | execute 写，CI 跑 |
| `[实测]` | Claude 用 e2e 框架的一次性脚本 / 浏览器工具 / curl / CLI 验证一次，产物不进 repo；只用于测试框架覆盖不到的集成点与实测数据，值得重复跑的升为 `[自动]` | Claude |
| `[手动]` | 只允许审美（视觉、动效、手感）与本机无法复现的真实外部环境；审美项 Claude 先截图到 `.claude/verify/`，审查与 CI 过了之后用户看图 | 用户 |

段退出验收只允许前两层，审美项统一放 step 级验收。每段自检后四条全满足才提交（放行门）：测试与类型检查 / build 绿；checklist 没有 ❌（待用户看的 👀 项不挡提交）；没有大偏离；测试检查查出的每一条都处理过（分了段的 step，每段提交前做一次测试检查）。「测试完全覆盖」的定义是每条验收标准都对应到一个通过的测试或一次实测，不用覆盖率。测试按「注释与测试」写，验收测试须在实现前因结果不符而失败过，「测试绿」才可信。

### Execute 的一趟

`/execute-step N` 起的是主会话。它只读 step 文件、git 记录与子会话的结果，自己不写代码（合入 main 的冲突、CI 没过的修复、验收时你要改的除外）。顺序：

1. **依次交出各段**：一次一段，每段一个子会话，做完按 git 判断（有这一段的 commit、工作树干净）。写代码途中碰到原先要问你的小事不停下，按推荐定、验收时列给你；照 Plan 做不下去时才停下，把为什么做不下去、建议的改法和对你的影响摆给你，你选定后它自己修订 plan、接着写
2. **交出审查**：一个子会话从头做到尾，见下面「审查」
3. **合入 main 与 CI**：合入最新的 main（有冲突先自己合），push，等 CI；没过主会话修
4. **汇报，等你验收**：现在能做什么、和 plan 不一样的地方、要你亲自看的截图，以及「等你过目」清单与「替你定的事」。这时可以在另一份代码副本里提前做下一个 step 的 plan
5. **验收中的修改**：你要改的主会话当场改；你回「功能可以了」后，对这批修改再审一轮、重跑 CI。要换方案、增减范围的不当场改：做出来的大体能用就排成后面的 step，整个方向偏了就回滚（不合并，分支留底，重新 plan 后重做），由你选
6. **收尾并合并**：主会话自己做。再合一次 main，从路线图删掉这个 step，把各 commit 正文里的「遗留」记进后面 step 的前置提示与待决，确认 CI、建 PR 并合并；只在合入 main 的冲突合不了、CI 没过、合并被拒时停下。这个 step 改过的文档里有超过报警线的，合并后交给一个子会话压缩，没有就不跑

主会话主要在这几处停下等你：等验收；子会话做不下去（照 Plan 做不下去、修不过去）；合入 main 的冲突自己合不了；CI 修过一次仍不过或排不上。

### 小事谁定

| 情形 | 谁定 |
|---|---|
| 用户看不到的：实现细节、字段改名、Plan 漏列的必要连带修改 | Claude 定，记进 commit 正文 |
| 用户看得到的呈现与交互：产品里有先例、设计稿有相近画法、只是措辞，或易用性上有理由定下来 | Claude 定，commit 正文里以 `[过目]` 标出 |
| 用户看得到、上面几种都不是、又有两种以上看起来不同的做法 | Claude 按推荐定，以 `[代定]` 标出，验收时逐条列给你，不同意的当场改 |
| 照 Plan 做不下去：方案更换、范围增减、契约或 schema 变化 | 停下，把为什么、建议的改法与对你的影响摆给你；你选定后 Claude 修订 plan、接着写 |

「等你过目」清单只逐条列审美与偏好上拿不准的（样子、位置、排法、动效、名称叫什么），其余只报条数，要看可以让它逐条列出。

### 审查

各段写完之后、你验收之前，一个审查子会话审整个 step 的改动，查出的问题自己修，原先要问用户的事按推荐定、验收时列给你：

1. **范围审查与测试检查**同时跑，用 `scope-review`、`test-check` 两个固定的只读 skill：前者对照整份 Plan 找漏做、多做、做错与 Plan 自相矛盾的地方；后者对照「注释与测试」找挡不住 bug 的测试。修完提交 `review fixes（范围与测试）`
2. **代码审查**：`/code-review <档位> origin/main...HEAD`，默认 `xhigh`，跑 `/execute-step` 时可以说别的档位。修完对这批修改再用 `medium` 审一轮
3. **安全审查**：触及鉴权、数据访问或外部输入解析的 step 再跑 `/security-review`，排在代码审查的修改之后
4. **文档核对**：这个 step 写的文档（域笔记、规范、ARCHITECTURE）逐条看：代码能回答的删掉，与代码对不上的改，Plan 列了没写的补上。改写或删掉已有规范条目的，范围审查逐条列出，Plan 或决议里找不到依据的改回。本 step 出过的错，能自动拦的当场写成测试或检查（要新装检查工具的才留给下个 step），其余值得记的写进代码规范
5. 全量测试、类型检查与 build 通过后提交 `review fixes（代码审查）`

你验收时要改的，主会话改完后同样用 `medium` 审一轮这批修改，再重跑 CI。

两个只读 skill 在「筛」那一步对照 `.claude/rules/review-precedents.md`，对上的不报。这份判例各阶段不自动往里加（被审的一方不给自己立判例，hook 也拦着）：某类情形反复被报、又反复判断不成立时，你说一声再加。

### 总会话（可选）

想让 step 一个接一个自己往下走，在 T3 Code 里开一个会话跑 `/advance`。这个会话一直开着，只做三件事：按路线图与 git 判断做到哪了；给下一件事开一个会话（当前 step 的 plan，plan 好了开它的 execute，合并后开下一个 step）；告诉你哪个会话在等你。

- **你在哪说话**：plan 的问题、验收都在那个 step 自己的会话里说，总会话只给你链接，不转达。在总会话里可以问进度、提排工的要求（「做到 Step 12 为止」「先别开新的」）、提新需求与小改动（它排到两个 step 之间，开一个会话做）
- **等你验收的时候不闲着**：当前 step 审查做完、在等你验收时，总会话在另一份代码副本里提前开下一个 step 的 plan
- **不碰代码**：它不读代码、不写代码、不切分支，只改自己的状态文件 `.claude/advance.json`（不进 git）。这个会话一直开着，context 会越积越多，什么时候压缩由你定：在 T3 Code 的 Settings → Appearance → Thread details 里打开 Context window 就看得到用量，觉得大了在这个会话里 `/compact`，压缩后它按提示重新读流程、从状态文件接上
- **不用也行**：plan、execute 的做法不因它改变，不开总会话时照旧自己开会话跑这两句

## 文档体系

### 六种文档

| 文件 | 内容 | 谁读 |
|---|---|---|
| `docs/planning/OVERVIEW.md` | 已有功能、路线图、待决 | plan 读本 step 的条目，roadmap，总会话；各阶段照它向你汇报 |
| `docs/planning/ARCHITECTURE.md` | 概念、约束、目录惯例、系统地图、架构规则 | 每个 session 启动时自动加载 |
| `docs/planning/STEPS/NN-slug.md` | 每 step 一个文件：决议、Plan | 当前 step 使用，合并后是存档 |
| `docs/planning/MILESTONES/MM-slug.md` | 前置提示：之前的 step 留给这个 milestone 后面的事，每个 milestone 一份 | plan 读「整个 milestone」与本 step 两节，roadmap；milestone 完成后删除 |
| 功能目录下的 `CLAUDE.md` | 域笔记：该功能放不进代码的知识 | 读到该功能的代码时自动加载 |
| `.claude/rules/*.md` | 按层的代码规范；只约束几个功能的架构规则 | 读到对应文件时自动加载 |

项目里可能另有两处启动前备好的输入，不在这六种之内：`docs/brief/`（产品说明与技术方案，bootstrap 用一次后不再更新）与 `docs/design-reference/`（设计稿，做界面的 plan / execute 按页面对照表读，execute 新增公用组件时更新组件库）。

`OVERVIEW.md` 是各阶段向你汇报现状与进度的依据，你不用自己打开：「已有功能」每个功能两三句、每条 300 字符以内；「待决」超过 30 条时 execute 收尾的汇报里列出最前面的 5 条请你定去留，不自己删；之前的 step 留给后面的提示（前置提示）不放在这里，放在每个 milestone 一份的 `docs/planning/MILESTONES/MM-slug.md` 里，写给 plan 与 roadmap。「路线图」分 milestone 与 step 两层：milestone 全程保留，完成的只留目标与完成记录；step 走到时再拆，完成后从路线图删掉，记录在 git（每个 step 一个 `Step N Close` commit）与 `STEPS/` 里，想看时间线问 Claude。中途因需求变化要插进来的 step 用字母后缀编号（Step 10 与 11 之间依次为 10a、10b），后面的 step 不用改号。

Claude 的读取路径分三层，每层都小、都是当前状态、都指向下一层：

1. **全局**：ARCHITECTURE 由根 CLAUDE.md 导入，启动即加载，不用任何工具调用。系统地图每个功能一行，写目录、一句话职责、依赖；架构规则只放全局的，只约束几个功能的放进 rule 文件，这里留一行索引。只写每个 session 都要用、又不能从代码和配置一眼看到的；1 万字符（约 7000–8000 token）是报警线。
2. **功能**：读到某个功能目录里的文件时，它的域笔记自动加载。只写碰这个功能就要用的：跨文件的行为、有取舍的决定、实测、踩坑、已知缺陷；只和一处代码有关的「为什么」写在代码注释里。8000 字符是报警线。同时加载的还有这一层的代码规范（`.claude/rules/<layer>.md`）；只在改某一类文件时才用的规范另成一份，碰到那类文件才读进。
3. **代码**：类型、命名、测试名和少量注释。

启动时多带一份只装每个 session 都要用的内容的 ARCHITECTURE，并不会让 session 变慢。慢的来源是 Claude 为了摸清情况连续打开文件、搜索，每一轮都要等；这份全局文档正好省掉这些摸索。

域笔记用的是 Claude Code 的原生机制：子目录里的 `CLAUDE.md` 不在启动时加载。Claude 读一个文件时，从根目录到该文件沿路每一级目录的 `CLAUDE.md` 都会注入，同级的其他目录不会；compact 后也会随读取重新加载（2.1.283 实测）。所以功能知识零启动成本，碰到哪个功能就只加载哪个功能的，也不需要任何索引。

### 域怎么划分

域的边界由目录结构决定，bootstrap 定一次，Claude 不在每个 step 重新判断：

- **功能目录就是域**。新项目按功能分目录、功能内部再分层，写进 ARCHITECTURE「目录结构」；新功能由 plan 在「范围内」指定新目录，execute 建目录的那一段把它加进系统地图。
- **放置规则只有一条**：知识写进包含它涉及的全部代码的最低一级目录。那是某个功能目录，就写进它的 `CLAUDE.md`；涉及多个功能，全局的写进 ARCHITECTURE，能列出只约束哪几个功能的写进 rule 文件、ARCHITECTURE 留一行索引。
- **只放一层**：沿路每一级都会加载，层数越多读得越多。笔记只放在功能目录，压缩后仍然太长才拆到子目录。
- **只支持按功能分目录**。代码按层分目录（`models/`、`services/`、`routers/` 各放所有功能）或框架强制按层（如 Rails）的项目没有功能目录可放笔记，本版不支持，bootstrap 读到这种布局会停下。支持按层分的最后一版留在 `legacy-by-layer` 分支，不再更新。
- **新代码与局部规则**：只约束几个功能的规则也只在读写它 `paths` 里的文件时加载，新功能、已有功能第一次做某类事都不在其中。plan 按 ARCHITECTURE 的索引判断新代码受哪几条约束，写进 Plan，并把新代码所在的文件加进 `paths`、所属功能加进索引；execute 开工前读这几条的正文，写完按实际文件核对 `paths`。

```text
backend/app/ocr/        一个功能目录就是一个域
  CLAUDE.md             域笔记
  router.py
  service.py
  models.py
```

### 信息去处

完整的表在 `.claude/rules/planning-docs.md`，要点：

- 用户可见的功能现状写 OVERVIEW「已有功能」，未决问题与还没验收的行为写「待决」
- 给某个后续 step 的提示（前置提示）写进所属 milestone 的前置提示文件里那个 step 的小节，尚未拆出的写进「整个 milestone」一节
- 已有功能的目录、职责、依赖写 ARCHITECTURE「系统地图」；涉及多个功能的规则，全局的写「架构规则」，只约束几个功能的写进 rule 文件并在 ARCHITECTURE 留索引
- 单个功能内放不进代码的知识写该功能的域笔记：跨文件的行为、实测数据、否决过的方案、外部依赖改造点、已知缺陷
- 技术选型与代码约定写进各层代码规范：整层都要用的进 `<layer>.md`，只在改某一类文件时才用的另成一份 `<layer>-<主题>.md`
- 过程（偏离、临场决策、遗留、验收、推翻了什么、路线图为什么改）只写 commit 正文：execute 主会话汇报与收尾时读，之后是存档
- PR 正文只给核对合并的人看，后续阶段不读，任何知识都不能只写在这里
- 决定须同时满足三条才写：撤回代价大、不知道背景的人会觉得奇怪或想改掉、当时有真实的备选
- 以后写代码要守的规矩，检查拦得住、又值得的，写成测试或 lint，不写文字
- 代码能回答的不写

### 代码里写什么

代码只有 Claude 读，判断标准只剩一条：这段文字能不能让下一个 session 少走几轮、少犯错。知识离「能被机器检查」越近越不会过期，所以按下表从上往下放：

| 层 | 放什么 | 会不会过期 |
|---|---|---|
| 命名、类型、schema、enum | 数据形状、取值范围、约束 | 不会，类型检查和运行时校验会发现 |
| 测试，测试名描述行为；lint 与类型上的检查 | 功能性行为与 edge case；要守、检查又拦得住的规矩 | 不会，过期测试就失败 |
| 代码旁的注释 | 故意为之、看起来像 bug 的写法的原因；会被其他功能调用的函数的契约 | 很少，和代码在同一个 diff 里改 |
| 域笔记 | 跨文件的行为、实测数据、否决过的方案、已知缺陷 | 可能，靠审查核对 |
| ARCHITECTURE | 系统地图、全局规则、局部规则的索引 | 可能，靠审查核对 |

复述代码的注释、教程式说明、长篇 docstring、注释掉的旧代码都不写。bootstrap 会把这套写法作为「注释与测试」一节写进每层的代码规范。

### 每个阶段读什么

| 阶段 | 读 |
|---|---|
| 任何会话 | 根 `CLAUDE.md` 与它导入的 ARCHITECTURE（启动时自动）；读到的代码所属功能的域笔记与 rules（自动） |
| plan | OVERVIEW 中本 step 条目与相关待决、所属 milestone 前置提示文件里「整个 milestone」与本 step 两节、相关代码、新代码受约束的局部规则正文 |
| execute | 主会话：本 step 文件与 git 记录，收尾时另定点读 OVERVIEW 与前置提示文件里要改的段落。各段：本 step 文件、前面各段的 commit 正文、相关代码、Plan 点名的局部规则正文。审查：本 step 文件、整个 step 的 commit 正文与改动 |
| 压缩文档 | `doc-load.cjs --over --all` 报出超线的那几份文档，核对时定点读它们引用的代码 |
| roadmap | OVERVIEW、受影响 milestone 的前置提示文件、受影响 step 的 Plan 目标 |
| hotfix | 不额外预读 |
| 总会话 | `origin/main` 路线图里各条目的标题与状态、git 记录、自己的状态文件；不读代码 |

没有阶段读历史 step 文件，这是读取成本不随 step 数增长的关键：execute 的收尾负责把后续需要的东西推到消费点。

### 压缩

文档写的时候不压缩：各段与审查随代码写，超了线照写。execute 主会话在收尾时、合并之前量一次这个 step 改过的文档：跑 `node scripts/doc-load.cjs --over`。这个脚本按 Claude Code 的加载规则算出会话开头固定读进多少、这个 step 改过的代码文件带进哪几份文档各多少字符、带进最多的是哪个文件，另报 OVERVIEW 各节的大小、「已有功能」每条的字符数、「待决」的条数与各份前置提示文件的大小。报警线只有一份，在 `planning-docs.md`「压缩」开头「报警线：…」那一行，脚本带 `--over` 时读这一行判断超没超；下面写的数是默认值。

这个 step 改过的 ARCHITECTURE 超过 1 万字符，或改过的域笔记、局部规则文件、各层代码规范与前置提示文件（每份 8000 字符）超线，或读写单个文件带进的文档超过 4 万字符、其中又有这个 step 改过的：主会话把这几份的名字记在收尾的 commit 里，PR 合并之后把 `/compress-docs` 交给一个子会话压这几份，不问你，也不卡合并。没有超线的 step 不跑；这个 step 没改过的文档不压，哪怕它超线。想把整个项目里超线的都压一遍，手动跑不带参数的 `/compress-docs`。

压缩只允许合并重复、删除被取代的条目（含代码能回答的）、把历史叙述改写成当前状态、把只约束部分功能的规则挪到用到时才加载的文件；仍在生效的约束不删，拿不准就保留。一份文档整份过一遍，不是刚到线下就停。ARCHITECTURE 有固定顺序：先按写法改回，再把局部规则挪出去，再合并同主题的规则，最后删新代码违反也会被自动检查拦下的（只测现有功能的测试不算）。遇到能改成自动检查的条目（固定写法、禁用的 API、文件放错位置），把「加这项检查」记进下一个 step 的前置提示，检查做好的那个 step 再删掉这条文字。ARCHITECTURE 以外的文件压完还超就拆开：域笔记把子主题拆进只在读写那几个文件时加载的 rule 文件，代码规范把只在改某一类文件时才用的条目挪进 `<layer>-<主题>.md`。读写单个文件带进的文档太多时，每份都没超线也要处理：收窄其中匹配范围比内容适用范围宽的那一份。都做完还超：不调高报警线，也不为了过线删仍在生效的约束，commit 正文写明哪一份仍超多少。压缩完由一个不带上下文的 subagent 对照改前版本逐条核对，commit（`Workflow: 压缩文档`）正文列出删除、合并与挪走的清单和核对结论；删掉的内容 git 里都在。

## Session 策略

plan 一个会话。plan 定稿后开新会话（或 `/clear`）跑 `/execute-step N`，这个主会话一直开到 PR 合并；各段与审查都在它交出的子会话里做，每个子会话是干净的 context，收尾它自己做，交接只靠 git commit 与 step 文件。小 step 也可以 plan 与 execute 同会话连跑。

execute 单 session 装不下的 step 由 plan 拆成 P1/P2… 执行段（按功能切，先打通最细的完整路径），段末必须是可验证的完整状态。一个 step 以约 6000 行功能代码加同量级的测试为上限：审查在最后一次读完整个 step，用户也要等全部段写完才验收；超过就拆成几个 step，按功能拆，在此前提下装满，这样用户启动、验收、合并的次数少，agent 连着跑的时间长。plan-step 里「一段装得下多少」的参照是在 1M context 的模型上量的，窗口更小的模型按比例收紧。

**提前 plan**：上一个 step 的代码写完并审查过之后（在等你验收，或 CI、收尾还在跑），就可以在另一份代码副本（git worktree）里开会话跑下一个 step 的 `/plan-step`。它从上一个 step 的分支开出来，问完你之后先存成「待定稿」；上一个 step 合并后，`/execute-step` 开头会补进后来的改动（含你验收时改的）、自动定稿。用总会话时这一步由它开。提前 plan 要求 PR 用 merge commit 合并：squash 或 rebase 合并后，提前 plan 的分支还带着上一个 step 原来的 commit，合入 main 时会在代码上冲突。

**同一个文件夹同时只给一个 step 用**：阶段标记与检出的分支都是整个工作树共用的，要并行做别的事，在另一份代码副本里开会话。新会话开头不清阶段标记，它多半属于还在跑的子会话。resume 或 compact 之后 SessionStart hook 会播报当前阶段，按提示重新调用对应 skill 即可从中断处继续；新会话接着做未完成的阶段（如隔天继续回答 plan 的问题）也一样，先重新调用该阶段的 skill。execute 主会话在等你验收、等 CI、收尾时工作树没有标记、hook 不会播报，这时续接要自己重新调用 `/execute-step N`，它按 git 记录接着做。总会话和 step 的会话共用这个文件夹，但它不碰工作树；它续接时 hook 凭状态文件认出它，提示重新调用 `/advance`。

## 目录结构

```text
.
├── CLAUDE.md                        # 项目指令：沟通风格、文档地图、触发语 → skill、阶段纪律、git 约定；末尾导入 ARCHITECTURE
├── .claude/
│   ├── settings.json                # hooks 配置（PreToolUse / PostToolUse / SessionStart）
│   ├── rules/
│   │   ├── planning-docs.md         # 文档写作规则与信息去处（读写文档时自动加载）
│   │   └── review-precedents.md     # 审查的判例：范围审查与测试检查不报的情形，由你决定加不加
│   │                                # bootstrap 会在这里生成 backend.md / frontend.md 等代码规范；
│   │                                # 只在改某一类文件时才用的内容另成一份，如 frontend-e2e.md
│   ├── hooks/
│   │   ├── phase-guard.js           # PreToolUse：按阶段拦截越界写入（Write/Edit + Bash/PowerShell 启发式）
│   │   ├── phase-guard.test.js      # 守卫自测（node 运行，97 用例）
│   │   ├── phase-audit.js           # PostToolUse：Bash/PowerShell 之后用 git status 兜底审计
│   │   ├── phase-audit.test.js      # 审计自测（node 运行，27 用例，需要 git）
│   │   ├── announce-phase.js        # SessionStart：续接时播报当前阶段、提示重调 skill；新会话只播报、不清标记；认出总会话
│   │   ├── announce-phase.test.js   # 播报自测（node 运行，25 用例）
│   │   └── package.json             # 声明 CommonJS：项目根设了 "type": "module" 时 hook 照常加载
│   ├── skills/                      # bootstrap（用完可以删）/ plan-step / execute-step / hotfix / roadmap / compress-docs
│   │                                # execute-step 分四个文件：SKILL.md（参数与共用规则）加 main.md / segment.md / review.md，
│   │                                #   主会话、段、审查各读自己那一份
│   │                                # scope-review / test-check：只读的审查 skill，只由 execute-step 调用
│   │                                # advance：总会话（可选，要 T3 Code）
│   ├── advance.json                 # 总会话的状态：开出了哪些会话、各在等什么（gitignored，用 /advance 时才出现）
│   └── verify/                      # execute 的审美截图与实测产物（gitignored，运行时才出现，execute 收尾时清空）
├── docs/brief/                      # 启动前备好的产品说明与技术方案（可选，自己放）：PRODUCT.md、TECH.md
├── docs/design-reference/           # 设计稿（可选，自己放）：带组件库的 HTML 设计稿有 tokens.css、组件、pages/、README 页面对照表
├── docs/planning/
│   ├── OVERVIEW.md                  # 总览：已有功能、路线图、待决（各阶段向你汇报的依据）
│   ├── ARCHITECTURE.md              # 给 Claude 的全局：概念、约束、目录惯例、系统地图、架构规则（根 CLAUDE.md 导入）
│   ├── STEPS/                       # 每 step 一个文件：决议、Plan
│   └── MILESTONES/                  # 前置提示，每个 milestone 一份（第一次写提示时才出现，milestone 完成后删除）
├── scripts/
│   ├── ci-wait.sh                   # 等 HEAD 这份代码在当前分支上那一轮 CI 的结果（execute / hotfix 调用）
│   ├── ci-code-hash.sh              # 代码指纹：全部文件去掉不触发 CI 的路径后取 hash，ci-wait 按它找 run
│   ├── step-status.cjs              # 按 git 报一个 step 做到哪了、该从哪一步接着做；--roadmap 列路线图里没做完的 step（execute / plan / advance 调用）
│   ├── step-status.test.cjs         # step-status 自测（node 运行，92 用例，需要 git）
│   ├── doc-load.cjs                 # 量读写代码时自动读进多少文档；--over 报哪几份超了报警线，--edits 报 execute 改写了哪些已有规范
│   └── doc-load.test.cjs            # doc-load 自测（node 运行，86 用例，需要 git）
└── .github/ci.yml.example           # CI 模板：推 step 分支与 main 时跑测试、类型检查 / 构建、e2e（bootstrap 实例化为 workflows/ci.yml）
```

项目跑起来之后，功能目录里会逐步出现 `CLAUDE.md` 域笔记，例如 `backend/app/ocr/CLAUDE.md`。

## 阶段纪律（hooks）

各阶段 skill 把阶段名写入 `.claude/workflow-phase`，三道 hook 据此工作：

1. **`phase-guard.js`（PreToolUse）**：Write / Edit / NotebookEdit 按路径判断；Bash / PowerShell 从命令文本启发式提取写入目标（重定向、heredoc 首行、tee、sed -i、mv / cp / rm / touch / mkdir、git rm / mv、Set-Content / Out-File / Remove-Item 等），越界写入直接拒绝。含变量或命令替换的路径 fail-open，但文本里出现 `docs/planning` 或 `.claude/rules` 的一律按文档处理；`git restore` / `git clean` 不算写入，审计要求回滚时不会被自己拦住。execute 的标记下只拦它被对照着审的那几样：step 文件、OVERVIEW、前置提示文件与流程自带的两份规则（`planning-docs.md` 文档写作规则与报警线、`review-precedents.md` 审查判例）；`.claude/rules/` 下项目自己的规范、局部规则与 ARCHITECTURE 随代码改，放行。必须拦 Bash 的原因：auto 权限模式下 Claude Code 会引导模型优先用 Bash 改文件，只拦 Write/Edit 等于没拦。
2. **`phase-audit.js`（PostToolUse）**：每次 Bash / PowerShell 之后跑 `git status`，execute 阶段 step 文件、OVERVIEW、前置提示文件与流程自带的两份规则不该有未提交改动，只能写文档的阶段文档范围外不该有；发现即报告并要求回滚。同一组文件只报一次。
3. **`announce-phase.js`（SessionStart）**：resume / compact 时播报当前阶段并提示重新调用 skill；新会话（startup / clear）发现工作树已有阶段标记时只播报、不清除，因为它多半属于同一工作树里还在跑的子会话，清掉了那个子会话就失去拦截。本会话是总会话时（状态文件里记的会话编号与本会话的相同），只提示重新调用 `/advance`，不让它照 step 会话的标记调用阶段 skill；被接替的总会话则提示把消息转给现在的总会话。

域笔记（功能目录下的 `CLAUDE.md`，根目录与 `.claude/` 下的除外）两道检查都放行。截图目录 `.claude/verify/` 既非文档也非代码，各阶段都可写，execute 收尾时清空。总会话的状态文件 `.claude/advance.json` 同样各阶段都可写：总会话和 step 的会话共用工作树，step 的标记不该拦它。启发式拦不住的写法（`python -c` / `node -e` 里的 fs 调用）由审计兜底。

hook 用 CommonJS 写，`.claude/hooks/package.json` 声明 `"type": "commonjs"`，项目根 `package.json` 设了 `"type": "module"` 也照常加载。hook 报错退出（退出码不是 2）时 Claude Code 照常放行、不提示，拦截失效也看不出来，所以改动 hook 或项目根 `package.json` 的 `type` 后，在项目根跑自测：

```text
node .claude/hooks/phase-guard.test.js
node .claude/hooks/phase-audit.test.js
node .claude/hooks/announce-phase.test.js
```

确认是已结束会话留下的残留、又误拦时手动 `rm .claude/workflow-phase`。不想要 hooks：删除 `.claude/settings.json` 中的 `hooks` 段与 `.claude/hooks/` 目录，纪律退化为 skill 文本约束。

## 与 Claude Code 内建能力的配合

- **`/code-review` 与 `/security-review`**：execute 的审查自动跑，不用你记着：`/code-review <档位> origin/main...HEAD`（默认 `xhigh`），修完对这批修改再用 `medium` 审一轮；触及鉴权 / 数据访问 / 外部输入解析的 step 再跑 `/security-review`。都不加 `--fix`：结果由审查的会话逐条分流后自己修。
- **T3 Code**：主会话把段、审查与压缩文档交给子会话，用的是 T3 Code 的工具（`delegate_task`、`task_status`、`t3_thread_send` 等）。没有它们时各 skill 写了退路：由用户新开会话跑同一句命令，跑完回主会话说一声。总会话 `/advance` 用 `t3_thread_launch` 开同级的会话，step 的会话用 `t3_thread_send` 给它回报；没有 T3 Code 时它只告诉你现在该跑哪一句。
- **subagent**：execute 的大规模机械改造用 `fork` 类型并行分组；`scope-review`、`test-check` 是 `context: fork` 的 skill，各在一个不带上下文的 subagent 里跑、只出报告；`/compress-docs` 压缩后派一个不带上下文的 subagent 核对。
- **浏览器工具**：execute 的 `[实测]` 项与审美截图用 Claude in Chrome（截图 `save_to_disk` 后挪进 `.claude/verify/`）或 e2e 框架的一次性脚本。值得重复跑的写成 `[自动]` 进 repo、CI 跑；浏览器 MCP 是否可用取决于环境。
- **不适合的**：阶段 skill 不要加 `context: fork`（它们需要与用户交互；只读、只出报告的 `scope-review` 与 `test-check` 才用）；不要用 skill frontmatter 的 `hooks` 取代标记文件（skill hook 在整个 session 持续生效，同会话连跑 plan → execute 会叠加相反规则）；不要给阶段 skill 设 `disable-model-invocation`（会让自然语言触发失效）。

## 定制

- `CLAUDE.md`：git 约定按团队习惯改，其中「自动合并：已许可」一行删掉就改回每个 PR 你自己合并；「模型与档位」表按手上能用的模型改，只由你改。语言与通用沟通风格（按产品负责人视角汇报、用日常说法）写在用户级 `~/.claude/CLAUDE.md`，换电脑要一起带上；项目里的「沟通风格」只写本流程专用的部分：哪些文档保持技术精确、阶段汇报的顺序与标记
- `skills/*/SKILL.md`：各阶段步骤可按项目形态微调（如层推进顺序、验收要求）。常调的几个数：step 上限（约 6000 行，plan-step 与 `docs/planning/OVERVIEW.md`「路线图」开头各写了一处，要一起改）与 plan-step 里「一段装得下多少」的参照、execute-step 的代码审查默认档位（`xhigh`）
- `.claude/rules/planning-docs.md`：「压缩」开头「报警线：…」那一行的五个数（ARCHITECTURE、每份文档、单个文件带进、「已有功能」每条的字数、「待决」的条数）只由你改，压缩时不调，`doc-load.cjs` 读这一行；域笔记结构也可以按项目调整
- `.claude/rules/review-precedents.md`：范围审查与测试检查不报的情形，各阶段不自动往里加，由你增删
- `.claude/settings.json`：commit / PR 的署名通过 Claude Code 的 `attribution` 设置控制
- CI：模板在合并进 main 后会把同一份代码再跑一遍。想省掉，可以按代码指纹（`scripts/ci-code-hash.sh`）记下通过过的代码、认出来就跳过，记录要放在各轮 run 都读得到的地方（如自托管 runner 的本机目录）。main 设了必过的状态检查时，只改文档的 commit（如 Close）被 `paths-ignore` 跳过、没有检查结果，PR 会一直合不了：这种项目去掉 `paths-ignore`，让文档 commit 也跑一遍

## License

MIT
