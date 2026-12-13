---
name: bootstrap
description: 项目启动（仅第一次运行）：读用户给的简介与事先备好的产品说明、技术方案、设计稿（缺的补问），实例化 OVERVIEW 与 ARCHITECTURE，生成代码规范 rules、CI 与 Step 0 plan。
when_to_use: 用户输入 "bootstrap" 或 /bootstrap 时执行；只在 docs/planning/ 还是骨架、尚未实例化时使用。实例化之后用户说「删掉 bootstrap」时也调用，只做末尾「删除本 skill」一节。
argument-hint: "[项目简介或 brief 文件路径]"
---

你现在处于 Bootstrap 阶段：把 `docs/planning/` 的骨架实例化为本项目的文档，生成代码规范 rules 与 CI，产出 Step 0 plan。不写业务代码。信息去处与写作原则见 `.claude/rules/planning-docs.md`，读写文档时自动加载。

**参数**：`$ARGUMENTS`（为空则以用户对话中提供的简介 / 文件为准）。
**只删本 skill**：用户说的是「删掉 bootstrap」、`docs/planning/` 已经实例化（OVERVIEW 的路线图里有带「- 状态：」的条目）时，只做末尾「删除本 skill」一节，下面各步都不做。

# 第一步：收集项目参数

先读事先备好的输入（存在的）：`docs/brief/PRODUCT.md`（产品说明）、`docs/brief/TECH.md`（技术方案）、`docs/design-reference/README.md`（设计稿）。这三处是约定的位置，谁写的都行（用户手写、别的 skill 产出），在这里的直接采用。用户另给了简介（brief / PRD / 备忘 / 口头描述）也完整阅读。已有项目先读现有代码结构与 README，以现状为准。

已有项目的代码按层分目录（`models/`、`services/`、`routers/` 各放所有功能，没有功能目录）、或框架惯例强制按层（如 Rails 的 `app/models`、`app/controllers`）时，到这里停下，不实例化：域笔记放在功能目录，本流程只支持按功能分目录的项目。告诉用户两条路：先把代码改成按功能分目录再跑 bootstrap；或改用脚手架仓库 `legacy-by-layer` 分支的旧版（支持按层分，不再更新）。

然后核对以下参数，括号里是它在 PRODUCT、TECH 里的节名（文件没有按这些节写的，按内容找）。全部取得到就不提问，直接进入第二步。缺失项用 AskUserQuestion 或对话一次性问全，不要挤牙膏式追问；已有项目的技术栈以代码为准，不问。输入之间矛盾（如 TECH 选了纯 Web、PRODUCT 要求离线）时停下问用户，不自己调和。

**产品**

1. **项目定位**：做什么、给谁用（PRODUCT「定位」「用户与场景」）
2. **核心名词**：本项目特有的领域名词（PRODUCT「核心名词」）
3. **功能清单与优先级**：有哪些功能、第一版必须有哪些，用于划分 milestone 与功能目录；已有版本或 milestone 划分的直接采用，只核对技术依赖顺序（PRODUCT「功能」）
4. **不做什么**（PRODUCT「不做什么」）
5. **产品约束**：使用设备、离线要求、数据规模、性能目标（PRODUCT「约束」）

**设计**

6. **Design reference**：有无 UI/UX 视觉参考，约定放在 `docs/design-reference/`（已经在这里的不用确认；其他来源的确认位置）

**技术**

7. **形态与平台**：Web / 桌面 / CLI / 服务 / 库；目标操作系统（TECH「形态与平台」）
8. **技术栈**：前端 / 后端 / 数据库 / 关键依赖 / 测试工具链（单测、API 测试，有 UI 时 component 与 e2e 框架）；未定项标「Step N 决定」（TECH「技术栈」「测试工具」「样式系统」「待定」）
9. **形态级决定**：进程 / 通信模型、数据持久化分层等（TECH「整体结构决定」）
10. **部署方式**（TECH「部署与发布」）
11. **solo 或团队**：决定第六步的 git 约定，不写进核心约束（TECH「开发方式」）

# 第二步：ARCHITECTURE.md

按骨架注释逐节填充：概述、核心概念（第一步第 2 项）、核心约束、目录结构、系统地图、初始架构规则（第一步第 9 项，按 `.claude/rules/planning-docs.md` 的决定三条件筛）。技术栈不写在这里，写进第四步的各层代码规范。只写已确认的，未定项进 OVERVIEW「待决」。填完删除注释。

