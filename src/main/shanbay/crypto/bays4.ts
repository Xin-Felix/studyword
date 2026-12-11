import { buildTrie, decodeSymbols } from './prefix-codec'

/** 与网页端 bays4 的 i()：字母 A-Z 为 0-25，其余字符整体后移 */
const letterIndex = (ch: string): number => {
  const c = ch.charCodeAt(0)
  return c >= 65 ? c - 65 : c - 65 + 41
}

/** 前 4 个字符是版本校验和种子，校验不通过说明不是这种加密格式 */
export function isSupported(text: string): boolean {
  if (text.length < 4) return false
  const [a, b, c, d] = [0, 1, 2, 3].map((i) => letterIndex(text[i]))
  return ((32 * a + b) * c + d) % 32 <= 1
}

/** 解开接口里 `{"data": "..."}` 的密文，返回 UTF-8 文本；格式不对时抛错 */
export function decryptPayload(text: string): string {
  if (!isSupported(text)) {
    throw new Error('密文格式不受支持（扇贝可能已更换加密方式）')
  }
  const trie = buildTrie(text.slice(0, 4))
  const base64 = decodeSymbols(trie, text, 4)
  return Buffer.from(base64, 'base64').toString('utf8')
}
