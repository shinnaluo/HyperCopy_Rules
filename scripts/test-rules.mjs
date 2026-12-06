#!/usr/bin/env node
/**
 * 离线回归测试：用 tests/cases.json 里的样例跑一遍规则匹配与模板渲染，
 * 不依赖手机，能在提交前发现"正则能编译但提取不到参数""模板拼错"这类问题。
 * 用法：node scripts/test-rules.mjs
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadRules, simulate } from './lib/rules.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const casesFile = path.join(root, 'tests', 'cases.json')

if (!fs.existsSync(casesFile)) {
  console.log('没有 tests/cases.json，跳过回归测试')
  process.exit(0)
}

const cases = JSON.parse(fs.readFileSync(casesFile, 'utf-8'))
const rules = loadRules(root)
const byFile = new Map(rules.map((item) => [`${item.folder}/${item.fileName}`, item]))

let failed = 0
console.log(`HyperCopy 规则回归测试：${cases.length} 个用例\n`)

for (const testCase of cases) {
  const item = byFile.get(testCase.file)
  if (!item) {
    console.log(`  ✗ ${testCase.file}：用例引用的规则文件不存在`)
    failed += 1
    continue
  }
  if (!item.rule) {
    console.log(`  ✗ ${testCase.file}：规则无法解析（${item.parseError}）`)
    failed += 1
    continue
  }

  const result = simulate(item.rule, testCase.input, testCase.redirectUrl ? { redirectUrl: testCase.redirectUrl } : {})
  const expect = testCase.expect || {}
  const problems = []

  if (expect.matched !== undefined && result.matched !== expect.matched) {
    problems.push(`命中应为 ${expect.matched}，实际 ${result.matched}`)
  }
  if (expect.matched !== false && expect.template !== undefined && result.template !== expect.template) {
    problems.push(`模板应为 ${expect.template}，实际 ${result.template}`)
  }
  if (expect.packageName !== undefined && result.packageName !== expect.packageName) {
    problems.push(`包名应为 ${expect.packageName}，实际 ${result.packageName}`)
  }
  if (expect.matched !== false && result.matched && !result.effective && expect.effective !== false) {
    problems.push('命中了但提取不到任何参数，App 端会跳过这条规则')
  }

  if (problems.length) {
    failed += 1
    console.log(`  ✗ ${testCase.file}  ←  ${testCase.input}`)
    for (const problem of problems) console.log(`      ${problem}`)
  } else {
    console.log(`  ✓ ${testCase.file}`)
  }
}

console.log(`\n通过 ${cases.length - failed}/${cases.length}`)
if (failed) {
  console.log('回归测试未通过，请修正规则或更新用例。')
  process.exit(1)
}