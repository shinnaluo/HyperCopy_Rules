/**
 * 极简 JSON Schema 校验器（零依赖）。
 * 只实现规则仓库用得到的子集：type / required / properties / additionalProperties /
 * enum / pattern / minLength / maxLength / items / minItems / minimum / maximum。
 * 目的是让 schema/rule.schema.json 成为唯一真相，而不必安装 ajv。
 */

function typeOf(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (Number.isInteger(value)) return 'integer'
  return typeof value
}

function matchesType(value, expected) {
  const actual = typeOf(value)
  if (expected === 'number') return actual === 'number' || actual === 'integer'
  if (expected === 'integer') return actual === 'integer'
  return actual === expected
}

const TYPE_LABEL = {
  object: '对象',
  array: '数组',
  string: '字符串',
  number: '数字',
  integer: '整数',
  boolean: '布尔值',
  null: 'null',
}

export function validateSchema(value, schema, path = '$') {
  const errors = []
  const fail = (message) => errors.push({ path, message })

  if (schema.type && !matchesType(value, schema.type)) {
    fail(`应为${TYPE_LABEL[schema.type] || schema.type}，实际是${TYPE_LABEL[typeOf(value)] || typeOf(value)}`)
    return errors
  }

  if (schema.enum && !schema.enum.includes(value)) {
    fail(`取值 "${value}" 不在允许范围内（${schema.enum.join(' / ')}）`)
  }

  if (schema.const !== undefined && value !== schema.const) {
    fail(`取值必须为 ${JSON.stringify(schema.const)}`)
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      fail(`长度不能小于 ${schema.minLength}`)
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      fail(`长度不能超过 ${schema.maxLength}`)
    }
    if (schema.pattern) {
      let regex
      try {
        regex = new RegExp(schema.pattern)
      } catch {
        fail(`schema 里的 pattern 本身无法编译：${schema.pattern}`)
      }
      if (regex && !regex.test(value)) {
        fail(`"${value}" 不符合格式要求 ${schema.pattern}`)
      }
    }
  }

  if (typeof value === 'number' || typeof value === 'integer') {
    if (schema.minimum !== undefined && value < schema.minimum) fail(`不能小于 ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) fail(`不能大于 ${schema.maximum}`)
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      fail(`至少需要 ${schema.minItems} 项`)
    }
    if (schema.items) {
      value.forEach((item, index) => {
        errors.push(...validateSchema(item, schema.items, `${path}[${index}]`))
      })
    }
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required || []) {
      if (!(key in value)) fail(`缺少必填字段 ${key}`)
    }
    const properties = schema.properties || {}
    for (const [key, child] of Object.entries(value)) {
      if (properties[key]) {
        errors.push(...validateSchema(child, properties[key], `${path}.${key}`))
      } else if (schema.additionalProperties === false) {
        fail(`出现未知字段 ${key}（拼写错误？字段清单见 schema/rule.schema.json）`)
      }
    }
  }

  return errors
}