本文件由根 CLAUDE.md 导入，每个 session 都会加载，是 Claude 看项目全局的入口：按 `.claude/rules/planning-docs.md`「ARCHITECTURE」的写法，只写每个 session 都要用的。

**目录结构决定域的边界**，这一步要定清楚，后续 step 不再重新判断：

- 新项目按功能分目录、功能内部再分层，如 `backend/app/ocr/{router,service,models}.py` 与 `frontend/src/features/ocr/`。目录结构用一两句写顶层分层和功能目录内部的惯例，不画目录树，并注明「每个功能目录是一个域，域笔记 CLAUDE.md 放在这里」。
- 已有项目沿用现有的功能目录布局，写法同上（按层分的在第一步已经停下）。

**系统地图**只列已经存在的功能，每个一行：目录、技术上负责什么、依赖哪些功能。新项目留空表头，功能由后续各 step 的 execute 随代码逐个加入；已有项目按现状填。规划中的功能只在 OVERVIEW 路线图。

brief / PRD 与 `docs/brief/` 下的 PRODUCT、TECH **不复制进 `docs/planning/`**：ARCHITECTURE 概述写一两句定位，功能拆进路线图，技术选型写进第四步的代码规范，不做什么写进 OVERVIEW「不做」，原文件留在原处，链接放在 OVERVIEW 开头的定位句后（ARCHITECTURE 每个 session 都加载，不放会过时的原文链接）。原文几个 step 后必然过时，之后的需求变化走路线图与待决。

# 第三步：OVERVIEW.md

- 开头一句话定位
- **不做**：定位句下一行，取第一步第 4 项，每条带半句原因；没有写「暂无」
- **已有功能**：新项目保留「尚无」；已有项目每个功能写两三句现状，只用产品语言，不写目录
- **路线图**：按「路线图」开头的规则起草：Step 0 在前，之后列出全部 milestone（按产品优先级与技术依赖排序），只把 Milestone 1 里说得清的部分拆成 step，其余进各 milestone 的「待拆」；Milestone 1 状态「进行中」，其余 milestone 与所有 step 都是「未开始」。写 plan 之前要先和用户讨论才写得出来的 step，条目写「先讨论」一行。标题后标 DRAFT 待用户 review
- **待决**：所有未定选型与开放问题，含 PRODUCT、TECH「待定」里仍未解决的

已有项目不要为现有代码批量写域笔记：域笔记随后续 step 在碰到的目录里长出来。

# 第四步：代码规范 rules

按技术栈分层写 `.claude/rules/<layer>.md`（如 `backend.md`、`frontend.md`），frontmatter **必须带 `paths`**（如 `backend/**`），否则每个会话都会加载。`paths` 写全这一层的文件，含它的测试与 e2e 用例（「注释与测试」靠它读到），又只写这一层的：前后端文件在同一个功能目录里时按文件类别写（如 `src/features/*/server/**`、`**/*.tsx`），不写整个功能目录，否则改一层的文件会把另一层的规范也读进来。`<layer>.md` 只写改这一层任何文件都要用的，按技术栈惯例简洁地写：该层的技术选型（语言与版本、框架、主要库、数据库）与类型要求、错误处理模式、日志约定、命名约定（文件 / 类 / 函数 / DB 表 / API 路由）、测试约定（框架、目录、跑法；有 UI 的层写明 e2e 框架、怎么起 app、截图存 `.claude/verify/`）。

只在改某一类文件时才用的内容不写进 `<layer>.md`，另写一份 `.claude/rules/<layer>-<主题>.md`：判据与不拆的三节见 `.claude/rules/planning-docs.md`「信息去处」代码约定那一行，报警线见它的「压缩」。此时没有这类内容就不建，之后 execute 往代码规范加条目时按同一判据放。

代码只有 Claude 读，写法按「让下一个 session 少走几轮、少犯错」来定。每层的 `<layer>.md` 都必须有「注释与测试」一节（拆出的 `<layer>-<主题>.md` 不重复写），按下面的内容写，示例换成该层的语法：

~~~markdown
## 注释与测试

