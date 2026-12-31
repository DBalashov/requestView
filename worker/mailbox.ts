import { DurableObject } from 'cloudflare:workers'
import { UUID } from '../shared/routes'

/** Почта этого поддомена приходит в Worker через catch-all: см. «Письма» в CLAUDE.md. */
const EMAIL_DOMAIN = 'wh.sapp.gratis'

const MAILBOX_NAME_LENGTH = 8

const SESSION_KEY = 'sessionId'

/**
 * Короткое имя почтового ящика и сессия, которой оно принадлежит. Имя объекта - имя ящика.
 * Без этой записи сессию по началу GUID не найти.
 */
export class Mailbox extends DurableObject<Env> {
  /** Закрепляет имя за сессией навсегда; `false`, если оно уже принадлежит другой. */
  claim(sessionId: string): boolean {
    const owner = this.getSessionId()
    if (owner) return owner === sessionId

    this.ctx.storage.kv.put(SESSION_KEY, sessionId)
    return true
  }

  /** `null`, если имя свободно. */
  getSessionId(): string | null {
    return this.ctx.storage.kv.get<string>(SESSION_KEY) ?? null
  }
}

/** `false`, если имя для этой сессии уже занято: у другой сессии GUID начинается так же. */
export async function claimMailbox(sessionId: string, env: Env): Promise<boolean> {
  return env.MAILBOXES.getByName(mailboxName(sessionId)).claim(sessionId)
}

/** Адрес, который показывает интерфейс: короткий, а если имя занято - с GUID целиком. */
export async function getEmailAddress(sessionId: string, env: Env): Promise<string> {
  const name = (await claimMailbox(sessionId, env)) ? mailboxName(sessionId) : sessionId
  return `${name}@${EMAIL_DOMAIN}`
}

const EMAIL_ADDRESS = new RegExp(`^(${UUID}|[0-9a-f]{${MAILBOX_NAME_LENGTH}})@[^@]+$`, 'i')

/**
 * GUID сессии по адресу получателя, короткому или с GUID целиком; `null`, если адрес ничей.
 * Домен не важен: какая почта сюда приходит, решают правила Email Routing.
 */
export async function findSessionByEmail(address: string, env: Env): Promise<string | null> {
  const name = EMAIL_ADDRESS.exec(address)?.[1]?.toLowerCase()
  if (!name) return null
  return name.length === MAILBOX_NAME_LENGTH ? env.MAILBOXES.getByName(name).getSessionId() : name
}

function mailboxName(sessionId: string): string {
  return sessionId.slice(0, MAILBOX_NAME_LENGTH)
}
