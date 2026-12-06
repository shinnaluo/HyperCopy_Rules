#!/usr/bin/env node
/**
 * 生成云端规则目录：把 link/ text/ 复制到 docs/public/rules/，并在仓库根目录与 docs/public/rules/ 各写一份 index.json。
 * 根目录那份是给 App 的「加速源」用的：ACCELERATED_BASE/index.json + ACCELERATED_BASE/link/xxx.json，
 * 直接读 jsDelivr / GitHub raw，不需要额外部署静态站。
 * 校验不通过时直接退出，避免坏规则被发布出去。
 *
 * 用法：
 *   node scripts/build-index.mjs           校验 + 生成
 *   node scripts/build-index.mjs --check   只比对 index.json 是否最新（CI 用，不写文件）
 *   node scripts/build-index.mjs --skip-validate
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { collectIssues } from './validate-rules.mjs'
import { SRC_DIRS, loadRules } from './lib/rules.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = path.join(root, 'docs', 'public', 'rules')
const rootIndexPath = path.join(root, 'index.json')
const publicIndexPath = path.join(publicDir, 'index.json')
const checkOnly = process.argv.includes('--check')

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

const index = []
for (const item of loadRules(root)) {
  const rule = item.rule || {}
  index.push({
    id: rule.id || `cloud_${item.folder}_${item.fileName.replace(/\.json$/i, '')}`,
    // 用文件名前缀，与 App 走 GitHub 目录时解析出的名字保持一致
    name: item.displayName,
    category: rule.category || (item.folder === 'text' ? 'text' : 'link'),
    packageName: item.packageName,
    actionMode: rule.actionMode || 'parse_and_open',
    createdAt: rule.createdAt || null,
    file: `rules/${item.folder}/${item.fileName}`,
  })
}
const content = `${JSON.stringify(index, null, 2)}\n`

if (checkOnly) {
  const current = fs.existsSync(rootIndexPath) ? fs.readFileSync(rootIndexPath, 'utf-8') : ''
  if (current !== content) {
    console.error('index.json 不是最新的：规则改过但没重新生成。')
    console.error('本地执行 node scripts/build-index.mjs 后一起提交即可。')
    process.exit(1)
  }
  console.log(`index.json 已是最新，共 ${index.length} 条规则`)
  process.exit(0)
}

fs.rmSync(publicDir, { recursive: true, force: true })
for (const folder of SRC_DIRS) {
  const srcDir = path.join(root, folder)
  if (!fs.existsSync(srcDir)) continue
  fs.cpSync(srcDir, path.join(publicDir, folder), { recursive: true })
}

fs.mkdirSync(publicDir, { recursive: true })
fs.writeFileSync(rootIndexPath, content)
fs.writeFileSync(publicIndexPath, content)
console.log(`已生成 index.json（仓库根目录 + docs/public/rules/），共 ${index.length} 条规则`)