export interface DecodedBody {
  /** Текст тела, а для бинарного - его base64. */
  text: string
  isBinary: boolean
}

export function decodeBody(bodyBase64: string, contentType: string | undefined): DecodedBody {
  try {
    const text = createDecoder(contentType).decode(decodeBase64(bodyBase64))
    return { text, isBinary: false }
  } catch {
    return { text: bodyBase64, isBinary: true }
  }
}

export function decodeBase64(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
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
