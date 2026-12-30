import PostalMime from 'postal-mime'
import type { Email } from 'postal-mime'
import { decodeBase64 } from './body'

export interface EmailAttachment {
  name: string
  type: string
  content: Uint8Array<ArrayBuffer>
}

export interface EmailContent {
  /** `null`, если в письме нет такой части. */
  text: string | null
  html: string | null
  attachments: EmailAttachment[]
}

/** Бросает ошибку, если письмо превышает пределы парсера, например по вложенности частей. */
export async function parseEmail(rawBase64: string): Promise<EmailContent> {
  const { text, html, attachments } = await PostalMime.parse(decodeBase64(rawBase64))
  return {
    text: text ?? null,
    html: html ?? null,
    attachments: attachments.map(toAttachment),
  }
}

function toAttachment(attachment: Email['attachments'][number]): EmailAttachment {
  const { filename, mimeType, content } = attachment
  return {
    name: filename || 'Unnamed attachment',
    type: mimeType,
    // С настройками по умолчанию парсер отдаёт байты, строка здесь только по типу.
    content: typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content),
  }
}
