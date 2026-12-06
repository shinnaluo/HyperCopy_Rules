#!/usr/bin/env node
/**
 * 互通回归：仓库 → 规则包 → 落盘（dry-run），要求一条都不变。
 * 任一环节把字段写歪、丢失、或改名，这里都会立刻报出来。
 * 用法：node scripts/test-bundle.mjs
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hypercopy-bundle-'))
const bundlePath = path.join(tmp, 'bundle.json')

try {
  const pack = execFileSync('node', [path.join(root, 'scripts', 'bundle-from-repo.mjs'), bundlePath], {
    cwd: root,
    encoding: 'utf-8',
  })
  const total = Number(/(\d+)\s*条规则/.exec(pack)?.[1] || 0)
  if (!total) throw new Error(`打包结果异常：${pack.trim()}`)

  const back = execFileSync(
    'node',
    [path.join(root, 'scripts', 'rules-from-bundle.mjs'), bundlePath, '--dry-run'],
    { cwd: root, encoding: 'utf-8' },
  )
  const changed = Number(/新增 (\d+) 条/.exec(back)?.[1] || 0) + Number(/更新 (\d+) 条/.exec(back)?.[1] || 0)
  console.log(`往返 ${total} 条规则，变更 ${changed} 条`)
  if (changed !== 0) {
    console.error(back)
    throw new Error('往返后仍有改动，说明导出/导入不对称')
  }
  console.log('通过')
} catch (error) {
  console.error(`失败：${error.message}`)
  process.exitCode = 1
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}