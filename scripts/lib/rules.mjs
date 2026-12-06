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
  return result
}

const URL_PLACEHOLDER = /\$\{url:([^}]+)\}/g
const TEMPLATE_PLACEHOLDER = /\$\{(?:raw:)?[^}]+\}/g
const FIRST_URL = /https?:\/\/[^\s"'<>]+/

const javaEncode = (value) => encodeURIComponent(value)

/** 与 RuleTarget.resolveTemplate 一致：先展开 ${url:key}，再逐个变量替换，最后清掉未解析的占位符。 */
export function resolveTemplate(template, parameters) {
  const urlResolved = (template || '').replace(URL_PLACEHOLDER, (_match, key) => {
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
  return values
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
    names.add(match[1].replace(/^raw:/, '').replace(/^url:/, ''))
  }
  return [...names]
}