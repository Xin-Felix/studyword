import { SeededRandom } from './seeded-random'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
/** 64 个 Base64 字符的码长：前 10 个 1 位，其余 2 位 */
const CODE_LENGTHS = [1, 2, 2, 2, 2, 2]

class TrieNode {
  /** '.' 表示中间节点，还没挂符号 */
  char = '.'
  children = new Map<string, TrieNode>()
}

/** 用 4 位种子生成前缀码树：每个 Base64 字符对应一串 Base32 字符 */
export function buildTrie(seed: string): TrieNode {
  const random = new SeededRandom(seed)
  const head = new TrieNode()
  for (let i = 0; i < 64; i++) {
    const length = CODE_LENGTHS[Math.trunc((i + 1) / 11)]
    let node = head
    for (let k = 0; k < length; k++) {
      let c = BASE32[random.generate(32)]
      while (node.children.has(c) && node.children.get(c)!.char !== '.') {
        c = BASE32[random.generate(32)]
      }
      if (!node.children.has(c)) node.children.set(c, new TrieNode())
      node = node.children.get(c)!
    }
    node.char = BASE64[i]
  }
  return head
}

/** 按前缀码树把密文还原成 Base64 文本，前 `start` 个字符是种子，跳过 */
export function decodeSymbols(head: TrieNode, text: string, start = 4): string {
  let out = ''
  let i = start
  while (i < text.length) {
    if (text[i] === '=') {
      out += '='
      i++
      continue
    }
    let node = head
    const from = i
    while (i < text.length && node.children.has(text[i])) {
      node = node.children.get(text[i])!
      i++
    }
    // 原脚本在这里会死循环，这里直接报错
    if (i === from || node.char === '.') {
      throw new Error(`密文无法解码，位置 ${from}`)
    }
    out += node.char
  }
  return out
}
