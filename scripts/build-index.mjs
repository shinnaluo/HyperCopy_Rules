#!/usr/bin/env node
/**
 * 生成云端规则目录：把 link/ text/ 复制到 docs/public/rules/，并写出 index.json。
 * 校验不通过时直接退出，避免坏规则被发布出去。
 * 用法：node scripts/build-index.mjs [--skip-validate]
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { collectIssues } from './validate-rules.mjs'
import { SRC_DIRS, loadRules } from './lib/rules.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = path.join(root, 'docs', 'public', 'rules')

if (!process.argv.includes('--skip-validate')) {
  const { issues } = collectIssues(root)
  const errors = issues.filter((issue) => issue.level === 'error')
  if (errors.length) {
    console.error(`校验未通过，共 ${errors.length} 条错误：`)
    for (const error of errors) console.error(`  ${error.file} [${error.field}] ${error.message}`)
    console.error('\n先运行 node scripts/validate-rules.mjs 查看详情。')
    process.exit(1)
  }
}

fs.rmSync(publicDir, { recursive: true, force: true })

const index = []
for (const folder of SRC_DIRS) {
  const srcDir = path.join(root, folder)
  if (!fs.existsSync(srcDir)) continue
  fs.cpSync(srcDir, path.join(publicDir, folder), { recursive: true })
}

for (const item of loadRules(root)) {
  const rule = item.rule || {}
  index.push({
    id: rule.id || `cloud_${item.folder}_${item.fileName.replace(/\.json$/i, '')}`,
    name: rule.name || item.displayName,
    category: rule.category || (item.folder === 'text' ? 'text' : 'link'),
    packageName: item.packageName,
    actionMode: rule.actionMode || 'parse_and_open',
    createdAt: rule.createdAt || null,
    file: `rules/${item.folder}/${item.fileName}`,
  })
}

fs.mkdirSync(publicDir, { recursive: true })
fs.writeFileSync(path.join(publicDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
console.log(`已生成 rules/index.json，共 ${index.length} 条规则`)