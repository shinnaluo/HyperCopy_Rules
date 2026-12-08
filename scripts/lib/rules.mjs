/**
 * 规则仓库共用工具：读取规则、解析文件名、模拟 App 端匹配与模板渲染。
 * 匹配语义对齐 app/src/main/java/io/github/hypercopy/data/rules/RuleEngine.kt，
 * 用于在 CI 里离线跑回归用例，不参与线上运行。
 */
import fs from 'fs'
import path from 'path'

export const SRC_DIRS = ['link', 'text']
export const RULE_FILE_PATTERN = /^(?<displayName>.+)_(?<packageName>[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+)\.json$/

/** 文件名拆成展示名与包名。App 端用 lastIndexOf('_') 拆分，这里保持同一口径。 */
export function parseFileName(fileName) {
  const base = fileName.replace(/\.json$/i, '')
  const index = base.lastIndexOf('_')
  if (index <= 0 || index >= base.length - 1) {
    return { displayName: base, packageName: '' }
  }
  return { displayName: base.slice(0, index), packageName: base.slice(index + 1) }
}

/** 统计正则里的捕获组数量（跳过 (?: (?= (?! (?<= (?<! 与转义括号）。 */
export function countCaptureGroups(pattern) {
  let count = 0
  let inClass = false
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i]
    if (char === '\\') {
      i += 1
      continue
    }
    if (inClass) {
      if (char === ']') inClass = false
      continue
    }
    if (char === '[') {
      inClass = true
      continue
    }
    if (char !== '(') continue
    const next = pattern[i + 1]
    if (next === '?') {
      const third = pattern[i + 2]
      // (?: (?= (?! 不是捕获组；(?<name> 是命名捕获组；(?<= (?<! 是后行断言
      if (third === ':' || third === '=' || third === '!') continue
      if (third === '<' && (pattern[i + 3] === '=' || pattern[i + 3] === '!')) continue
      count += 1
      continue
    }
    count += 1
  }
  return count
}

