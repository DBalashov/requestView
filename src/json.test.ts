import { describe, expect, it } from 'vitest'
import { formatJson } from './json'

function format(source: string): string | undefined {
  return formatJson(source)
    ?.map(({ text }) => text)
    .join('')
}

describe('formatJson', () => {
  it.each([
    ['объект', { email: 'jane@example.com', tags: ['a', 'b'], nested: { ok: true, none: null } }],
    ['пустые объект и массив', { object: {}, array: [], both: [{}, []] }],
    ['скобки, запятые и кавычки внутри строк', { 'a,b:{': '\\"}],[{"', path: 'C:\\' }],
    ['числа', [0, -1.5, 1e-7, 1e21]],
    ['строка', 'text'],
    ['число', 42],
  ])('расставляет отступы как JSON.stringify: %s', (_, value) => {
    const expected = JSON.stringify(value, null, 2)
    expect(format(JSON.stringify(value))).toBe(expected)
    expect(format(expected)).toBe(expected)
  })

  it('не меняет большие числа, повторяющиеся ключи и экранирование', () => {
    expect(format('{"id":12345678901234567890,"id":1.0,"s":"\\u0041\\/"}')).toBe(
      '{\n  "id": 12345678901234567890,\n  "id": 1.0,\n  "s": "\\u0041\\/"\n}',
    )
  })

  it('различает ключи и значения', () => {
    const tokens = formatJson('{"a":"b","c":[1,true,null]}')!.filter(({ type }) => type !== 'plain')
    expect(tokens).toEqual([
      { type: 'key', text: '"a"' },
      { type: 'string', text: '"b"' },
      { type: 'key', text: '"c"' },
      { type: 'number', text: '1' },
      { type: 'literal', text: 'true' },
      { type: 'literal', text: 'null' },
    ])
  })

  it.each(['', 'a=1&b=2', '{"a":1', "{'a':1}", '\uFEFF{}'])('возвращает null, если это не JSON: %j', (source) => {
    expect(formatJson(source)).toBeNull()
  })

  it('отказывается форматировать, если отступы раздуют текст', () => {
    const depth = 500_000
    expect(formatJson('['.repeat(depth) + ']'.repeat(depth))).toBeNull()
  })

  it('справляется с телом предельного размера', () => {
    const longString = JSON.stringify('x'.repeat(1024 * 1024 - 2))
    expect(format(longString)).toBe(longString)

    const manyItems = JSON.stringify(Array.from({ length: 100_000 }, (_, i) => i))
    expect(format(manyItems)).toBe(JSON.stringify(JSON.parse(manyItems), null, 2))
  })
})