- 知识先放进代码：类型写全，名字表达意图，取值约束用 schema / enum 表达，不用魔法字符串。
- 功能性行为都要有自动化测试，edge case 也写成测试，测试名描述行为，如 `test_scanned_pdf_falls_back_to_ocr`。想知道某功能的行为，先搜它的测试名。UI 的功能性行为（点了之后发生什么、表单校验、路由、数据展示、错误呈现）用 component test 或 e2e 测；审美（视觉、动效、手感）不写测试，由用户把握。
- 一条行为只在能测到它的最低一层测全：纯逻辑的各分支在单测，数据层的规则、权限与错误码在集成 / API 测试，界面的交互、校验与错误呈现在 component test。e2e 只测下层碰不到的（页面入口与守卫、路由与跳转、跨页面流程、只有真浏览器才有的布局与滚动）；下层已测全的规则在页面上只走一条代表路径证明接上了。写 e2e 前先按测试名搜下层，已有的不重写。
- 测试从对外入口调用并读回结果：API、页面、被其他文件调用的函数；不查表核对结果，不读内部状态。
- 只 mock 外部服务、当前时间、随机数；数据库用测试实例。
- 期望结果写成事先确定的具体值（`15`、`404`），不用被测逻辑计算；无法预知的值（生成的 ID）检查它该满足的条件（非空、不重复）。
- 测试数据要让错的实现失败：测分页、上限、截断时数据越过边界（多于一页、多于上限）；测「不属于这一份」用另一份里真有的行，不用不存在的 id；测排序时输入写成乱序，也不恰好是期望的倒序；锁定返回的形状时列全字段，部分匹配只用在有意只看部分字段处。
- 只断言「没有」的测试（某段字不出现、条数为 0）：同一用例或同一文件里要有它在该有时出现的正向断言，否则界面文字一改它就恒过。
- [自动] 验收测试先失败后通过：实现前运行一次，须因结果不符而失败，导入或语法错误不算（需要时先写返回空值的空壳）。验证既有行为不变的除外。
- 注释只写两种：故意为之、看起来像 bug 的写法的原因；会被其他功能调用的函数的契约，即失败时返回什么、单位、副作用。
- 不写复述代码的注释、教程式说明、为文档生成器写的长篇 docstring、注释掉的旧代码、文件头的作者与日期。
- 改代码时同步改相关注释与测试，过期注释、名字说的情形已不成立的测试、被代码静默忽略的测试输入都按 bug 处理。
~~~

这一节也是 execute 审查里测试检查（`test-check` skill）的判据：它只报引得出这一节某一句的问题，所以上面各条都要写进每层的 `<layer>.md`，不删减。

有 design reference 时在前端的 `<layer>.md` 写「设计稿」一节（plan 与 execute 按节名找它，不拆出去）：

- 带组件库的 HTML 设计稿（有 `tokens.css`、`components.css`、`components.html` 与 README 页面对照表）：不抄数值与组件清单。写明：做页面前先读 `docs/design-reference/README.md`（设计原则、页面对照表），再读对应页面稿；组件按 `components.html` 的变体与状态实现，页面稿里没有的先复用已有组件；Step 0 把 `tokens.css` 接进样式代码后两边同步维护，新增组件库里没有的公用组件、改已有组件的样子或样式数值时，同一个提交里更新设计稿的 `components.css`、`components.html`、README 组件表与 `tokens.css`（execute-step 的 SKILL.md「文档与设计稿」第 2 条），两边不一致时以代码为准。
- 其他格式（Figma 导出、截图等）：逐个阅读，「设计稿」一节只写设计稿放在哪、哪个页面对哪一份；抄下来的使用原则、**实际出现**的 design tokens（颜色 / 字体 / 间距 / 圆角 / 阴影，标注来源文件，不自行发挥）、核心复用组件清单（布局壳 / 表格 / 表单控件 / 状态进度 / modal 等）写进 `<layer>-design.md`，`paths` 写界面文件（组件与样式文件），「设计稿」一节留一句指路。

没有则在前端的 `<layer>.md` 注明 UI 规范待定。

# 第五步：CI

把 `.github/ci.yml.example` 按技术栈改写为 `.github/workflows/ci.yml`（测试 job + 类型检查 / 构建 job，有 UI 时加 e2e job），然后删除 `.example`。已有 CI 的项目不重写 job，只照模板开头改触发条件与 `paths-ignore`，workflow 文件名改成 `ci.yml`。技术栈未定的部分留注释占位。文件名与模板开头的触发条件（推 main、`feat/step-**`、`fix/**` 时跑，`paths-ignore` 四行）照留：execute 与 hotfix 用 `scripts/ci-wait.sh` 等 step 分支上那一轮的结果，它按 `ci.yml` 这个名字与代码指纹（`scripts/ci-code-hash.sh`）找 run；要改 `paths-ignore`，`scripts/ci-code-hash.sh` 里去掉的路径与 `scripts/doc-load.cjs` 的 `isCode` 同步改。不用 GitHub Actions 的项目，把这两个脚本换成等价的「等这份代码的 CI 结果」并保持退出码（0 通过、1 没过、2 没找到）。push 时若提示 OAuth token 缺 `workflow` scope，提示用户执行 `gh auth refresh -s workflow` 后重推。

