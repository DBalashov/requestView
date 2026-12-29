export interface DecodedBody {
  /** Текст тела, а для бинарного - его base64. */
  text: string
  isBinary: boolean
}

export function decodeBody(bodyBase64: string, contentType: string | undefined): DecodedBody {
  const bytes = Uint8Array.from(atob(bodyBase64), (char) => char.charCodeAt(0))
  try {
    return { text: createDecoder(contentType).decode(bytes), isBinary: false }
  } catch {
    return { text: bodyBase64, isBinary: true }
  }
}

function createDecoder(contentType: string | undefined): TextDecoder {
  // ignoreBOM оставляет BOM в тексте: копироваться должно ровно то, что прислали.
  const options = { fatal: true, ignoreBOM: true }
  const charset = /charset="?([^\s;"]+)/i.exec(contentType ?? '')?.[1]
  try {
    return new TextDecoder(charset, options)
  } catch {
    // Кодировку указал отправитель, она может и не существовать.
    return new TextDecoder(undefined, options)
  }
}
