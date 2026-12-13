# 维护这套流程

给修改本仓库流程文件（`.claude/skills/`、`.claude/hooks/`、`.claude/rules/` 下的两份流程规则、`scripts/`、模板 `CLAUDE.md` 与 `docs/planning/` 骨架）的会话读。不复制进用户的项目。

## 行为约定

README「它怎么工作」一节是用户对流程行为的约定，用户只读这一节，不读 skill。

- 改动前先对照这一节。改动让其中某句不成立的：先问用户，同意后在同一个 commit 里改那一句。不让任何一句失效的改动直接做，用户不用读
- 发现 skill 与这一节不一致、又不是本次改动造成的：报告用户，由用户定改哪一边
- 这一节只写用户看得到、感觉得到的行为，实现细节不进去；保持短

## 设计原则

- 文档写给 Claude。用户看的只有 README 的行为约定与各阶段的汇报
- 读取成本不随项目增长：启动只带根 `CLAUDE.md` 与 ARCHITECTURE；没有阶段读历史 step 文件；信息写到将来读它的地方（`planning-docs.md`「信息去处」）
- 确定的判断交给带自测的脚本（`step-status.cjs`、`doc-load.cjs`），skill 里只写「跑它、照它报的做」；子会话还在不在跑、对话摘要里的事这类判断不了的才写成文字
- 规矩能做成检查（hook、脚本、测试）的不写文字。阶段纪律由 hook 强制
- execute 的权威输入是 step 文件与 git，不是对话；每一段、审查各在一个干净 context 的子会话里做
- Plan 只管功能与行为，「范围外」与「范围内」同等重要；代码怎么组织由写代码的会话定
- 用户只在 plan 的问题与验收时出现；用户感觉不到的事 Claude 定，感觉得到又拿不准的按推荐定、验收时逐条列出

## 改流程时

- 一个概念散在多个文件里（阶段标记、前置提示、自动合并、报警线都是）。改它之前 `grep -rn` 全部 skill、`.claude/rules/`、`docs/planning/` 骨架、`.github/ci.yml.example`、`CLAUDE.md`、`README.md`、`INSTALL.md`，同一个 commit 里一起改。例：step 大小上限写在 plan-step 与 OVERVIEW 骨架「路线图」开头两处
- 已有项目升级时要跟着动手的（文件改名或删除、文档格式变化、新增必需文件），在 `INSTALL.md`「从旧版升级」末尾加一条
- 根 `CLAUDE.md` 每个会话每一轮都带着，「工作流程」的触发表只当索引，一行一句：某个触发怎么做写进它的 skill，一句话的简介写进 skill 的 `description`（它也在每个会话的 skill 清单里），不往表里加
- 阶段 skill 不加 `context: fork`：它们要和用户交互。只读、只出报告的 `scope-review`、`test-check` 才用
- 不用 skill frontmatter 的 `hooks` 取代标记文件：skill hook 在整个 session 持续生效，同一会话连跑 plan 与 execute 会叠加相反的规则
- 不给阶段 skill 设 `disable-model-invocation`：自然语言触发（`plan step 3`）会失效
- hook 用 CommonJS（`.claude/hooks/package.json` 声明 `"type": "commonjs"`）。hook 以非 2 的退出码出错时 Claude Code 放行且不提示，拦截失效看不出来。改了 hook 或脚本，在仓库根跑全部自测：

  ```text
  node .claude/hooks/phase-guard.test.js
  node .claude/hooks/phase-audit.test.js
  node .claude/hooks/announce-phase.test.js
  node scripts/step-status.test.cjs
  node scripts/doc-load.test.cjs
  ```

- 版本下限 Claude Code 2.1.337：`scope-review`、`test-check` 用 `context: fork` 加 `background: false`（调用等结果返回才结束），在这个版本上实测。其余依赖 skill frontmatter 的 `when_to_use` / `arguments`、path-scoped rules、skill 占位符（2.1.198 起）。用到更新的特性时改 README「需要」一行
- 域笔记靠 Claude Code 的原生加载：子目录的 `CLAUDE.md` 启动时不加载，读一个文件时从根到该文件沿路每一级的 `CLAUDE.md` 注入，compact 后随读取重新加载（2.1.283 实测）。不要改成要索引或手动读取的写法
- PR 用 merge commit 合并：各处凭 main 上的 `Step N Close:` commit 与 step 分支是否已合入认「这个 step 合并了」；提前 plan 的分支带着上一个 step 的原 commit，squash 或 rebase 合并后它合入 main 会在代码上冲突

## 文件地图

复制进用户项目的：`CLAUDE.md`、`.claude/`、`docs/planning/`、`scripts/`、`.github/ci.yml.example`（新项目经 GitHub 模板得到整个仓库）。

| 路径 | 是什么 |
|---|---|
| `CLAUDE.md` | 项目指令模板：沟通风格、文档地图、触发语、阶段纪律、git 约定；末尾导入 ARCHITECTURE |
| `.claude/settings.json` | hook 配置（PreToolUse / PostToolUse / SessionStart） |
| `.claude/hooks/phase-guard.js` | PreToolUse：按阶段标记拦越界写入，含 Bash / PowerShell 的启发式 |
| `.claude/hooks/phase-audit.js` | PostToolUse：Bash / PowerShell 之后用 `git status` 兜底 |
| `.claude/hooks/announce-phase.js` | SessionStart：续接时播报阶段、提示重调 skill；认出总会话 |
| `.claude/rules/planning-docs.md` | 文档写作规则、信息去处、报警线（读写文档时加载） |
| `.claude/rules/review-precedents.md` | 范围审查与测试检查不报的情形，只由用户增删 |
| `.claude/skills/` | bootstrap、plan-step、execute-step（`SKILL.md` 加 `main.md` / `segment.md` / `review.md`，各角色只读自己那份）、hotfix、roadmap、compress-docs、advance；`scope-review`、`test-check` 只由 execute-step 调用 |
| `docs/planning/` | OVERVIEW、ARCHITECTURE 骨架，`STEPS/`；`MILESTONES/` 运行时出现 |
| `scripts/step-status.cjs` | 按 git 报一个 step 做到哪了、从哪接着做；`--roadmap` 列没做完的 step |
| `scripts/doc-load.cjs` | 量自动读进的文档；`--over` 报超线的，`--edits` 报 execute 改写了哪些已有规范 |
| `scripts/ci-wait.sh`、`ci-code-hash.sh` | 等这份代码在当前分支上那一轮 CI；代码指纹 |
| `.github/ci.yml.example` | CI 模板，bootstrap 实例化为 `workflows/ci.yml` |
| `README.md` | 给人读：行为约定、怎么开始、能调的开关 |
| `INSTALL.md` | 给 Claude 照做：装进已有项目、从旧版升级 |
