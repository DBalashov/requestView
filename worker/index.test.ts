import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { MAX_REQUESTS } from '../shared/api'
import type { RequestDetails, RequestSummary, SessionEvent } from '../shared/api'
import { MAX_BODY_BYTES } from './capture'

const ORIGIN = 'https://requestview.test'
const UNKNOWN_SESSION = '00000000-0000-4000-8000-000000000000'

function call(path: string, init?: RequestInit) {
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { redirect: 'manual', ...init }))
}

function post(sessionId: string, body: BodyInit, headers: Record<string, string> = {}) {
  return call(`/${sessionId}`, { method: 'POST', body, headers })
}

async function createSession(): Promise<string> {
  const response = await call('/')
  return response.headers.get('Location')!.slice(1)
}

async function list(sessionId: string): Promise<RequestSummary[]> {
  return (await call(`/api/sessions/${sessionId}/requests`)).json()
}

async function details(sessionId: string, requestId: string): Promise<RequestDetails> {
  return (await call(`/api/sessions/${sessionId}/requests/${requestId}`)).json()
}

describe('GET /', () => {
  it('создаёт сессию и перенаправляет на неё без кеширования', async () => {
    const response = await call('/')

    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toMatch(/^\/[0-9a-f-]{36}$/)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('каждый раз создаёт новую сессию с пустым списком', async () => {
    const first = await createSession()
    const second = await createSession()

    expect(second).not.toBe(first)
    expect(await list(first)).toEqual([])
  })
})

describe('POST /{guid}', () => {
  it('сохраняет запрос и отвечает 200 с пустым телом', async () => {
    const session = await createSession()
    const body = '{"greeting":"привет"}'

    const response = await post(session, body, {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '2001:db8::1',
    })
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('')

    const [summary] = await list(session)
    expect(summary).toMatchObject({
      method: 'POST',
      ip: '2001:db8::1',
      size: new TextEncoder().encode(body).byteLength,
    })

    const saved = await details(session, summary!.id)
    expect(saved.url).toBe(`${ORIGIN}/${session}`)
    expect(new TextDecoder().decode(Uint8Array.fromBase64(saved.bodyBase64))).toBe(body)
  })

  it('не искажает бинарное тело', async () => {
    const session = await createSession()
    const body = Uint8Array.from({ length: 256 }, (_, byte) => byte)
    await post(session, body)

    const [summary] = await list(session)
    const { bodyBase64 } = await details(session, summary!.id)
    expect(Uint8Array.fromBase64(bodyBase64)).toEqual(body)
  })

  it('отделяет заголовки Cloudflare от присланных отправителем', async () => {
    const session = await createSession()
    await post(session, 'x', { 'X-Custom': 'mine', 'CF-Connecting-IP': '192.0.2.1' })

    const [summary] = await list(session)
    const { headers } = await details(session, summary!.id)
    expect(headers).toContainEqual({ name: 'x-custom', value: 'mine', addedByCloudflare: false })
    expect(headers).toContainEqual({
      name: 'cf-connecting-ip',
      value: '192.0.2.1',
      addedByCloudflare: true,
    })
  })

  it.each([
    ['присланный', 'br;q=1.0', { value: 'br;q=1.0', addedByCloudflare: false }],
    ['подставленный Cloudflare', undefined, { value: 'gzip, br', addedByCloudflare: true }],
  ])('распознаёт accept-encoding: %s', async (_, clientAcceptEncoding, expected) => {
    const session = await createSession()
    await call(`/${session}`, {
      method: 'POST',
      body: 'x',
      headers: { 'Accept-Encoding': 'gzip, br' },
      cf: { clientAcceptEncoding },
    })

    const [summary] = await list(session)
    const { headers } = await details(session, summary!.id)
    expect(headers).toContainEqual({ name: 'accept-encoding', ...expected })
  })

  it('принимает запрос из HTML-формы, хотя браузер считает его навигацией', async () => {
    const session = await createSession()
    const response = await post(session, 'a=1', { 'Sec-Fetch-Mode': 'navigate' })

    expect(response.status).toBe(200)
    expect(await list(session)).toHaveLength(1)
  })

  it('хранит только последние запросы, новые сверху', async () => {
    const session = await createSession()
    for (let size = 1; size <= MAX_REQUESTS + 2; size++) await post(session, 'x'.repeat(size))

    const sizes = (await list(session)).map(({ size }) => size)
    expect(sizes).toHaveLength(MAX_REQUESTS)
    expect(sizes[0]).toBe(MAX_REQUESTS + 2)
    expect(sizes.at(-1)).toBe(3)
  })

  it('принимает тело предельного размера и отклоняет большее', async () => {
    const session = await createSession()

    expect((await post(session, new Uint8Array(MAX_BODY_BYTES))).status).toBe(200)
    expect((await post(session, new Uint8Array(MAX_BODY_BYTES + 1))).status).toBe(413)
    expect(await list(session)).toHaveLength(1)
  })

  it('проверяет размер и без Content-Length', async () => {
    const session = await createSession()
    const chunk = new Uint8Array(MAX_BODY_BYTES / 2)
    const stream = new ReadableStream({
      start(controller) {
        for (let i = 0; i < 3; i++) controller.enqueue(chunk)
        controller.close()
      },
    })

    expect((await post(session, stream)).status).toBe(413)
    expect(await list(session)).toEqual([])
  })
})

describe('незащищённый http', () => {
  const HTTP = { 'X-Forwarded-Proto': 'http' }

  it.each(['/', `/${UNKNOWN_SESSION}?a=1`, `/api/sessions/${UNKNOWN_SESSION}/requests`])(
    'перенаправляет GET %s на https',
    async (path) => {
      const response = await exports.default.fetch(
        new Request(`http://requestview.test${path}`, { redirect: 'manual', headers: HTTP }),
      )
      expect(response.status).toBe(301)
      expect(response.headers.get('Location')).toBe(`${ORIGIN}${path}`)
    },
  )

  it('принимает POST: старые отправители могут не уметь https', async () => {
    const session = await createSession()

    expect((await post(session, 'x', HTTP)).status).toBe(200)
    expect(await list(session)).toHaveLength(1)
  })
})

describe('несуществующая сессия', () => {
  it('отвечает 404 и не создаётся от обращений к ней', async () => {
    expect((await post(UNKNOWN_SESSION, 'x')).status).toBe(404)

    const response = await call(`/api/sessions/${UNKNOWN_SESSION}/requests`)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'session_not_found' })

    expect((await post(UNKNOWN_SESSION, 'x')).status).toBe(404)
  })
})

