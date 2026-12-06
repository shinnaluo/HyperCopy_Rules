#!/usr/bin/env node
/**
 * 把 App 导出的规则包（hypercopy-rules-*.json）落成仓库里的规则文件。
 *
 * 用法：
 *   node scripts/rules-from-bundle.mjs <bundle.json>              写入 link/ 与 text/
 *   node scripts/rules-from-bundle.mjs <bundle.json> --dry-run    只看会改什么，不落盘
 *   node scripts/rules-from-bundle.mjs <bundle.json> --prune      同时删掉包里没有的规则
 *
 * 规则包格式与应用私有 rules.json 一致（{ version, rules: [...] }），
 * 多出来的 exportedAt / exportedBy 会被忽略。
 *
 * 文件名按仓库约定由 rules[].name 与 target.packageName 生成；
 * 已存在的文件沿用旧 id，保证改名不会让 id 漂移。
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIRS = ['link', 'text']
const CATEGORIES = new Set(['link', 'text', 'address', 'express'])

const argv = process.argv.slice(2)
const flags = new Set(argv.filter((token) => token.startsWith('--')))
const bundlePath = argv.find((token) => !token.startsWith('--'))

if (!bundlePath) {
  console.error('用法：node scripts/rules-from-bundle.mjs <bundle.json> [--dry-run] [--prune]')
  process.exit(1)
}
if (!fs.existsSync(bundlePath)) {
  console.error(`找不到文件：${bundlePath}`)
  process.exit(1)
}

const dryRun = flags.has('--dry-run')
const prune = flags.has('--prune')

let parsed
try {
  parsed = JSON.parse(fs.readFileSync(bundlePath, 'utf-8').replace(/^\uFEFF/, ''))
} catch (error) {
  console.error(`规则包不是合法 JSON：${error.message}`)
  process.exit(1)
}

const rules = Array.isArray(parsed) ? parsed : parsed.rules
if (!Array.isArray(rules)) {
  console.error('规则包里找不到 rules 数组。')
  process.exit(1)
}

const sanitize = (value) => String(value || '').trim().replace(/[\\/:*?"<>|]/g, '_')

/** 键序、空字符串、空数组都不算改动，避免一次导回把所有文件都重写一遍。 */
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value).sort()) {
      const item = canonical(value[key])
      if (item === undefined || item === '' || (Array.isArray(item) && item.length === 0)) continue
      out[key] = item
    }
    return out
  }
  return value
}

/** 先把缺省值补齐再比，省略写法与显式写法视为同一条规则。 */
function normalized(rule) {
  return canonical({
    ...rule,
    category: rule.category || 'link',
    enabled: rule.enabled !== false,
    actionMode: rule.actionMode || 'parse_and_open',
    parseAfterRedirect: rule.parseAfterRedirect === true,
    clearClipboardAfterJump: rule.clearClipboardAfterJump === true,
    target: {
      type: rule.target?.type === 'intent' ? 'intent' : 'url',
      template: rule.target?.template || '',
      packageName: rule.target?.packageName || '',
      action: rule.target?.action || 'android.intent.action.VIEW',
    },
  })
}
const asciiSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

function collectExisting() {
  const byFile = new Map()
  const ids = new Set()
  for (const folder of SRC_DIRS) {
    const dir = path.join(root, folder)
    if (!fs.existsSync(dir)) continue
    for (const fileName of fs.readdirSync(dir).filter((file) => file.toLowerCase().endsWith('.json'))) {
      const filePath = path.join(dir, fileName)
      try {
        const rule = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
        if (rule.id) ids.add(rule.id)
        byFile.set(`${folder}/${fileName}`, rule)
      } catch {
        // 坏文件交给 validate 报错，这里跳过
      }
    }
  }
  return { byFile, ids }
}

const { byFile, ids } = collectExisting()
const usedIds = new Set(ids)
const plan = []
const skipped = []

