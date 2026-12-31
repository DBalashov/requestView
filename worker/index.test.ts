import { evictDurableObject, runInDurableObject } from 'cloudflare:test'
import { env, exports } from 'cloudflare:workers'
import { describe, expect, it, vi } from 'vitest'
import { MAX_REQUESTS } from '../shared/api'
import type { RequestDetails, RequestSummary, SessionEmail, SessionEvent } from '../shared/api'
import type { ResponseSettings } from '../shared/response'
import { MAX_BODY_BYTES } from './capture'
import worker from './index'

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

async function emailAddress(sessionId: string): Promise<string> {
  const response = await call(`/api/sessions/${sessionId}/email`)
  return (await response.json<SessionEmail>()).address
}

/** Доставляет письмо в Worker; возвращает причину отказа или `null`, если письмо принято. */
async function sendEmail(
  to: string,
  source: string | Uint8Array<ArrayBuffer>,
  from = 'bounce@example.com',
): Promise<string | null> {
  const raw = typeof source === 'string' ? new TextEncoder().encode(source) : source
  let rejection: string | null = null
  const message = {
    from,
    to,
    raw: new Blob([raw]).stream(),
    rawSize: raw.byteLength,
    setReject: (reason: string) => void (rejection = reason),
  }
  await worker.email(message as unknown as ForwardableEmailMessage, env)
  return rejection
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

describe('настраиваемый ответ', () => {
  function configure(sessionId: string, settings: unknown) {
    return call(`/api/sessions/${sessionId}/response`, {
      method: 'PUT',
      body: JSON.stringify(settings),
    })
  }

  async function configured(sessionId: string): Promise<ResponseSettings> {
    return (await call(`/api/sessions/${sessionId}/response`)).json()
  }

  it('по умолчанию 200 с пустым телом', async () => {
    expect(await configured(await createSession())).toEqual({ status: 200, body: '' })
  })

  it('отвечает заданным кодом и JSON без искажений', async () => {
    const session = await createSession()
    const body = '{ "id": 12345678901234567890, "text": "привет" }'
    expect((await configure(session, { status: 201, body })).status).toBe(204)
    expect(await configured(session)).toEqual({ status: 201, body })

    const response = await post(session, 'x')
    expect(response.status).toBe(201)
    expect(response.headers.get('Content-Type')).toBe('application/json')
    expect(await response.text()).toBe(body)
    expect(await list(session)).toHaveLength(1)
  })

  it.each([
    ['пустой', ''],
    ['из пробелов', '  \n'],
    ['невалидный', '{"a":1'],
  ])('%s JSON: сохраняется, но тело ответа пустое', async (_, body) => {
    const session = await createSession()
    await configure(session, { status: 503, body })

    const response = await post(session, 'x')
    expect(response.status).toBe(503)
    expect(response.headers.get('Content-Type')).toBeNull()
    expect(await response.text()).toBe('')
    expect(await configured(session)).toEqual({ status: 503, body })
  })

  it.each([200, 204, 205, 301, 304, 404, 599])('отвечает кодом %d', async (status) => {
    const session = await createSession()
    await configure(session, { status, body: '{"ok":true}' })

    const response = await post(session, 'x')
    expect(response.status).toBe(status)
    expect(await response.text()).toBe([204, 205, 304].includes(status) ? '' : '{"ok":true}')
  })

  it.each([
    [{ status: 199, body: '' }],
    [{ status: 600, body: '' }],
    [{ status: 200.5, body: '' }],
    [{ status: '200', body: '' }],
    [{ status: 200 }],
    [null],
  ])('не принимает %j', async (settings) => {
    const session = await createSession()
    expect((await configure(session, settings)).status).toBe(400)
    expect(await configured(session)).toEqual({ status: 200, body: '' })
  })

  it('не действует на другие сессии', async () => {
    const session = await createSession()
    const other = await createSession()
    await configure(session, { status: 500, body: '' })

    expect((await post(other, 'x')).status).toBe(200)
    expect((await configure(UNKNOWN_SESSION, { status: 200, body: '' })).status).toBe(404)
    expect((await post(UNKNOWN_SESSION, 'x')).status).toBe(404)
  })

  it('не принимает слишком большое тело ответа', async () => {
    const session = await createSession()
    const body = 'x'.repeat(MAX_BODY_BYTES)
    expect((await configure(session, { status: 200, body })).status).toBe(413)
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
  it('сообщает об изменениях только своей сессии', async () => {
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
    const response: ResponseSettings = { status: 202, body: '{}' }
    await call(`/api/sessions/${session}/response`, {
      method: 'PUT',
      body: JSON.stringify(response),
    })
    await expect.poll(() => events).toHaveLength(3)

    expect(events).toEqual([
      { type: 'request-captured', request: summary },
      { type: 'request-deleted', requestId: summary!.id },
      { type: 'response-changed', response },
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

describe('письма', () => {
  const EMAIL = [
    'Received: from mail.example.com by cloudflare-email.net (cloudflare) id 1',
    'Authentication-Results: mx.cloudflare.net; spf=pass',
    'Authentication-Results: mx.cloudflare.net; dkim=pass',
    'Received: from laptop by mail.example.com',
    'From: =?utf-8?B?0JDQu9C40YHQsA==?= <alice@example.com>',
    'Subject: =?utf-8?B?0J/RgNC40LLQtdGC?=',
    '',
    'Текст: не заголовок',
    '',
  ].join('\r\n')

  it('сохраняет исходник без изменений, а отправителя и тему раскодирует', async () => {
    const session = await createSession()
    expect(await sendEmail(await emailAddress(session), EMAIL)).toBeNull()

    const [summary] = await list(session)
    expect(summary).toMatchObject({
      method: 'EMAIL',
      ip: null,
      size: new TextEncoder().encode(EMAIL).byteLength,
      email: {
        from: 'Алиса <alice@example.com>',
        envelopeFrom: 'bounce@example.com',
        subject: 'Привет',
      },
    })

    const saved = await details(session, summary!.id)
    expect(saved.url).toBe(await emailAddress(session))
    expect(new TextDecoder().decode(Uint8Array.fromBase64(saved.bodyBase64))).toBe(EMAIL)
  })

  it('сохраняет порядок заголовков и не выдаёт присланные за заголовки Cloudflare', async () => {
    const session = await createSession()
    await sendEmail(await emailAddress(session), EMAIL)

    const [summary] = await list(session)
    const { headers } = await details(session, summary!.id)
    expect(headers.map(({ name, addedByCloudflare }) => [name, addedByCloudflare])).toEqual([
      ['Received', true],
      ['Authentication-Results', true],
      ['Authentication-Results', false],
      ['Received', false],
      ['From', false],
      ['Subject', false],
    ])
  })

  it.each([
    ['без заголовка From', 'Subject: x\n\nbody', 'bounce@example.com', 'bounce@example.com'],
    ['с пустым конвертом', 'From: a@example.com\n\nbody', '', 'a@example.com'],
    ['без тела', 'From: a@example.com', 'bounce@example.com', 'a@example.com'],
    ['пустое', '', '', ''],
  ])('принимает письмо %s', async (_, source, envelopeFrom, from) => {
    const session = await createSession()
    expect(await sendEmail(await emailAddress(session), source, envelopeFrom)).toBeNull()

    const [summary] = await list(session)
    expect(summary!.email).toMatchObject({ from, envelopeFrom })
  })

  it('не различает регистр адреса и не зависит от домена', async () => {
    const session = await createSession()
    const name = session.slice(0, 8).toUpperCase()
    expect(await sendEmail(`${name}@mail.example.com`, EMAIL)).toBeNull()
    expect(await list(session)).toHaveLength(1)
  })

  it('принимает и длинный адрес с GUID целиком', async () => {
    const session = await createSession()
    expect(await sendEmail(`${session}@wh.sapp.gratis`, EMAIL)).toBeNull()
    expect(await list(session)).toHaveLength(1)
  })

  it.each([
    ['адрес без GUID', 'info@wh.sapp.gratis'],
    ['GUID с лишними символами', `x${UNKNOWN_SESSION}@wh.sapp.gratis`],
    ['несуществующую сессию', `${UNKNOWN_SESSION}@wh.sapp.gratis`],
    ['свободный короткий адрес', '00000000@wh.sapp.gratis'],
    ['слишком короткий адрес', '0000000@wh.sapp.gratis'],
  ])('отклоняет %s', async (_, address) => {
    expect(await sendEmail(address, EMAIL)).toBe('Address does not exist')
    expect((await call(`/api/sessions/${UNKNOWN_SESSION}/requests`)).status).toBe(404)
  })

  it('принимает письмо предельного размера и отклоняет большее', async () => {
    const session = await createSession()
    const address = await emailAddress(session)

    expect(await sendEmail(address, new Uint8Array(MAX_BODY_BYTES))).toBeNull()
    expect(await sendEmail(address, new Uint8Array(MAX_BODY_BYTES + 1))).toBe('Message is too large')
    expect(await list(session)).toHaveLength(1)
  })

  it('сохраняет письмо, заголовки которого превышают пределы парсера', async () => {
    const session = await createSession()
    const source = 'a:\n'.repeat(40_000)

    expect(await sendEmail(await emailAddress(session), source)).toBeNull()
    const [summary] = await list(session)
    expect(summary!.email).toEqual({
      from: 'bounce@example.com',
      envelopeFrom: 'bounce@example.com',
      subject: '',
    })
  })

  it('лежат в одном списке с запросами и не зависят от настроек ответа', async () => {
    const session = await createSession()
    await call(`/api/sessions/${session}/response`, {
      method: 'PUT',
      body: JSON.stringify({ status: 500, body: '' }),
    })
    await post(session, 'x')
    expect(await sendEmail(await emailAddress(session), EMAIL)).toBeNull()

    const requests = await list(session)
    expect(requests.map(({ method, email }) => [method, email !== null])).toEqual([
      ['EMAIL', true],
      ['POST', false],
    ])
  })
})

describe('почтовый адрес сессии', () => {
  it('состоит из первых восьми символов GUID', async () => {
    const session = await createSession()
    expect(await emailAddress(session)).toBe(`${session.slice(0, 8)}@wh.sapp.gratis`)
  })

  it('не выдаётся несуществующей сессии', async () => {
    const response = await call(`/api/sessions/${UNKNOWN_SESSION}/email`)
    expect(response.status).toBe(404)
    expect(await env.MAILBOXES.getByName('00000000').getSessionId()).toBeNull()
  })

  it('не повторяется: новая сессия с занятым началом GUID получает другой', async () => {
    const taken = await createSession()
    const twin = `${taken.slice(0, 8)}-0000-4000-8000-000000000000` as const
    const free = crypto.randomUUID()
    const randomUUID = vi.spyOn(crypto, 'randomUUID')
    randomUUID.mockReturnValueOnce(twin as typeof free).mockReturnValueOnce(free)

    expect(await createSession()).toBe(free)
    randomUUID.mockRestore()

    await sendEmail(await emailAddress(taken), 'Subject: x')
    expect(await list(taken)).toHaveLength(1)
    expect((await call(`/api/sessions/${twin}/requests`)).status).toBe(404)
  })

  // Так выглядят сессии, созданные до коротких адресов.
  async function createOldSession(sessionId: string = crypto.randomUUID()): Promise<string> {
    await env.SESSIONS.getByName(sessionId).create()
    return sessionId
  }

  it('закрепляется за старой сессией, когда её открывают', async () => {
    const session = await createOldSession()
    const short = `${session.slice(0, 8)}@wh.sapp.gratis`
    expect(await sendEmail(short, 'Subject: x')).toBe('Address does not exist')

    expect(await emailAddress(session)).toBe(short)
    expect(await sendEmail(short, 'Subject: x')).toBeNull()
    expect(await list(session)).toHaveLength(1)
  })

  it('остаётся длинным, если короткий уже занят', async () => {
    const owner = await createSession()
    const session = await createOldSession(`${owner.slice(0, 8)}-0000-4000-8000-000000000000`)
    const address = await emailAddress(session)
    expect(address).toBe(`${session}@wh.sapp.gratis`)

    expect(await sendEmail(address, 'Subject: x')).toBeNull()
    expect(await list(session)).toHaveLength(1)
    expect(await list(owner)).toEqual([])
  })
})

describe('сессия, созданная до приёма писем', () => {
  it('сохраняет старые запросы и принимает письма', async () => {
    const session = await createSession()
    await post(session, 'старый')
    const before = await list(session)

    const stub = env.SESSIONS.getByName(session)
    await runInDurableObject(stub, (_, { storage }) => {
      storage.sql.exec('ALTER TABLE requests DROP COLUMN email')
    })
    await evictDurableObject(stub)

    expect(await list(session)).toEqual(before)
    expect(await sendEmail(await emailAddress(session), 'Subject: new\n\nbody')).toBeNull()
    expect((await list(session)).map(({ method }) => method)).toEqual(['EMAIL', 'POST'])
  })
})
