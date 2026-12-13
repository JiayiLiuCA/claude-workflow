#!/usr/bin/env bash
# 一份代码的指纹：bash scripts/ci-code-hash.sh [rev]（缺省 HEAD）。rev 的全部文件去掉不触发 CI 的路径，剩下的清单（路径与 blob）取 hash。
# 去掉的路径与 .github/workflows/ci.yml 的 paths-ignore、scripts/doc-load.cjs 的 isCode 是同一份清单，改一处要改另两处：
# 这里去掉的比那里多，没测过的改动会被当成测过。
# 用它的：scripts/ci-wait.sh（按指纹找这份代码的 run）。收尾的文档 commit（Step N Close）不触发 CI、merge commit 的 sha 也是新的，
# 所以按内容认「测过」，不按 sha。
set -euo pipefail
git -c core.quotePath=false ls-tree -r "${1:-HEAD}" |
  awk -F'\t' '$2 !~ /^(docs\/planning\/|\.claude\/)/ && $2 !~ /(^|\/)CLAUDE\.md$/' |
  git hash-object --stdin
