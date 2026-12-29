export interface JsonToken {
  type: 'key' | 'string' | 'number' | 'literal' | 'plain'
  text: string
}

/** Отступы глубоко вложенного JSON растут квадратично: 1 МБ скобок дал бы гигабайты текста. */
const MAX_FORMATTED_LENGTH = 5_000_000

const INDENT = '  '

/**
 * Расставляет в JSON отступы, не меняя значений: большие числа, повторяющиеся ключи и
 * экранирование остаются как в исходном тексте, поэтому здесь нет `JSON.stringify`.
 *
 * `null`, если это не JSON или результат слишком велик.
 */
export function formatJson(source: string): JsonToken[] | null {
  if (!isJson(source)) return null

  // Дальше разбор опирается на то, что синтаксис уже проверен.
  const tokens: JsonToken[] = []
  let length = 0
  let depth = 0
  let position = 0

  function push(type: JsonToken['type'], text: string) {
    const last = tokens.at(-1)
    if (type === 'plain' && last?.type === 'plain') last.text += text
    else tokens.push({ type, text })
    length += text.length
  }

  function pushLineBreak() {
    push('plain', `\n${INDENT.repeat(depth)}`)
  }

  while (position < source.length) {
    if (length > MAX_FORMATTED_LENGTH) return null

    const char = source[position]!
    if (isWhitespace(char)) {
      position++
    } else if (char === '{' || char === '[') {
      const next = skipWhitespace(source, position + 1)
      if (source[next] === '}' || source[next] === ']') {
        push('plain', char + source[next])
        position = next + 1
      } else {
        push('plain', char)
        depth++
        pushLineBreak()
        position++
      }
    } else if (char === '}' || char === ']') {
      depth--
      pushLineBreak()
      push('plain', char)
      position++
    } else if (char === ',') {
      push('plain', char)
      pushLineBreak()
      position++
    } else if (char === ':') {
      tokens.at(-1)!.type = 'key'
      push('plain', ': ')
      position++
    } else {
      const end = char === '"' ? findStringEnd(source, position) : findScalarEnd(source, position)
      push(scalarType(char), source.slice(position, end))
      position = end
    }
  }

  return tokens
}

function isJson(source: string): boolean {
  try {
    JSON.parse(source)
    return true
  } catch {
    return false
  }
}

function isWhitespace(char: string | undefined): boolean {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t'
}

function skipWhitespace(source: string, position: number): number {
  while (isWhitespace(source[position])) position++
  return position
}

function findStringEnd(source: string, start: number): number {
  let position = start + 1
  while (source[position] !== '"') position += source[position] === '\\' ? 2 : 1
  return position + 1
}

function findScalarEnd(source: string, start: number): number {
  let position = start
  while (position < source.length && !isWhitespace(source[position]) && !',]}'.includes(source[position]!)) {
    position++
  }
  return position
}

function scalarType(firstChar: string): JsonToken['type'] {
  if (firstChar === '"') return 'string'
  return firstChar === 't' || firstChar === 'f' || firstChar === 'n' ? 'literal' : 'number'
}
