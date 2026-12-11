const JWT = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/

/**
 * 从用户粘贴的内容里取出 auth_token：
 * 接受裸 token、`auth_token=xxx`、或整串 Cookie；其余返回 null。
 */
export function parseTokenInput(input: string): string | null {
  const text = input.trim().replace(/^["']+|["']+$/g, '')
  const m = /(?:^|[;\s])auth_token=([^;\s"']+)/.exec(text)
  const candidate = m ? m[1] : text
  return JWT.test(candidate) ? candidate : null
}

/** 读 JWT 里的 exp，返回毫秒时间戳；读不出来返回 null。只解码，不验签。 */
export function tokenExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    const exp = Number(payload.exp)
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null
  } catch {
    return null
  }
}

export function isExpired(token: string, now: number): boolean {
  const exp = tokenExpiry(token)
  return exp !== null && exp <= now
}
