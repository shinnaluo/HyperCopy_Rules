# 规则字段说明

本页是规则的完整字段参考，字段定义与 App 端 `RuleConfig.kt`、`RuleEngine.kt` 一一对应，同时被 `schema/rule.schema.json` 约束。改字段前建议先扫一眼本文末尾的「容易踩的坑」。

## 文件位置与命名

| 目录 | 收哪些规则 |
|------|------------|
| `link/` | 链接跳转，`category` 必须是 `link` |
| `text/` | 口令、地址、快递单号，`category` 为 `text` / `address` / `express` |

文件名格式：`配置名称_应用包名.json`，例如 `B站视频_tv.danmaku.bili.json`。

::: warning 文件名就是"显示名"
App 端从文件名里拆出显示名和包名，云端列表和下载后的规则名都用**文件名前缀**，规则体里的 `name` 会被覆盖。名称里可以有下划线，但**包名部分不能有下划线**——App 用最后一个 `_` 切分，包名带下划线会被拆错。
:::

## 字段表

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | string | 建议 | 规则标识。云端下载时会被改写成 `cloud_<目录>_<文件名>`，但仍建议保持稳定，便于本地比对 |
| `name` | string | 是 | 规则名，仅本地/导出时使用，云端以文件名为准 |
| `category` | enum | 建议 | `link` / `text` / `address` / `express`，需与所在目录匹配 |
| `enabled` | boolean | 否 | 默认 `true` |
| `actionMode` | enum | 是 | `parse_and_open` / `direct_open` / `webview_resolve_and_open` |
| `matchRegex` | string | 二选一 | 触发条件。配置了 `triggerRegexes` 时**被完全取代** |
| `parameterRegex` | string | 视模式 | 参数提取。配置了 `extractionRegexes` 时**被完全取代** |
| `triggerRegexes` | string[] | 否 | 多个触发条件，任一命中即触发 |
| `extractionRegexes` | string[] | 否 | 多条提取规则，按顺序编号 |
| `parseAfterRedirect` | boolean | 否 | 网页解析出真实地址后，再对地址做一次提取 |
| `target.type` | enum | 是 | `url` 直接当 URI 打开；`intent` 按 `intent://` 语法解析 |
| `target.template` | string | 视模式 | 目标模板，见下方变量 |
| `target.packageName` | string | 视模式 | 目标包名，留空表示不指定接收方 |
| `target.action` | string | 否 | 默认 `android.intent.action.VIEW` |
| `clearClipboardAfterJump` | boolean | 否 | 跳转成功后清空剪贴板 |
| `sourceUrl` | string | 否 | 来源网页，仅作溯源 |
| `createdAt` | number | 否 | 毫秒时间戳 |

## 三种执行模式

**`parse_and_open`**：从复制内容里提取 ID，再拼进模板。必须配置提取规则且至少有一个捕获组，否则规则不会生效。

**`direct_open`**：不提取参数，把内容直接交给目标 App。模板为空且填了包名时，等于"直接打开这个 App 的主界面"（口令类规则常用）。

**`webview_resolve_and_open`**：短链接需要经过网页才能拿到 deep link 时使用。`parseAfterRedirect: true` 表示拿到重定向地址后再提取一次参数。

## 模板变量

| 变量 | 含义 |
|------|------|
| `${p1}` `${p2}` | 所有提取规则的捕获组按出现顺序连续编号 |
| `${r1}` | 第 1 条提取规则的第 1 个捕获组 |
| `${r1_2}` | 第 1 条提取规则的第 2 个捕获组 |
| `${input}` | 原始复制内容（不编码） |
| `${url:input}` | 从参数值里取第一个 URL，常用于 `url:input` |
| `${redirectUrl}` | 网页解析后的重定向地址（不编码） |
| `${raw:变量名}` | 原样插入，不做 URI 编码 |

替换规则：除 `input` 与 `redirectUrl` 外，变量值都会被 URI 编码；`raw:` 前缀可跳过编码；**模板里所有没被替换掉的 `${...}` 会被静默清空**，所以变量写错不会报错，只会拼出一个残缺地址。

## 常见写法

**B站视频（提取后打开）**

```json
{
  "actionMode": "parse_and_open",
  "triggerRegexes": [".*bilibili\\.com/video/.*"],
  "extractionRegexes": [".*\\/video\\/((?:BV[0-9A-Za-z]+|av[0-9]+)).*"],
  "target": { "type": "url", "template": "bilibili://video/${p1}", "packageName": "tv.danmaku.bili" }
}
```

**抖音短链（网页解析后打开）**

