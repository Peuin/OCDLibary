function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

/**
 * An editor-supplied link, only if it is a plain https URL with a host and no credentials. Anything
 * else (javascript:, data:, http:, relative paths, control characters) renders no link at all. The
 * server applies the same rule on save; this is the second line for whatever is already stored.
 */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  const raw = value?.trim()
  if (!raw || raw.length > 2048 || hasControlCharacter(raw)) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null
    return url.href
  } catch {
    return null
  }
}
