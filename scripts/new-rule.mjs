#!/usr/bin/env node
/**
 * 规则脚手架：按约定生成一个字段完整、命名正确的规则文件，省掉手抄字段和起文件名。
 *
 * 示例：
 *   node scripts/new-rule.mjs --name "B站视频" --package tv.danmaku.bili \
 *     --mode parse_and_open --match ".*bilibili\\.com.*" \
 *     --param ".*\\/video\\/(BV[0-9A-Za-z]+).*" --template "bilibili://video/${p1}"
 *
 *   node scripts/new-rule.mjs --name "高德地址跳转" --package com.autonavi.minimap \
 *     --category address --mode direct_open --match "(?=.*(地址|省|市|镇)).{10,}" \
 *     --template "androidamap://poi?keywords=${input}"
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function parseArgs(argv) {
  const args = { trigger: [], extract: [], clear: false, force: false }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    if (key === 'clear' || key === 'force') {
      args[key] = true
      continue
    }
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`参数 --${key} 缺少取值`)
    }
    i += 1
    if (key === 'trigger' || key === 'extract') args[key].push(value)
    else args[key] = value
  }
  return args
}

const args = parseArgs(process.argv.slice(2))
const required = ['name', 'package', 'mode', 'template']
const missing = required.filter((key) => !args[key])
if (missing.length) {
  console.error(`缺少参数：${missing.map((key) => `--${key}`).join(' ')}`)
  console.error('运行 node scripts/new-rule.mjs --name 名称 --package 包名 --mode 执行模式 --template 目标模板')
  process.exit(1)
}

const category = args.category || (args.mode === 'direct_open' ? 'text' : 'link')
const folder = category === 'link' ? 'link' : 'text'
const fileName = `${args.name}_${args.package}.json`
const filePath = path.join(root, folder, fileName)

if (fs.existsSync(filePath) && !args.force) {
  console.error(`文件已存在：${folder}/${fileName}（确需覆盖加 --force）`)
  process.exit(1)
}

const asciiSlug = args.name
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '')
const fallbackSlug = `${args.package.split('.').pop()}_${Date.now().toString(36)}`
const id = args.id || (asciiSlug || fallbackSlug)

const rule = {
  id,
  name: args.name,
  category,
  enabled: true,
  actionMode: args.mode,
  matchRegex: args.match || '',
  parameterRegex: args.param || '',
  triggerRegexes: args.trigger,
  extractionRegexes: args.extract,
  parseAfterRedirect: Boolean(args.redirect),
  target: {
    type: args.type || 'url',
    template: args.template,
    packageName: args.package,
    action: 'android.intent.action.VIEW',
  },
  clearClipboardAfterJump: args.clear,
  sourceUrl: args.source || '',
  createdAt: Date.now(),
}

fs.mkdirSync(path.dirname(filePath), { recursive: true })
fs.writeFileSync(filePath, `${JSON.stringify(rule, null, 2)}\n`)
console.log(`已生成 ${folder}/${fileName}`)
console.log('下一步：')
console.log('  1. 打开文件按需调整字段（字段说明见 docs/rule-json.md）')
console.log('  2. node scripts/validate-rules.mjs  校验')
console.log('  3. 在 tests/cases.json 里补一条用例，node scripts/test-rules.mjs  回归')