# 第六步：CLAUDE.md

替换 `{项目名}`，按用户偏好微调 git 约定，其余章节不动。项目定位只写在 ARCHITECTURE「概述」，两份都每个 session 加载，不重复。

# 第七步：Step 0 plan

按 plan-step skill 的 Plan 节模板创建 `docs/planning/STEPS/00-skeleton.md`（首行 `# Step 0：可运行骨架`，只有 Plan 节），删除 `STEPS/.gitkeep`。Step 0 的目标固定为「可运行骨架」：

- app 能启动，走通一次端到端调用（如前端调后端 ping / CLI 跑通空命令）
- DB 初始化 + migration 机制就位（如适用）
- 测试基础设施就位：单测与 API 测试框架各跑通一个用例；有 UI 时 e2e 框架跑通一个打开首页的用例，并能把截图存到 `.claude/verify/`；CI 全部跑，且推 step 分支就触发（execute 审查之后 `bash scripts/ci-wait.sh` 等得到这一轮的结果；无 origin 的项目这半句留到有 origin 后验）。后续每个 step 的验收默认写成这些框架里的测试
- design tokens 落进样式系统（如适用）：设计稿有 `tokens.css` 的把它接进样式代码，TECH 有「样式系统」一节的照它接
- 「待决」中标「Step 0 决定」的选型在 Plan 中定下并写明理由

# 第八步：输出总结

按 CLAUDE.md「沟通风格」的汇报顺序，不列文件清单：

1. 结论一句：项目文档、代码规范与 CI 已建好，有几件事等用户拍板
2. 路线图草案概览（等用户 review）
3. Step 0 plan 的关键决定
4. ❓ 需要用户拍板的清单
5. 👉 review 确认后提交，并开始 Step 0。另提一句：bootstrap 只用这一次，可以删掉了，确认时说一声就放进同一个提交里删；想留着（以后可能重做）就不用管，删了以后要重做得从 git 记录里取回

用户 review 确认后：去掉路线图的 DRAFT 标记，Step 0 状态改为「plan 已定稿」；用户说了删掉 bootstrap 的，照下文「删除本 skill」第 1、2 条删；在 main commit（`Bootstrap: 实例化 planning 文档`）并 push（无 origin 跳过；main 受保护时按 CLAUDE.md「Git 约定」走分支 + PR，合并后再往下做），然后从 main 建 `feat/step-00-skeleton` 分支，提示下一步 `/execute-step 0`（Step 0 的 plan 已在本阶段生成，无需再跑 plan-step）。bootstrap 没删的，提示里加一句：以后不用了说一声「删掉 bootstrap」。

# 删除本 skill

本 skill 只在项目启动时用一次，实例化之后留着没有用处。不自己删，用户说了才删；也不请用户自己动手删文件夹：没提交的删除会让工作树不干净，execute 交出子会话之前要求 `git status` 干净。

什么时候、进哪个 commit：第八步确认时说的，进 `Bootstrap:` 那个 commit。之后说的（用户说「删掉 bootstrap」，只做这一节）：单独一个 commit `Workflow: 删除 bootstrap skill`，同步 main、提交、push 与切回原分支照 hotfix skill「流程」第 1、4、6、7 条（工作树有别的会话的阶段标记或没提交的修改时同样先停下；只改了 `.claude/` 与 CLAUDE.md，不触发 CI，不用等）。

1. `git rm -r .claude/skills/bootstrap`
2. 根 CLAUDE.md 里讲 bootstrap 的几处一起删，否则以后的会话会读到一个不存在的命令：标题下那行注释；「工作流程」第一段开头的「项目启动跑一次 `/bootstrap`，之后」与末尾讲 `docs/planning/` 还是骨架的那半句；触发表的 `/bootstrap` 一行；表后一段里的「bootstrap 不设阶段标记，」（这一句余下的部分改通顺）。「文档」表与「Git 约定」里提到 bootstrap 的，讲的是已有的文件与 commit，照留
