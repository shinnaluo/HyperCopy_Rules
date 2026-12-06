# HyperCopy 云端规则仓库

HyperCopy「下载云端规则」读取的规则源。App 支持两种读取方式：GitHub 仓库目录，或本站静态托管出的 `rules/index.json`。

## 目录结构

```
link/                 # 链接跳转规则（category: link）
text/                 # 口令 / 地址 / 快递单号规则（text / address / express）
schema/rule.schema.json   # 规则字段定义，编辑时的唯一真相
scripts/
  build-index.mjs     # 校验 → 复制规则 → 生成 docs/public/rules/index.json
  validate-rules.mjs  # 结构 + 语义校验
  test-rules.mjs      # 用 tests/cases.json 跑离线回归
  new-rule.mjs        # 规则脚手架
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

## 本地命令

| 命令 | 作用 |
|------|------|
| `node scripts/validate-rules.mjs` | 校验全部规则，有错时打印文件与字段并返回非 0 |
| `node scripts/test-rules.mjs` | 跑 `tests/cases.json` 里的回归用例 |
| `node scripts/new-rule.mjs ...` | 按约定生成规则文件 |
| `node scripts/build-index.mjs` | 校验通过后生成 `docs/public/rules/index.json` |
| `yarn docs:dev` / `yarn docs:build` | 本地预览 / 构建文档站（构建前会自动生成 index） |

`validate` 会检查：字段拼写与类型、枚举取值、文件名与 `target.packageName` 是否一致、目录与 `category` 是否匹配、正则能否编译、模板变量是否越界、`parse_and_open` 是否真有捕获组、`id` 是否重复。校验不通过时 `docs:build` 直接失败，坏规则不会被发布。

## 发布

`index.json` 与规则文件由 `scripts/build-index.mjs` 输出到 `docs/public/rules/`，随文档站一起托管。静态托管平台（Cloudflare Pages / GitHub Pages / 任意对象存储）配置如下即可：

- 构建命令：`yarn docs:build`
- 输出目录：`docs/.vitepress/dist`
- 访问入口：`https://<你的域名>/rules/index.json`

App 端要改成自己的源，需要改两处常量（详见 [自建规则源](#自建规则源)）。

## 自建规则源

`HyperCopy` 里的云端地址是写死的，换源需要重新编译一次：

| 文件 | 常量 | 默认值 |
|------|------|--------|
| `data/rules/CloudRulesRepository.kt` | `REPO` | `1812z/HyperCopy_Rules` |
| `data/rules/CloudRulesRepository.kt` | `ACCELERATED_BASE` | `https://hypercopy.1812z.top/rules` |
| `data/update/UpdateRepository.kt` | `RELEASES_API_URL` / `LATEST_RELEASE_API_URL` / `RELEASE_URL` | `1812z/HyperCopy` |

改 `REPO` 走 GitHub API（无需自己托管，但受接口频率限制）；改 `ACCELERATED_BASE` 走静态站点（快，需要自己部署）。App 默认使用加速源，自建时把两者都指向自己的仓库最省事。

## 与上游同步

本仓库 fork 自 [1812z/HyperCopy_Rules](https://github.com/1812z/HyperCopy_Rules)。上游若仍在收 PR，可以这样合并：

```bash
git remote add upstream https://github.com/1812z/HyperCopy_Rules.git
git fetch upstream
git merge upstream/main
node scripts/validate-rules.mjs   # 上游规则同样要过校验
```

上游已长期无提交时，也可以把自己的改动反向提 PR 回去。