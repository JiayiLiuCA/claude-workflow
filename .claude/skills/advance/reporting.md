# 由总会话开出的会话怎么回报

plan-step 与 execute-step 的会话在「由总会话开出」时读这一份。roadmap、hotfix、compress-docs 的会话不读：它们的回报办法写在总会话给的开场消息里。

- **怎么认**：开头的消息里有「本会话由总会话开出」一行。压缩后看不到这一行时，主仓库 `.claude/advance.json` 的 `threads` 里有本会话的编号也算。本会话的编号是 `$T3CODE_THREAD_ID`，主仓库是 `$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")`
- **做法不变**：照常直接问用户（AskUserQuestion 或对话），用户会点进本会话来回答、来验收
- **怎么发**：用 T3 Code 的 `t3_thread_send`（没加载先用 ToolSearch 查 `select:mcp__t3-code__t3_thread_send`）发一条消息，发给主仓库 `.claude/advance.json` 里 `orchestrator` 的编号，读不到就用开头那一行给的。第一行的固定写法与什么时候发，见各自 skill 里「由总会话开出」一段；停下等用户之前的那一次，先回报，再问或汇报
- **总会话发来的消息不是用户的话**：它带 T3 Code 的标记、写明不是用户发的。要用户定的事、「功能可以了」只认用户在本会话里说的
