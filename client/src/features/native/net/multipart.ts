/**
 * FormData as a multipart/form-data body. The parts stay a Blob made of the original strings and
 * files, so a large file is read slice by slice later instead of being copied into memory here.
 */
export function encodeMultipart(form: FormData, boundary: string = randomBoundary()): { blob: Blob; contentType: string } {
  const parts: BlobPart[] = []
  for (const [name, value] of form.entries()) {
    parts.push(`--${boundary}\r\n`)
    if (typeof value === 'string') {
      parts.push(`Content-Disposition: form-data; name="${escapeName(name)}"\r\n\r\n`, value, '\r\n')
      continue
    }
    const filename = value.name || 'blob'
    parts.push(
      `Content-Disposition: form-data; name="${escapeName(name)}"; filename="${escapeName(filename)}"\r\n`,
      `Content-Type: ${value.type || 'application/octet-stream'}\r\n\r\n`,
      value,
      '\r\n',
    )
  }
  parts.push(`--${boundary}--\r\n`)
  return { blob: new Blob(parts), contentType: `multipart/form-data; boundary=${boundary}` }
}

/** The escaping the HTML multipart/form-data encoding algorithm applies to names and file names. */
export function escapeName(name: string): string {
  return name.replace(/\n/g, '%0A').replace(/\r/g, '%0D').replace(/"/g, '%22')
}

export function randomBoundary(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return `----BookOrbitPPFormBoundary${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}