```json
{
  "actionMode": "webview_resolve_and_open",
  "parseAfterRedirect": true,
  "triggerRegexes": [".*v\\.douyin\\.com.*"],
  "extractionRegexes": ["\\/(?:note|video)\\/([^\\/?#]+)"],
  "target": { "type": "url", "template": "snssdk1128://aweme/detail/${r1}", "packageName": "com.ss.android.ugc.aweme" }
}
```

**地址搜索（直接打开）**

```json
{
  "category": "address",
  "actionMode": "direct_open",
  "triggerRegexes": ["(?=.*(地址|省|市|镇)).{10,}"],
  "target": { "type": "url", "template": "androidamap://poi?keywords=${input}", "packageName": "com.autonavi.minimap" }
}
```

**口令（打开 App 主界面）**

```json
{
  "category": "text",
  "actionMode": "direct_open",
  "triggerRegexes": ["[_\\$￥₳€£][a-zA-Z0-9]{6,20}[_\\$￥₳€£]"],
  "target": { "type": "url", "template": "", "packageName": "com.taobao.taobao" }
}
```

## 规则包（App 导出的整包）

App 的「导出中心 → 只导规则包」和规则页「分享」产出的是同一个格式：应用私有 `rules.json`
再加两个说明字段。可以直接改，也可以原样导回。

```json
{
  "schemaVersion": 2,
  "version": 2,
  "exportedAt": 1766361600000,
  "exportedBy": "HyperCopy",
  "rules": [ { "id": "...", "name": "...", "target": { ... } } ],
  "groups": [
    { "id": "netdisk", "name": "百度网盘", "categoryId": "netdisk", "sort": 10 }
  ]
}
```

`groups` 是 1.378 起才有的段：规则体里只有 `groupKey` 这个 id，组名、大类、组间顺序
原本只存在设备的 `rule_groups.json` 里，不带过去对方那边就全是「未分组」。
几条约定：

- 只带这些规则实际挂着的组，不是整张分组表；没有 `groupKey` 的规则不会带出任何组；
- 导入时先补分组再合并规则，只建本地没有的（同 id 或同名都算已有），不改对方改过的组名；
- 老版本导出的包没有这一段，导入照旧，规则按名称/包名自动归组。

本仓库的 `scripts/rules-from-bundle.mjs` 只读 `rules`，`groups`、`groupKey`、`priority`
这类只在单机上有意义的字段都会被忽略，不会写进 `link/` `text/` 里的规则文件。

## 本地校验与测试

```bash
node scripts/validate-rules.mjs      # 结构 + 语义校验，有错直接标出文件和字段
node scripts/test-rules.mjs          # 用 tests/cases.json 跑回归
node scripts/new-rule.mjs --name "xx" --package com.a.b --mode parse_and_open \
  --match "..." --param "..." --template "..."
```

校验器会检查：字段拼写、枚举取值、文件名与包名是否一致、目录与分类是否匹配、正则能否编译、模板变量是否越界、`parse_and_open` 是否真有捕获组、`id` 是否重复。

`tests/cases.json` 里的一条用例长这样，`redirectUrl` 可选，用来模拟网页解析后的地址：

```json
{
  "file": "link/抖音_com.ss.android.ugc.aweme.json",
  "input": "https://v.douyin.com/iRNBho6u/",
  "redirectUrl": "https://www.douyin.com/video/7300000000000000000",
  "expect": { "matched": true, "template": "snssdk1128://aweme/detail/7300000000000000000" }
}
```

## 容易踩的坑

1. **`triggerRegexes` / `extractionRegexes` 不是追加，是替代**。写了数组，`matchRegex` / `parameterRegex` 就完全不生效，别两边各写一半。
2. **`\b` 在中文文本里不可靠**。快递单号规则能用，但"地址+门牌号"这类中英混排文本用 `\b` 常常命中不了，改用前后断言或直接 `.*关键词.*`。
3. **贪婪 `.*` 会吃掉参数**。`.*(.+).*` 这类写法提取到的往往是整段文本，提取段尽量用排除型字符类，如 `([^\/?#]+)`。
4. **少写转义**。JSON 里写 `\.` 要写成 `\\.`；模板里的反斜杠同理。
5. **变量名写错不报错**。`${pa1}`、`${P1}` 都会解析成空字符串，只留下半截地址。校验器能拦住大部分，但拼错成合法变量名（比如本该 `p2` 写成 `p1`）只能靠用例。
6. **包名必须和文件名一致**。改了包名记得同时改文件名，否则云端列表显示的和实际跳转的不一致。