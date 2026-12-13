# 安装与升级

给 Claude 照着做的步骤，文中的「你」指用户：要用户审或定的事，列给用户。用户在目标项目里对 Claude 说「照 <本仓库路径>/INSTALL.md 的『装进已有项目』做」或「照……的『从旧版升级』做」。新项目用 GitHub 模板，不用这份。

从旧版升级分两段：覆盖文件之后，新的 skill 与 hook 要在新会话里才生效。Claude 做完覆盖就停下，请用户开一个新会话、说同一句话，在新会话里从编号清单接着做。

## 装进已有项目

只支持按功能分目录的项目；代码按层分目录的（`models/`、`services/`、`routers/` 各放所有功能，没有功能目录）用 `legacy-by-layer` 分支的旧版，那一版不再更新。

把 `CLAUDE.md`、`.claude/`、`docs/planning/` 与 `scripts/` 下的六个脚本（`ci-wait.sh`、`ci-code-hash.sh`、`doc-load.cjs`、`doc-load.test.cjs`、`step-status.cjs`、`step-status.test.cjs`）复制进项目（还没有 CI 的再带上 `.github/ci.yml.example`），跑 `/bootstrap`（会读取现状后实例化文档），技术栈以现有代码为准。已有 `CLAUDE.md` 或 `.claude/settings.json` 时**合并而非覆盖**：把本脚手架的 PreToolUse / PostToolUse / SessionStart 条目并入既有 hooks 数组。已有 CI 的，照 `.github/ci.yml.example` 开头改触发条件（推 main、`feat/step-**`、`fix/**` 时跑，四行 `paths-ignore`），workflow 文件名用 `ci.yml`。`.gitignore` 加上 `.claude/workflow-phase*`、`.claude/verify/` 与 `.claude/advance.json`。如果设置了 `claudeMdExcludes`，不要排除功能目录下的 CLAUDE.md，否则域笔记不会自动加载。

## 从旧版升级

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
26. close 阶段取消。验收通过后由 execute 主会话自己收尾（从路线图删掉这个 step、记前置提示与待决、建 PR、合并）；放不进代码的知识由写代码的段随代码写、审查时核对；文档压缩改成单独的 `/compress-docs`，这个 step 改过的文档超线了才跑（什么时候跑见第 27 条）。进行中的 step 先按旧版做完并合并再升级。删掉 `.claude/skills/close-step/`（用新版覆盖不会删掉这个旧目录），加上新版才有的 `.claude/skills/compress-docs/`；残留的 `close` 阶段标记不再生效，按需 `rm .claude/workflow-phase`。根 `CLAUDE.md` 换成新版的工作流章节后看「模型与档位」表：「收尾」一行改成了「压缩文档」。OVERVIEW 删掉「已完成」表（记录在 git 与 `STEPS/` 里），开头的注释换成新版模板的；step 文件里已有的「实录」节照留，新的 step 不再写。`.claude/rules/review-precedents.md` 开头一段换成新版的（各阶段不再自动往里加）。`.claude/skills/execute-step/` 现在是四个文件（`SKILL.md` 与 `main.md`、`segment.md`、`review.md`），覆盖时整个目录带上。加上新版才有的 `scripts/step-status.cjs` 与它的自测，`scripts/doc-load.cjs` 用新版覆盖：各 skill 现在靠这两个脚本判断 step 做到哪了、哪几份文档超线、execute 改了哪些已有规范。`planning-docs.md` 用新版覆盖后，报警线只在「压缩」开头「报警线：…」那一行，项目改过数的把数填回这一行；execute 的阶段标记下 hook 现在也拦着这份文件。改完在项目根跑三个 hook 自测。项目自己的子笔记里写着「execute 写不了…由 close 写进来」的句子已经不成立，删掉。现有的文档不会因此变少：不带参数的 `/compress-docs` 只处理超过报警线的那几份，没超线的不动；要把每一份都逐条清一遍，得另外安排一次整理
27. 文档压缩挪到合并之前。execute 收尾时，这个 step 改过的文档超线了，先交给子会话在 step 分支上压缩，压缩的 commit 随这个 step 的 PR 进 main，然后才建 PR、合并；没压成不拦合并，汇报里提醒手动跑 `/compress-docs`。手动跑的 `/compress-docs` 照旧在 main 上做。用新版覆盖 `.claude/skills/` 下的 execute-step、compress-docs、plan-step、advance 与 `scripts/step-status.cjs`、`scripts/step-status.test.cjs`，根 `CLAUDE.md`「工作流程」表里 `/execute-step`、`/compress-docs` 两行换成新版的，然后在项目根跑 `node scripts/step-status.test.cjs`。升级时已经合并、而压缩还没做的 step（`node scripts/step-status.cjs <N>` 报「要压缩」列了文件、「压缩：还没做完」）：新版的 execute 主会话不再替它压，在项目文件夹里手动跑 `/compress-docs <它列的那几份文件>`
28. 验收时给用户看的 dev server 只开一次 30 分钟，到时不重开（新版 execute-step `main.md` 第四步）：它每退出一次 execute 主会话就被叫起来一次，开得久、到时又重开的，每次都在 prompt cache 过期之后把整个 context 重读一遍。项目自己在 execute-step 里加过这类做法的（常见写法：`timeout` 7200000、到时间重开若干次），覆盖后把项目特有的部分（启动命令、端口、地址、给用户的提醒）并进新版那一段，开多久、到时重不重开照新版
29. 根 `CLAUDE.md`「工作流程」的触发表每行缩成一句：各触发做什么、怎么做本来就在对应 skill 的简介与正文里，两份每个会话都读。把项目里这张表换成新版的，表前一段里加上新版「下表只是索引…」那一句；项目在表里加过自己的行或说明的，说明挪进对应的 skill，表里只留一句。跑过「删掉 bootstrap」的项目，新表里的 `/bootstrap` 一行照旧删掉

第 3 到 5 条是改写，让 Claude 在 commit 正文列出删除与合并清单，审这份清单即可。第 12、13、21、22 条与第 23 条的第一件事由独立的 subagent 核对，不需要你审；第 23 条的第三件事要你定。

### ARCHITECTURE 精简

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

### 域笔记精简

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