describe('API', () => {
  it('не отдаёт запрос через чужую сессию', async () => {
    const owner = await createSession()
    const stranger = await createSession()
    await post(owner, 'secret')
    const [summary] = await list(owner)

    const response = await call(`/api/sessions/${stranger}/requests/${summary!.id}`)
    expect(response.status).toBe(404)
  })

  it('запрещает кешировать ответы', async () => {
    const response = await call(`/api/sessions/${await createSession()}/requests`)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('отвечает 405 на остальные методы', async () => {
    const session = await createSession()
    const response = await call(`/${session}`, { method: 'PUT', body: 'x' })

    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET, POST')
    expect(await list(session)).toEqual([])
  })
})

describe('DELETE запроса', () => {
  function remove(sessionId: string, requestId: string) {
    return call(`/api/sessions/${sessionId}/requests/${requestId}`, { method: 'DELETE' })
  }

  it('удаляет только указанный запрос', async () => {
    const session = await createSession()
    for (const body of ['1', '22', '333']) await post(session, body)
    const [newest, middle, oldest] = await list(session)

    expect((await remove(session, middle!.id)).status).toBe(204)
    expect(await list(session)).toEqual([newest, oldest])
    expect((await call(`/api/sessions/${session}/requests/${middle!.id}`)).status).toBe(404)
  })

  it('отвечает 404 на повторное удаление', async () => {
    const session = await createSession()
    await post(session, 'x')
    const [summary] = await list(session)
    await remove(session, summary!.id)

    expect((await remove(session, summary!.id)).status).toBe(404)
  })

  it('не удаляет запрос чужой сессии', async () => {
    const owner = await createSession()
    const stranger = await createSession()
    await post(owner, 'x')
    const [summary] = await list(owner)

    expect((await remove(stranger, summary!.id)).status).toBe(404)
    expect((await remove(UNKNOWN_SESSION, summary!.id)).status).toBe(404)
    expect(await list(owner)).toHaveLength(1)
  })

  it('не даёт удалить весь список одним запросом', async () => {
    const session = await createSession()
    const response = await call(`/api/sessions/${session}/requests`, { method: 'DELETE' })
    expect(response.status).toBe(405)
  })
})

describe('WebSocket', () => {
  it('сообщает о новых и удалённых запросах только своей сессии', async () => {
    const session = await createSession()
    const other = await createSession()
    const { webSocket } = await call(`/api/sessions/${session}/ws`, {
      headers: { Upgrade: 'websocket' },
    })
    const events: SessionEvent[] = []
    webSocket!.addEventListener('message', ({ data }) => {
      events.push(JSON.parse(data as string))
    })
    webSocket!.accept()

    await post(other, 'чужой')
    await post(session, 'свой')
    const [summary] = await list(session)
    await call(`/api/sessions/${session}/requests/${summary!.id}`, { method: 'DELETE' })
    await expect.poll(() => events).toHaveLength(2)

    expect(events).toEqual([
      { type: 'request-captured', request: summary },
      { type: 'request-deleted', requestId: summary!.id },
    ])
    webSocket!.close()
  })

  it('требует Upgrade и существующую сессию', async () => {
    const session = await createSession()
    expect((await call(`/api/sessions/${session}/ws`)).status).toBe(426)

    const response = await call(`/api/sessions/${UNKNOWN_SESSION}/ws`, {
      headers: { Upgrade: 'websocket' },
    })
    expect(response.status).toBe(404)
  })
})
