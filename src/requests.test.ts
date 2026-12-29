import { describe, expect, it } from 'vitest'
import { MAX_REQUESTS } from '../shared/api'
import type { RequestSummary, SessionEvent } from '../shared/api'
import { applyEvent } from './requests'

function request(id: string): RequestSummary {
  return { id, method: 'POST', ip: null, receivedAt: 0, size: 0 }
}

const captured = (id: string): SessionEvent => ({ type: 'request-captured', request: request(id) })
const deleted = (id: string): SessionEvent => ({ type: 'request-deleted', requestId: id })

function ids(initial: string[], ...events: SessionEvent[]): string[] {
  return events.reduce(applyEvent, initial.map(request) as readonly RequestSummary[]).map(({ id }) => id)
}

describe('applyEvent', () => {
  it('ставит новый запрос наверх и не дублирует его', () => {
    expect(ids(['a'], captured('b'), captured('b'))).toEqual(['b', 'a'])
  })

  it('вытесняет самый старый запрос сверх предела', () => {
    const full = Array.from({ length: MAX_REQUESTS }, (_, i) => String(i))
    const result = ids(full, captured('new'))
    expect(result).toHaveLength(MAX_REQUESTS)
    expect(result[0]).toBe('new')
    expect(result).not.toContain(full.at(-1))
  })

  it('удаляет запрос, а повторное удаление ничего не меняет', () => {
    expect(ids(['a', 'b', 'c'], deleted('b'), deleted('b'))).toEqual(['a', 'c'])
  })

  it('не возвращает запрос, который пришёл и был удалён во время загрузки списка', () => {
    expect(ids(['b', 'a'], captured('b'), deleted('b'))).toEqual(['a'])
    expect(ids(['a'], captured('b'), deleted('b'))).toEqual(['a'])
  })
})
