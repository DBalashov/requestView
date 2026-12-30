import { DurableObject } from 'cloudflare:workers'
import { MAX_REQUESTS } from '../shared/api'
import type { ApiError, EmailSummary, RequestSummary, SessionEvent } from '../shared/api'
import { DEFAULT_RESPONSE } from '../shared/response'
import type { ResponseSettings } from '../shared/response'
import type { CapturedRequest } from './capture'

type SummaryRow = {
  id: string
  method: string
  ip: string | null
  received_at: number
  size: number
  email: string | null
}

type RequestRow = SummaryRow & {
  url: string
  origin: string
  headers: string
  body: ArrayBuffer
}

const RESPONSE_KEY = 'response'

/** Одна сессия: её запросы и открытые вкладки. Имя объекта - GUID сессии. */
export class Session extends DurableObject<Env> {
  readonly #sql = this.ctx.storage.sql

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.#addMissingColumns()
  }

  create(): void {
    this.#sql.exec(`
      CREATE TABLE IF NOT EXISTS requests (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        method TEXT NOT NULL,
        url TEXT NOT NULL,
        ip TEXT,
        received_at INTEGER NOT NULL,
        size INTEGER NOT NULL,
        origin TEXT NOT NULL,
        headers TEXT NOT NULL,
        body BLOB NOT NULL,
        email TEXT
      )
    `)
  }

  /** Возвращает, чем ответить отправителю; `null`, если такой сессии нет. */
  capture(request: CapturedRequest): ResponseSettings | null {
    if (!this.#exists()) return null

    this.#sql.exec(
      `INSERT INTO requests (id, method, url, ip, received_at, size, origin, headers, body, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      request.id,
      request.method,
      request.url,
      request.ip,
      request.receivedAt,
      request.size,
      JSON.stringify(request.origin),
      JSON.stringify(request.headers),
      request.body,
      request.email && JSON.stringify(request.email),
    )
    this.#sql.exec(
      `DELETE FROM requests
       WHERE seq NOT IN (SELECT seq FROM requests ORDER BY seq DESC LIMIT ?)`,
      MAX_REQUESTS,
    )

    const { id, method, ip, receivedAt, size, email } = request
    this.#broadcast({
      type: 'request-captured',
      request: { id, method, ip, receivedAt, size, email },
    })
    return this.#response()
  }

  /** Новые сверху; `null`, если такой сессии нет. */
  list(): RequestSummary[] | null {
    if (!this.#exists()) return null

    return this.#sql
      .exec<SummaryRow>(
        'SELECT id, method, ip, received_at, size, email FROM requests ORDER BY seq DESC',
      )
      .toArray()
      .map(toSummary)
  }

  /** `null`, если нет сессии или запроса в ней. */
  get(requestId: string): CapturedRequest | null {
    if (!this.#exists()) return null

    const [row] = this.#sql
      .exec<RequestRow>(
        `SELECT id, method, url, ip, received_at, size, origin, headers, body, email
         FROM requests WHERE id = ?`,
        requestId,
      )
      .toArray()
    if (!row) return null

    return {
      ...toSummary(row),
      url: row.url,
      origin: JSON.parse(row.origin),
      headers: JSON.parse(row.headers),
      body: row.body,
    }
  }

  /** `false`, если нет сессии или запроса в ней. */
  remove(requestId: string): boolean {
    if (!this.#exists()) return false

    const deleted = this.#sql
      .exec('DELETE FROM requests WHERE id = ? RETURNING id', requestId)
      .toArray()
    if (!deleted.length) return false

    this.#broadcast({ type: 'request-deleted', requestId })
    return true
  }

  /** `null`, если такой сессии нет. */
  getResponse(): ResponseSettings | null {
    return this.#exists() ? this.#response() : null
  }

  /** `false`, если такой сессии нет. */
  setResponse(response: ResponseSettings): boolean {
    if (!this.#exists()) return false

    this.ctx.storage.kv.put(RESPONSE_KEY, response)
    this.#broadcast({ type: 'response-changed', response })
    return true
  }

  #response(): ResponseSettings {
    return this.ctx.storage.kv.get<ResponseSettings>(RESPONSE_KEY) ?? DEFAULT_RESPONSE
  }

  /** Подключение вкладки по WebSocket. */
  override fetch(): Response {
    if (!this.#exists()) {
      return Response.json({ error: 'session_not_found' } satisfies ApiError, { status: 404 })
    }

    const { 0: client, 1: server } = new WebSocketPair()
    // Именно ctx.acceptWebSocket: с ним объект может уснуть при открытых вкладках.
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  /** Таблицу создаёт только `create()`, поэтому обращение к чужому GUID ничего не записывает. */
  #exists(): boolean {
    return (
      this.#sql
        .exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'requests'")
        .toArray().length > 0
    )
  }

  /** Сессии, созданные до приёма писем, хранят таблицу без колонки `email`. */
  #addMissingColumns(): void {
    if (!this.#exists()) return

    const hasEmail = this.#sql
      .exec("SELECT 1 FROM pragma_table_info('requests') WHERE name = 'email'")
      .toArray().length
    if (!hasEmail) this.#sql.exec('ALTER TABLE requests ADD COLUMN email TEXT')
  }

  #broadcast(event: SessionEvent): void {
    const message = JSON.stringify(event)
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(message)
      } catch {
        // Вкладка уже закрывается. При новом подключении она перечитает список.
      }
    }
  }
}

function toSummary(row: SummaryRow): RequestSummary {
  return {
    id: row.id,
    method: row.method,
    ip: row.ip,
    receivedAt: row.received_at,
    size: row.size,
    email: row.email === null ? null : (JSON.parse(row.email) as EmailSummary),
  }
}