export const JAVA_ONLY_TOKENS = [/\*\+/, /\+\+/, /\?\+/, /\(\?>/, /\\Q/, /\\p\{Is/, /\\p\{In/, /\\G/]

export function compilePattern(pattern) {
  try {
    return { ok: true, regex: new RegExp(pattern) }
  } catch (error) {
    const javaOnly = JAVA_ONLY_TOKENS.some((token) => token.test(pattern))
    return { ok: false, javaOnly, message: error.message }
  }
}

export function triggerPatterns(rule) {
  const list = Array.isArray(rule.triggerRegexes) && rule.triggerRegexes.length
    ? rule.triggerRegexes
    : [rule.matchRegex]
  return list.filter((item) => typeof item === 'string' && item.trim() !== '')
}

export function extractionPatterns(rule) {
  const list = Array.isArray(rule.extractionRegexes) && rule.extractionRegexes.length
    ? rule.extractionRegexes
    : [rule.parameterRegex]
  return list.filter((item) => typeof item === 'string' && item.trim() !== '')
}

/** 列出仓库里的全部规则文件，返回 { folder, fileName, filePath, displayName, packageName, rule, parseError } */
export function loadRules(root, dirs = SRC_DIRS) {
  const result = []
  for (const folder of dirs) {
    const dir = path.join(root, folder)
    if (!fs.existsSync(dir)) continue
    const files = fs.readdirSync(dir).filter((file) => file.toLowerCase().endsWith('.json')).sort()
    for (const fileName of files) {
      const filePath = path.join(dir, fileName)
      const { displayName, packageName } = parseFileName(fileName)
      const item = { folder, fileName, filePath, displayName, packageName, rule: null, parseError: null }
      try {
        item.rule = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
      } catch (error) {
        item.parseError = error.message
      }
      result.push(item)
    }
  }
  return result.sort(compareByOrder)
}

/**
 * App 端 findRule 取第一条命中的规则，所以「谁先谁后」直接决定结果：
 * 具体规则必须排在通用规则前面，兜底的浏览器永远最后。
 * 这里的顺序同时作用于 bundle-from-repo 打包和 build-index 生成的 index.json，
 * 保证 App 从云端下载下来的顺序与导入包一致。
 */
export const RULE_ORDER = [
  // B站：PiliPlus → 官方 → 国际版，靠 App 的「目标包没装就跳过」逐级退让
  'B站视频',
  'B站直播',
  'B站动态',
  'B站短链',
  'B站',
  'B站官方视频',
  'B站官方直播',
  'B站官方动态',
  'B站官方短链',
  'B站国际版视频',
  'B站国际版短链',
  // 网盘：云取 → 对应网盘 → 浏览器（最后），靠 App 的「目标包没装就跳过」逐级退让
  '115分享链接（云取）',
  '115分享链接',
  '115井号链接',
  '115分享链接（无访问码）',
  '115磁力链接',
  '115电驴链接',
  '123网盘（云取）',
  '123网盘',
  '百度网盘（云取）',
  '百度网盘带码链接',
  '百度网盘',
  '夸克网盘（云取）',
  '夸克网盘',
  '迅雷云盘（云取）',
  '迅雷云盘',
  '阿里云盘（云取）',
  '阿里云盘分享（带提取码）',
  '阿里云盘分享',
  '阿里云盘好友分享',
  '中国移动云盘（云取）',
  '中国移动云盘',
  '天翼云盘（云取）',
  '天翼云盘',
  // 闲鱼排在淘宝前面：带闲鱼特征的 tb.cn 归闲鱼，其余仍由淘宝兜底
  '闲鱼',
  '淘宝短链',
  '淘宝长链',
  '天猫长链',
  '淘口令',
  '拼多多链接',
  '京东',
  '1688',
  '小红书',
  '抖音长链',
  '抖音',
  '抖音长链（抖音极速版）',
  '抖音短链（抖音极速版）',
  '快手',
  '微博',
  '微博短链',
  '微博移动版',
  '知乎',
  '百度贴吧',
  '网易云音乐短链',
  '网易云音乐',
  'X',
  'Telegram',
  '小米社区',
  '库街区',
  '米游社',
  '腾讯视频',
  '爱奇艺',
  '优酷',
  '芒果TV',
  'YouTube',
  '美团外卖',
  '美团',
  '美团长链',
  '大众点评',
  '酷安',
  '高德地址跳转',
  '快递100-首页',
  '快递100',
]

const CATCH_ALL = ['浏览器', 'Chrome']

/** 规则名允许带括号别名（如「B站官方视频（哔哩哔哩）」），查顺序表时先去掉括号部分。 */
function orderKey(displayName) {
  return (displayName || '').replace(/[（(][^）)]*[）)]/g, '').trim()
}

function orderWeight(displayName) {
  // 先按完整名字查（「115分享链接（无访问码）」和「115分享链接」是两条不同的规则）；
  // 查不到再退回去掉括号的短名，兼容「B站官方视频（哔哩哔哩）」这类别名文件。
  const exact = RULE_ORDER.indexOf(displayName)
  if (exact !== -1) return exact
  const key = orderKey(displayName)
  if (CATCH_ALL.includes(key)) return 900
  const index = RULE_ORDER.indexOf(key)
  return index === -1 ? 500 : index
}

function compareByOrder(a, b) {
  const diff = orderWeight(a.displayName) - orderWeight(b.displayName)
  if (diff !== 0) return diff
  return a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0
}

const URL_PLACEHOLDER = /\$\{url:([^}]+)\}/g
const URLENC_PLACEHOLDER = /\$\{urlenc:([^}]+)\}/g
const TEMPLATE_PLACEHOLDER = /\$\{(?:raw:|urlenc:)?[^}]+\}/g
const FIRST_URL = /https?:\/\/[^\s"'<>]+/

const javaEncode = (value) => encodeURIComponent(value)

/**
 * 与 RuleTarget.resolveTemplate 一致：先展开 ${urlenc:key}（取链接并编码，用于塞进 query 参数），
 * 再展开 ${url:key}，然后逐个变量替换，最后清掉未解析的占位符。
 */
export function resolveTemplate(template, parameters) {
  const encoded = (template || '').replace(URLENC_PLACEHOLDER, (_match, key) => {
    const raw = parameters[key]
    if (raw === undefined) return ''
    const first = raw.match(FIRST_URL)
    return javaEncode(first ? first[0] : raw)
  })
  const urlResolved = encoded.replace(URL_PLACEHOLDER, (_match, key) => {
    const raw = parameters[key]
    if (raw === undefined) return ''
    const first = raw.match(FIRST_URL)
    return first ? first[0] : raw
  })
  const resolved = Object.entries(parameters).reduce((value, [key, raw]) => {
    const replacement = key === 'input' || key === 'redirectUrl' ? raw : javaEncode(raw)
    return value
      .split(`\${raw:${key}}`).join(raw)
      .split(`\${${key}}`).join(replacement)
  }, urlResolved)
  return resolved.replace(TEMPLATE_PLACEHOLDER, '')
}

/** 与 RuleConfig.extractParameters 一致：rN / rN_M / pN 三套命名共用一次提取结果。 */
export function extractParameters(rule, text) {
  const values = new Map()
  let legacyIndex = 1
  extractionPatterns(rule).forEach((pattern, patternIndex) => {
    const compiled = compilePattern(pattern)
    if (!compiled.ok) return
    const match = compiled.regex.exec(text)
    if (!match) return
    match.slice(1).forEach((group, groupIndex) => {
      if (group === undefined) return
      const patternKey = patternIndex + 1
      const groupKey = groupIndex + 1
      if (groupIndex === 0) values.set(`r${patternKey}`, group)
      values.set(`r${patternKey}_${groupKey}`, group)
      values.set(`p${legacyIndex}`, group)
      legacyIndex += 1
    })
  })
  const code = extractAccessCode(text)
  if (code) values.set('code', code)
  return values
}

/** 与 App 端 extractAccessCode 一致：提取码关键词、?pwd=、115 井号后缀。 */
export function extractAccessCode(text) {
  const keyword = text.match(/(?:提取码|提取密码|访问码|访问密码|密码|pwd|password)\s*[:：=]\s*([A-Za-z0-9]{4,8})/i)
  if (keyword) return keyword[1]
  const fragment = text.match(/115(?:cdn)?\.com\/s\/[A-Za-z0-9]+#([A-Za-z0-9]{4})/i)
  if (fragment) return fragment[1]
  return null
}

export function matchesInput(rule, text) {
  const patterns = triggerPatterns(rule)
  if (!patterns.length) return true
  return patterns.some((pattern) => {
    const compiled = compilePattern(pattern)
    return compiled.ok && compiled.regex.test(text)
  })
}

/** 模拟一次复制命中：返回 matched / parameters / template / packageName。 */
export function simulate(rule, text, extraParameters = {}) {
  const matched = matchesInput(rule, text)
  // parseAfterRedirect 为真时，参数从网页解析出的重定向地址里提取，而不是原始短链
  const redirectUrl = extraParameters.redirectUrl
  const sourceText = rule.parseAfterRedirect && redirectUrl ? redirectUrl : text
  const parameters = extractParameters(rule, sourceText)
  parameters.set('input', text)
  for (const [key, value] of Object.entries(extraParameters)) parameters.set(key, value)
  const needsExtraction = extractionPatterns(rule).length > 0
  const template = rule.target?.template || '${input}'
  const hasExtracted = [...parameters.keys()].some((key) => key.startsWith('r'))
  return {
    matched,
    parameters: Object.fromEntries(parameters),
    template: resolveTemplate(template, Object.fromEntries(parameters)),
    packageName: rule.target?.packageName || '',
    // 仅 parse_and_open 依赖捕获组；direct_open / webview 模式拿不到参数也能继续
    effective: matched && (rule.actionMode !== 'parse_and_open' || !needsExtraction || hasExtracted),
  }
}

/** 从模板里抽出用到的变量名，用于校验变量是否越界。 */
export function templateVariables(template) {
  const names = new Set()
  for (const match of (template || '').matchAll(/\$\{([^}]+)\}/g)) {
    names.add(match[1].replace(/^raw:/, '').replace(/^urlenc:/, '').replace(/^url:/, ''))
  }
  return [...names]
}