import { defineConfig } from 'vitepress'

// 规则复制与 index.json 生成统一由 scripts/build-index.mjs 负责（docs:dev / docs:build 前置执行），
// 这里不再重复实现一份，避免两处逻辑不一致。

export default defineConfig({
  title: 'HyperCopy',
  description: '安卓通用复制直达增强模块',

  transformPageData(pageData) {
    if (pageData.relativePath === 'CHANGELOG.md') {
      pageData.frontmatter.outline = { level: 1 }
    }
  },

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: '/icon.png' }]
  ],

  rewrites: {
    'en/getting-started.md': 'en/getting-started.md',
    'en/index.md': 'en/index.md',
    'en/rule-creation.md': 'en/rule-creation.md',
    'en/rule-submission.md': 'en/rule-submission.md',
    'en/donors.md': 'en/donors.md'
  },

  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      themeConfig: {
        nav: nav('zh'),
        sidebar: sidebar('zh'),
        editLink: {
          pattern: 'https://github.com/1812z/HyperCopy/edit/main/docs/:path',
          text: '在 GitHub 上编辑此页面'
        }
      }
    },
    en: {
      label: 'English',
      lang: 'en-US',
      themeConfig: {
        nav: nav('en'),
        sidebar: sidebar('en'),
        editLink: {
          pattern: 'https://github.com/1812z/HyperCopy/edit/main/docs/en/:path',
          text: 'Edit this page on GitHub'
        }
      }
    }
  },

  themeConfig: {
    logo: '/icon.png',
    socialLinks: [
      { icon: 'github', link: 'https://github.com/1812z/HyperCopy' }
    ],
    footer: {
      message: '基于 MIT 许可证发布',
      copyright: 'Copyright 2026-present 1812z'
    }
  }
})

function nav(lang: string) {
  if (lang === 'zh') {
    return [
      { text: '快速上手', link: '/getting-started', activeMatch: '/getting-started' },
      { text: '制作规则', link: '/rule-creation', activeMatch: '/rule-creation' },
      { text: '字段说明', link: '/rule-json', activeMatch: '/rule-json' },
      { text: '上传规则', link: '/rule-submission', activeMatch: '/rule-submission' },
      { text: '赞助者', link: '/donors', activeMatch: '/donors' }
    ]
  }
  return [
    { text: 'Quick Start', link: '/en/getting-started', activeMatch: '/en/getting-started' },
    { text: 'Create Rules', link: '/en/rule-creation', activeMatch: '/en/rule-creation' },
    { text: 'Submit Rules', link: '/en/rule-submission', activeMatch: '/en/rule-submission' },
    { text: 'Donors', link: '/en/donors', activeMatch: '/en/donors' }
  ]
}

function sidebar(lang: string) {
  if (lang === 'zh') {
    return [
      {
        text: '开始使用',
        items: [
          { text: '快速上手', link: '/getting-started' }
        ]
      },
      {
        text: '规则',
        items: [
          { text: '制作规则', link: '/rule-creation' },
          { text: '字段说明', link: '/rule-json' },
          { text: '上传规则', link: '/rule-submission' }
        ]
      },
      {
        text: '支持',
        items: [
          { text: '赞助者', link: '/donors' }
        ]
      }
    ]
  }
  return [
    {
      text: 'Getting Started',
      items: [
        { text: 'Quick Start', link: '/en/getting-started' }
      ]
    },
    {
      text: 'Rules',
      items: [
        { text: 'Creating Rules', link: '/en/rule-creation' },
        { text: 'Submitting Rules', link: '/en/rule-submission' }
      ]
    },
    {
      text: 'Support',
      items: [
        { text: 'Donors', link: '/en/donors' }
      ]
    }
  ]
}
