import { describe, expect, it } from 'vitest'
import { parseEmail } from './email'

function toBase64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)))
}

function parse(...lines: string[]) {
  return parseEmail(toBase64(lines.join('\r\n')))
}

describe('parseEmail', () => {
  it('разбирает текст, HTML и вложение', async () => {
    const { text, html, attachments } = await parse(
      'Content-Type: multipart/mixed; boundary=mixed',
      '',
      '--mixed',
      'Content-Type: multipart/alternative; boundary=alt',
      '',
      '--alt',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      toBase64('Привет'),
      '--alt',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<b>Привет</b>',
      '--alt--',
      '--mixed',
      'Content-Type: application/octet-stream',
      'Content-Disposition: attachment; filename="data.bin"',
      'Content-Transfer-Encoding: base64',
      '',
      'AAH/',
      '--mixed--',
      '',
    )

    expect(text?.trim()).toBe('Привет')
    expect(html?.trim()).toBe('<b>Привет</b>')
    expect(attachments).toEqual([
      {
        name: 'data.bin',
        type: 'application/octet-stream',
        content: Uint8Array.of(0, 1, 255),
      },
    ])
  })

  it('отличает отсутствующую часть от присланной', async () => {
    const plain = await parse('Content-Type: text/plain', '', 'hello')
    expect(plain.text?.trim()).toBe('hello')
    expect(plain.html).toBeNull()

    const html = await parse('Content-Type: text/html', '', '<p>hello</p>')
    expect(html.text).toBeNull()
    expect(html.html?.trim()).toBe('<p>hello</p>')
  })

  it('даёт имя вложению без имени', async () => {
    const { attachments } = await parse(
      'Content-Type: image/png',
      'Content-Disposition: attachment',
      '',
      'x',
    )
    expect(attachments.map(({ name }) => name)).toEqual(['Unnamed attachment'])
  })
})
