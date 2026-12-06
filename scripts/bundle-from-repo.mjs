#!/usr/bin/env node
/**
 * 把仓库里的规则打包成一个能直接在 App 里导入的文件。
 *
 * 用法：
 *   node scripts/bundle-from-repo.mjs                     输出 hypercopy-rules-<时间>.json
 *   node scripts/bundle-from-repo.mjs 我的规则.json         指定文件名
 *   node scripts/bundle-from-repo.mjs --allow-errors        校验有错也照样打包
 *
 * 打包格式与 App 的「导出」完全一致：{ version, exportedAt, exportedBy, rules }。
 * 每条规则的 id 统一写成 cloud_<目录>_<文件名>，和 App 从云端下载时分配的 id 一致，
 * 因此导入时是「覆盖已下载的那条」，而不是多出一份副本。
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { collectIssues } from './validate-rules.mjs'
import { loadRules } from './lib/rules.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const allowErrors = argv.includes('--allow-errors')
const outPath = path.resolve(argv.find((token) => !token.startsWith('--')) || defaultName())

function defaultName() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  return path.join(root, `hypercopy-rules-${stamp}.json`)
}

const { issues } = collectIssues(root)
const errors = issues.filter((issue) => issue.level === 'error')
if (errors.length && !allowErrors) {
  console.error(`校验未通过，共 ${errors.length} 条错误，先修好再打包：`)
  for (const error of errors) console.error(`  ${error.file} [${error.field}] ${error.message}`)
  process.exit(1)
}

const rules = loadRules(root)
  .filter((item) => item.rule)
  .map((item) => {
    const base = item.fileName.replace(/\.json$/i, '')
    const rule = { ...item.rule }
    rule.id = `cloud_${item.folder}_${base}`
    rule.name = item.displayName
    rule.category = rule.category || (item.folder === 'text' ? 'text' : 'link')
    return rule
  })

const bundle = {
  version: 1,
  exportedAt: Date.now(),
  exportedBy: 'HyperCopy_Rules',
  rules,
}
fs.writeFileSync(outPath, `${JSON.stringify(bundle, null, 2)}\n`)
console.log(`已打包 ${rules.length} 条规则 -> ${outPath}`)
console.log('在 App 里：规则页 → 导入 → 从文件选择，选这个文件即可。')