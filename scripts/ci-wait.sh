#!/usr/bin/env bash
# 开发机用：等 HEAD 这份代码在当前分支上那一轮 CI 的结果。execute 主会话 push 后、close 建 PR 前、hotfix 改到代码推上去后调用（见三个 skill）。
# 前提：有 origin、装了 gh 并已登录、CI 的 workflow 文件名是 ci.yml、它在推 step 分支与 main 时触发。
# 按代码指纹（scripts/ci-code-hash.sh）找 run，不按 HEAD 的 sha：只改文档的 commit 不触发 CI，它的指纹与测过的那个 commit 相同。
# 退出码：0 通过，或非 main 分支上相对 origin/main 没有会触发 CI 的改动；1 没过，打印 run 地址与失败日志末尾；2 两分钟内没找到 run（多半是没 push），或 gh 取 run 列表失败。
# main 上没有「不用等」这条近路：push 之后 HEAD 就是 origin/main，指纹恒相等，run 还没出现时会被误判成不用等。
# main 上只改文档的 commit 不触发 CI，它按指纹找到的是上一个改到代码的 commit 的 run，等的就是那一轮的结果。
# CI 在排队、没有可用的 runner 时 run 一直不结束、本脚本一直等：调用方给超时。
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

want=$(bash scripts/ci-code-hash.sh HEAD)
branch=$(git branch --show-current)

# 不用 gh 的 --branch：GitHub 按分支过滤的列表会滞后，run 已经在跑也可能十几分钟都是空的。取回最近的 run，自己按 headBranch 挑。
# 取列表失败时照实报并返回非零：不这样的话空列表会被当成没 push。
find_run() {
  local runs id sha head
  if ! runs=$(gh run list --workflow ci.yml --limit 60 --json databaseId,headSha,headBranch --jq '.[] | "\(.databaseId) \(.headSha) \(.headBranch)"'); then
    echo "gh 取 CI run 列表失败（报错见上）：查 gh 的登录与网络，不是没 push" >&2
    return 1
  fi
  while read -r id sha head; do
    [ "$head" = "$branch" ] || continue
    if git cat-file -e "$sha^{commit}" 2>/dev/null && [ "$(bash scripts/ci-code-hash.sh "$sha")" = "$want" ]; then
      echo "$id"
      return
    fi
  done <<<"$runs"
}

run=$(find_run) || exit 2
if [ -z "$run" ] && [ "$branch" != main ] && [ "$want" = "$(bash scripts/ci-code-hash.sh origin/main)" ]; then
  echo "相对 origin/main 没有会触发 CI 的改动，不用等"
  exit 0
fi
for _ in $(seq 24); do
  [ -n "$run" ] && break
  sleep 5
  run=$(find_run) || exit 2
done
if [ -z "$run" ]; then
  echo "两分钟内没找到 $branch 上这份代码的 CI run：先 git push" >&2
  exit 2
fi

url=$(gh run view "$run" --json url --jq .url)
if gh run watch "$run" --exit-status --interval 20 >/dev/null; then
  echo "CI 通过：$url"
else
  echo "CI 没过：$url"
  gh run view "$run" --log-failed | tail -n 120
  exit 1
fi