for (const [position, raw] of rules.entries()) {
  if (!raw || typeof raw !== 'object') {
    skipped.push(`第 ${position + 1} 条：不是对象`)
    continue
  }
  const fileBase = sanitize(raw.name)
  const target = raw.target && typeof raw.target === 'object' ? raw.target : {}
  const packageName = String(target.packageName || '').trim()
  if (!fileBase) {
    skipped.push(`第 ${position + 1} 条：缺少 name`)
    continue
  }
  if (!packageName && !String(target.template || '').trim()) {
    skipped.push(`${fileBase}：既没有包名也没有目标模板`)
    continue
  }
  const category = CATEGORIES.has(raw.category) ? raw.category : packageName ? 'link' : 'text'
  const folder = category === 'link' ? 'link' : 'text'
  const fileName = packageName ? `${fileBase}_${packageName}.json` : `${fileBase}.json`
  const filePath = path.join(root, folder, fileName)
  const previous = byFile.get(`${folder}/${fileName}`) || null
  // 仓库里的 name 可能与文件名前缀不同（App 展示用的是文件名），已有文件保持原字段
  const name = previous?.name || fileBase

  // 已有文件就用旧 id；新文件才生成。云端 id（cloud_xxx）是 App 下载时临时派的，写进仓库没有意义。
  let id = previous ? previous.id : undefined
  if (!previous) {
    const base = asciiSlug(fileBase) || `${(packageName.split('.').pop() || 'rule')}_${position + 1}`
    id = base
    let suffix = 2
    while (usedIds.has(id)) id = `${base}_${suffix++}`
    usedIds.add(id)
  }

  const rule = {}
  if (id) rule.id = id
  rule.name = name
  rule.category = category
  if (raw.enabled === false) rule.enabled = false
  rule.actionMode = ['parse_and_open', 'direct_open', 'webview_resolve_and_open'].includes(raw.actionMode)
    ? raw.actionMode
    : 'parse_and_open'
  rule.matchRegex = String(raw.matchRegex || '')
  rule.parameterRegex = String(raw.parameterRegex || '')
  if (Array.isArray(raw.triggerRegexes) && raw.triggerRegexes.length) {
    rule.triggerRegexes = raw.triggerRegexes.filter((item) => typeof item === 'string' && item.trim())
  }
  if (Array.isArray(raw.extractionRegexes) && raw.extractionRegexes.length) {
    rule.extractionRegexes = raw.extractionRegexes.filter((item) => typeof item === 'string' && item.trim())
  }
  if (raw.parseAfterRedirect === true) rule.parseAfterRedirect = true
  rule.target = {
    type: target.type === 'intent' ? 'intent' : 'url',
    template: String(target.template || ''),
    packageName,
    action: String(target.action || 'android.intent.action.VIEW'),
  }
  if (raw.clearClipboardAfterJump === true) rule.clearClipboardAfterJump = true
  if (typeof raw.sourceUrl === 'string' && raw.sourceUrl.trim()) rule.sourceUrl = raw.sourceUrl.trim()
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : previous?.createdAt
  // 导回不改动已有规则的元信息，只有新文件才补时间戳
  if (createdAt) rule.createdAt = createdAt
  else if (!previous) rule.createdAt = Date.now()

  const content = `${JSON.stringify(rule, null, 2)}\n`
  const before = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : null
  let state = 'added'
  let finalContent = content
  if (before !== null) {
    const same = JSON.stringify(normalized(rule)) === JSON.stringify(normalized(previous ?? {}))
    state = same ? 'unchanged' : 'updated'
    // 语义一致就保留原文件，别为了键序的空洞差异制造 diff
    if (same) finalContent = before
  }
  plan.push({ folder, fileName, filePath, content: finalContent, state })
}

const keep = new Set(plan.map((item) => `${item.folder}/${item.fileName}`))
const stale = []
if (prune) {
  for (const folder of SRC_DIRS) {
    const dir = path.join(root, folder)
    if (!fs.existsSync(dir)) continue
    for (const fileName of fs.readdirSync(dir).filter((file) => file.toLowerCase().endsWith('.json'))) {
      if (!keep.has(`${folder}/${fileName}`)) stale.push({ folder, fileName, filePath: path.join(dir, fileName) })
    }
  }
}

if (!dryRun) {
  for (const item of plan) {
    if (item.state === 'unchanged') continue
    fs.mkdirSync(path.dirname(item.filePath), { recursive: true })
    fs.writeFileSync(item.filePath, item.content)
  }
  for (const item of stale) fs.rmSync(item.filePath, { force: true })
}

const count = (state) => plan.filter((item) => item.state === state).length
console.log(`${dryRun ? '[dry-run] ' : ''}规则包共 ${rules.length} 条`)
console.log(`  新增 ${count('added')} 条，更新 ${count('updated')} 条，未变 ${count('unchanged')} 条`)
if (prune) console.log(`  删除 ${stale.length} 条（包里没有）`)
for (const item of plan.filter((entry) => entry.state !== 'unchanged')) {
  console.log(`  ${item.state === 'added' ? '+' : '~'} ${item.folder}/${item.fileName}`)
}
for (const item of stale) console.log(`  - ${item.folder}/${item.fileName}`)
if (skipped.length) {
  console.log(`\n跳过 ${skipped.length} 条：`)
  for (const reason of skipped) console.log(`  · ${reason}`)
}

if (!dryRun && (count('added') || count('updated') || stale.length)) {
  console.log('\n下一步：')
  console.log('  node scripts/validate-rules.mjs')
  console.log('  node scripts/build-index.mjs')
}