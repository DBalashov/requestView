import { describe, expect, it } from 'vitest'
import { decodeBody } from './body'

function base64(...bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes))
}

describe('decodeBody', () => {
  it('читает UTF-8, если кодировка не указана', () => {
    expect(decodeBody(base64(...new TextEncoder().encode('привет')), undefined)).toEqual({
      text: 'привет',
      isBinary: false,
    })
  })

  it('учитывает кодировку из Content-Type', () => {
    const body = base64(0xef, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2)
    expect(decodeBody(body, 'text/plain; charset="windows-1251"').text).toBe('привет')
  })

  it('не ломается от несуществующей кодировки', () => {
    expect(decodeBody(btoa('ok'), 'text/plain; charset=nope')).toEqual({ text: 'ok', isBinary: false })
  })

  it('отдаёт бинарное тело как base64', () => {
    const body = base64(0x89, 0x50, 0x4e, 0x47, 0xff)
    expect(decodeBody(body, 'image/png')).toEqual({ text: body, isBinary: true })
  })

  it('сохраняет BOM', () => {
    expect(decodeBody(base64(0xef, 0xbb, 0xbf, 0x31), undefined).text).toBe('\uFEFF1')
  })

  it('принимает пустое тело', () => {
    expect(decodeBody('', undefined)).toEqual({ text: '', isBinary: false })
  })
})
