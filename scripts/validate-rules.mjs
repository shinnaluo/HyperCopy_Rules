#!/usr/bin/env node
/**
 * 规则校验：结构（JSON Schema）+ 语义（命名、目录、正则、模板变量、重复项）。
 * 用法：node scripts/validate-rules.mjs [--verbose]
 * 退出码 1 表示存在错误，可直接用于 CI 与 docs:build 前置检查。
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { validateSchema } from './lib/schema-lite.mjs'
import {
  loadRules,
  parseFileName,
  RULE_FILE_PATTERN,
  triggerPatterns,
  extractionPatterns,
  countCaptureGroups,
  compilePattern,
  templateVariables,
} from './lib/rules.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const schema = JSON.parse(fs.readFileSync(path.join(root, 'schema', 'rule.schema.json'), 'utf-8'))

const LINK_ONLY = new Set(['link'])
const TEXT_CATEGORIES = new Set(['text', 'address', 'express'])

function checkRule(item, issues) {
  const { rule, folder, fileName, displayName, packageName } = item
  const add = (level, field, message, hint) => issues.push({ file: `${folder}/${fileName}`, level, field, message, hint })

  // 1. 结构校验
  for (const error of validateSchema(rule, schema)) {
    add('error', error.path, error.message)
  }

  // 2. 文件命名与包名
  const hasPackageInName = RULE_FILE_PATTERN.test(fileName)
  const targetPackage = rule.target?.packageName || ''
  if (!hasPackageInName) {
    if (targetPackage) {
      add('error', '文件名', `文件名缺少包名，App 端会把它解析成 "${displayName}" + 空包名`, '重命名为 配置名称_包名.json')
    } else {
      add('warning', '文件名', '文件名不带包名，云端列表里这条规则的包名会显示为空', '仅在确实不针对特定 App 时保留')
    }
  } else if (packageName.includes('_')) {
    add('error', '文件名', `包名 "${packageName}" 含下划线，App 端用最后一个下划线切分，会拆错`, '包名部分不能出现下划线')
  } else if (targetPackage && packageName !== targetPackage) {
    add('error', 'target.packageName', `文件名包名为 "${packageName}"，规则里写的是 "${targetPackage}"`, '两者必须一致，云端列表以文件名为准')
  } else if (!targetPackage) {
    add('error', 'target.packageName', `文件名带包名 "${packageName}"，但规则 target.packageName 为空`, '补上 target.packageName，否则跳转不指定接收方')
  }

  // 3. 目录与分类
  const category = rule.category || 'link'
  if (folder === 'link' && !LINK_ONLY.has(category)) {
    add('error', 'category', `link/ 目录只收 category=link，当前为 "${category}"`, '移到 text/ 目录或改 category')
  }
  if (folder === 'text' && !TEXT_CATEGORIES.has(category)) {
    add('error', 'category', `text/ 目录只收 text / address / express，当前为 "${category}"`, '移到 link/ 目录或改 category')
  }

  // 4. 触发正则
  const triggers = triggerPatterns(rule)
  if (!triggers.length) {
    add('warning', 'matchRegex', '没有配置任何触发条件，这条规则会命中所有复制内容', '填写 matchRegex 或 triggerRegexes')
  }
  const allPatterns = [
    ...triggers.map((pattern) => ['triggerRegexes', pattern]),
    ...extractionPatterns(rule).map((pattern) => ['extractionRegexes', pattern]),
  ]
  for (const [field, pattern] of allPatterns) {
    const compiled = compilePattern(pattern)
    if (compiled.ok) {
      if (/^\s*\^?\s*$/.test(pattern)) {
        add('warning', field, '空正则等于匹配任意内容', '确认这是有意为之')
      }
      continue
    }
    if (compiled.javaOnly) {
      add('warning', field, `正则含 Java 专有语法，JS 校验器无法验证：${pattern}`, '请真机确认；或改用两边都支持的写法')
    } else {
      add('error', field, `正则无法编译：${pattern}（${compiled.message}）`, '检查括号、字符类与转义')
    }
  }

  // 5. 模板变量
  const extractions = extractionPatterns(rule)
  const totalGroups = extractions.reduce((sum, pattern) => sum + countCaptureGroups(pattern), 0)
  const perPatternGroups = extractions.map(countCaptureGroups)
  const template = rule.target?.template || ''
  const variables = templateVariables(template)
  for (const name of variables) {
    if (name === 'input' || name === 'redirectUrl' || name === 'code') continue
    const p = name.match(/^p(\d+)$/)
    const r = name.match(/^r(\d+)(?:_(\d+))?$/)
    if (p) {
      if (Number(p[1]) > totalGroups) {
        add('error', 'target.template', `引用了 \${${name}}，但提取规则只有 ${totalGroups} 个捕获组`, '调整提取正则或模板变量')
      }
      continue
    }
    if (r) {
      const patternIndex = Number(r[1])
      if (patternIndex > extractions.length) {
        add('error', 'target.template', `引用了 \${${name}}，但没有第 ${patternIndex} 条提取规则`, '检查 extractionRegexes 顺序')
      } else if (r[2] && Number(r[2]) > perPatternGroups[patternIndex - 1]) {
        add('error', 'target.template', `引用了 \${${name}}，但第 ${patternIndex} 条提取规则只有 ${perPatternGroups[patternIndex - 1]} 个捕获组`)
      }
      continue
    }
    add('warning', 'target.template', `未知模板变量 \${${name}}，运行时会解析为空`, '可用变量：p1..pN / r1 / r1_1 / input / url:input / redirectUrl / raw:xxx')
  }

  // 6. 执行模式与目标
  const mode = rule.actionMode || 'parse_and_open'
  if (mode === 'parse_and_open') {
    if (!extractions.length) {
      add('error', 'parameterRegex', 'parse_and_open 必须配置 parameterRegex 或 extractionRegexes', '没有可提取的参数，考虑改用 direct_open')
    } else if (totalGroups === 0) {
      add('error', 'parameterRegex', '提取正则里没有捕获组，\${p1} 永远为空', '把需要提取的部分放进圆括号')
    }
    if (!template.trim()) {
      add('error', 'target.template', 'parse_and_open 必须提供目标模板', '例如 bilibili://video/${p1}')
    }
  }
  if (mode === 'direct_open' && !template.trim() && !(rule.target?.packageName || '').trim()) {
    add('error', 'target', 'direct_open 既没有模板也没有包名，无处可跳', '至少填写一个')
  }
  if (mode === 'webview_resolve_and_open' && template && !variables.some((name) => name === 'redirectUrl' || name.startsWith('p') || name.startsWith('r') || name === 'input')) {
    add('warning', 'target.template', '网页解析模式通常要用 ${redirectUrl} 或 ${input} 拼接目标', '确认模板可独立成立')
  }

  // 7. 元信息（不阻塞，只做汇总提示）
  if (!rule.id) {
    add('info', 'id', '缺少 id', '建议补一个稳定的英文标识，便于比对与去重')
  }
  if (!rule.createdAt) {
    add('info', 'createdAt', '缺少 createdAt（毫秒时间戳）', '可选，补上便于排查规则新旧')
  }
}

export function collectIssues(baseDir = root) {
  const items = loadRules(baseDir)
  const issues = []
  for (const item of items) {
    if (item.parseError) {
      issues.push({
        file: `${item.folder}/${item.fileName}`,
        level: 'error',
        field: 'JSON',
        message: `解析失败：${item.parseError}`,
        hint: '常见原因是多余逗号、中文引号、注释',
      })
      continue
    }
    checkRule(item, issues)
  }

  // 跨文件检查：id 重复、同名同包重复
  const seenId = new Map()
  const seenTarget = new Map()
  for (const item of items) {
    if (!item.rule) continue
    const file = `${item.folder}/${item.fileName}`
    if (item.rule.id) {
      if (seenId.has(item.rule.id)) {
        issues.push({ file, level: 'error', field: 'id', message: `id "${item.rule.id}" 与 ${seenId.get(item.rule.id)} 重复` })
      } else {
        seenId.set(item.rule.id, file)
      }
    }
    const key = `${item.displayName}|${item.packageName}`
    if (seenTarget.has(key)) {
      issues.push({ file, level: 'warning', field: '文件名', message: `与 ${seenTarget.get(key)} 名称、包名都相同，容易混淆` })
    } else {
      seenTarget.set(key, file)
    }
  }

  return { items, issues }
}

function main() {
  const verbose = process.argv.includes('--verbose')
  const { items, issues } = collectIssues()
  const errors = issues.filter((issue) => issue.level === 'error')
  const warnings = issues.filter((issue) => issue.level === 'warning')
  const infos = issues.filter((issue) => issue.level === 'info')
  const byFile = new Map()
  for (const issue of issues.filter((issue) => issue.level !== 'info')) {
    if (!byFile.has(issue.file)) byFile.set(issue.file, [])
    byFile.get(issue.file).push(issue)
  }

  console.log(`HyperCopy 规则校验：共 ${items.length} 条规则\n`)
  for (const item of items) {
    const file = `${item.folder}/${item.fileName}`
    const fileIssues = byFile.get(file) || []
    if (!fileIssues.length) {
      if (verbose) console.log(`  ✓ ${file}`)
      continue
    }
    console.log(`  ${fileIssues.some((issue) => issue.level === 'error') ? '✗' : '⚠'} ${file}`)
    for (const issue of fileIssues) {
      const mark = issue.level === 'error' ? '错误' : '警告'
      console.log(`      [${mark}] ${issue.field}：${issue.message}`)
      if (issue.hint) console.log(`              修复建议：${issue.hint}`)
    }
  }

  if (infos.length) {
    const missingId = infos.filter((issue) => issue.field === 'id').length
    const missingTime = infos.filter((issue) => issue.field === 'createdAt').length
    const parts = []
    if (missingId) parts.push(`${missingId} 条缺 id`)
    if (missingTime) parts.push(`${missingTime} 条缺 createdAt`)
    console.log(`\n提示：${parts.join('，')}（可选字段，不阻塞发布，加 --verbose 查看具体文件）`)
    if (verbose) {
      for (const info of infos) console.log(`  · ${info.file} [${info.field}] ${info.message}`)
    }
  }

  const passed = items.length - new Set(errors.map((issue) => issue.file)).size
  console.log(`\n通过 ${passed}/${items.length}，错误 ${errors.length} 条，警告 ${warnings.length} 条`)
  if (errors.length) {
    console.log('存在错误，已阻止生成 index.json。')
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}