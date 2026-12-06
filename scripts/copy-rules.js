#!/usr/bin/env node
// 兼容旧入口：早期文档与部署配置里引用的是 scripts/copy-rules.js。
// 实际逻辑已迁移到 build-index.mjs（校验 + 复制 + 生成 index.json）。
import('./build-index.mjs').catch((error) => {
  console.error(error)
  process.exit(1)
})