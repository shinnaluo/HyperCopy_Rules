# HyperCopy 云端规则仓库

HyperCopy「下载云端规则」读取的规则源。App 支持两种读取方式：GitHub 仓库目录，或本站静态托管出的 `rules/index.json`。

## 目录结构

```
index.json            # 云端目录（App 加速源直接读它），由 build-index.mjs 生成，改动规则后要一起提交
link/                 # 链接跳转规则（category: link）
text/                 # 口令 / 地址 / 快递单号规则（text / address / express）
schema/rule.schema.json   # 规则字段定义，编辑时的唯一真相
scripts/
  build-index.mjs     # 校验 → 复制规则 → 生成 index.json（根目录 + docs/public/rules）
  validate-rules.mjs  # 结构 + 语义校验
  test-rules.mjs      # 用 tests/cases.json 跑离线回归
  new-rule.mjs        # 规则脚手架
  bundle-from-repo.mjs  # 仓库规则打包成 App 可导入的文件
  rules-from-bundle.mjs # App 导出的文件落回 link/ 与 text/
tests/cases.json      # 回归用例
docs/                 # 文档站（VitePress）
```

## 添加一条规则

```bash
# 1. 生成骨架（PowerShell 里记得用单引号，避免 ${p1} 被展开）
node scripts/new-rule.mjs --name "B站视频" --package tv.danmaku.bili \
  --mode parse_and_open --match '.*bilibili\.com.*' \
  --param '.*\/video\/(BV[0-9A-Za-z]+).*' --template 'bilibili://video/${p1}'

# 2. 校验 + 回归
node scripts/validate-rules.mjs
node scripts/test-rules.mjs

# 3. 提交
```

也可以在 `link/` 或 `text/` 里手写 JSON，字段参考 [规则字段说明](docs/rule-json.md)。

## 命名规则

`配置名称_应用包名.json`，例如 `B站视频_tv.danmaku.bili.json`。

App 端用**最后一个** `_` 切分显示名与包名，因此包名部分不能带下划线。云端列表展示的名字、以及下载后规则的名字都取自文件名前缀，规则体里的 `name` 会被覆盖。

## 匹配顺序

App 命中第一条触发规则就停，所以顺序即优先级。仓库不按文件名排序，而是按 `scripts/lib/rules.mjs` 里的 `RULE_ORDER` 排：具体规则在前，通用兜底的 `浏览器` / `Chrome` 永远最后；新增规则没写进 `RULE_ORDER` 时排在中间偏后（500），不会抢到具体规则前面。

`bundle:export` 打的包和 `index.json` 都用这同一份顺序，因此导入包、云端下载、`index.json` 三者一致。两条触发条件重叠的规则（例如 `115分享链接` 与 `115分享链接（无访问码）`）靠数组位置区分，加新规则时留意别插到更具体的那条前面。

## 本地命令

| 命令 | 作用 |
|------|------|
| `node scripts/validate-rules.mjs` | 校验全部规则，有错时打印文件与字段并返回非 0 |
| `node scripts/test-rules.mjs` | 跑 `tests/cases.json` 里的回归用例 |
| `node scripts/new-rule.mjs ...` | 按约定生成规则文件 |
| `node scripts/build-index.mjs` | 校验通过后生成 `index.json`（仓库根目录 + `docs/public/rules/`） |
| `node scripts/build-index.mjs --check` | 只比对 `index.json` 是否最新，CI 用 |
| `node scripts/bundle-from-repo.mjs [文件名]` | 把仓库规则打包成一个能直接在 App 导入的文件 |
| `node scripts/rules-from-bundle.mjs <文件> [--dry-run] [--prune]` | 把 App 导出的规则包落成 `link/` `text/` 里的规则文件 |
| `yarn docs:dev` / `yarn docs:build` | 本地预览 / 构建文档站（构建前会自动生成 index） |

`validate` 会检查：字段拼写与类型、枚举取值、文件名与 `target.packageName` 是否一致、目录与 `category` 是否匹配、正则能否编译、模板变量是否越界、`parse_and_open` 是否真有捕获组、`id` 是否重复。校验不通过时 `docs:build` 直接失败，坏规则不会被发布。

## 和 App 互通：导出 → 改 → 导回 → 发布

手机上一条条改规则太麻烦，整包来回更快：

```bash
# 1. App 规则页 → 导出 → 保存为文件（得到 hypercopy-rules-2026xxxx-xxxx.json）
# 2. 把包落成仓库文件，改完再导回（--dry-run 先看会动哪几条）
node scripts/rules-from-bundle.mjs hypercopy-rules-2026xxxx-xxxx.json --dry-run
node scripts/rules-from-bundle.mjs hypercopy-rules-2026xxxx-xxxx.json
# 3. 校验 + 重建目录 + 提交
node scripts/validate-rules.mjs && node scripts/build-index.mjs
```

反向也支持：想让别人（或 AI）拿着完整规则集去改，直接从仓库出一份包，对方在 App 里「导入 → 从文件选择」即可：

```bash
node scripts/bundle-from-repo.mjs 我的规则.json
```

两个脚本的口径：

- 文件名由 `name` 与 `target.packageName` 拼成，和仓库约定一致；已有文件沿用原 `id`，改名不会让 id 漂移。
- 包里的 `id` 若是 `cloud_<目录>_<文件名>`（App 下载时临时分配的），落库时会换成一个稳定 id；从仓库打包时又统一写成 `cloud_*`，所以导回是「覆盖已下载的那条」，不会多出副本。
- 内容没变化就原样不动，键序、空字段不算改动，不会产生无意义的 diff。
- `--prune` 才会删除包里没有的规则，默认不删。

## 发布

`index.json` 与规则文件由 `scripts/build-index.mjs` 生成两份：仓库根目录的 `index.json`（给 App 加速源直接读），以及 `docs/public/rules/` 下的完整副本（给文档站托管）。

改动规则后忘了重建 `index.json` 会被 CI 拦下（`node scripts/build-index.mjs --check`）。

## 自建规则源

App 里的云端地址是编译期常量，换源要重新编译一次。本 fork 已改为指向自己：

| 文件 | 常量 | 当前值 |
|------|------|--------|
| `data/rules/CloudRulesRepository.kt` | `REPO` | `shinnaluo/HyperCopy_Rules` |
| `data/rules/CloudRulesRepository.kt` | `ACCELERATED_BASE` | `https://cdn.jsdelivr.net/gh/shinnaluo/HyperCopy_Rules@main` |

两条路都指向同一个仓库：`REPO` 走 GitHub API（无需托管，受接口频率限制），`ACCELERATED_BASE` 走 jsDelivr（读根目录 `index.json` 与 `link/`、`text/` 下的文件，不依赖自建静态站，国内访问也快）。App 默认用加速源，jsDelivr 有缓存，push 后可能要等几分钟才生效；急着验证时把设置里的云端源切成 GitHub。

## 与上游同步

本仓库 fork 自 [1812z/HyperCopy_Rules](https://github.com/1812z/HyperCopy_Rules)。上游若仍在收 PR，可以这样合并：

```bash
git remote add upstream https://github.com/1812z/HyperCopy_Rules.git
git fetch upstream
git merge upstream/main
node scripts/validate-rules.mjs   # 上游规则同样要过校验
```

上游已长期无提交时，也可以把自己的改动反向提 PR 回去。