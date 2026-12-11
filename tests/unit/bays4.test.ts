import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decryptPayload, isSupported } from '../../src/main/shanbay/crypto/bays4'

const dir = join(__dirname, '../fixtures/golden')
const read = (name: string): string => readFileSync(join(dir, name), 'utf8')

/**
 * 夹具说明（仓库里不放任何扇贝词汇内容）：
 * - real-empty-*：扇贝服务端返回的真实密文，来自“今日新词”接口（当天没有内容），
 *   用扇贝网页端原版脚本解出来只有空结构。种子各不相同。
 * - 其余：用同一套前缀码树自己编码的密文，内容是自编的；生成时已用网页端原版脚本验证过能还原。
 */
describe('bays4 解码器', () => {
  it.each(['real-empty-1', 'real-empty-2', 'real-empty-3'])('%s：真实服务端密文，与网页端原版脚本的输出逐字一致', (name) => {
    expect(decryptPayload(read(`${name}.cipher.txt`))).toBe(read(`${name}.plain.json`))
  })

  it('三份真实密文的种子互不相同（覆盖不同的前缀码树）', () => {
    const seeds = ['real-empty-1', 'real-empty-2', 'real-empty-3'].map((n) => read(`${n}.cipher.txt`).slice(0, 4))
    expect(new Set(seeds).size).toBe(3)
  })

  it.each(['today_review', 'vocab_senses', 'vocab_examples', 'ext_examples'])('%s：自编内容的密文能还原成原文', (name) => {
    expect(decryptPayload(read(`${name}.cipher.txt`))).toBe(read(`${name}.plain.json`))
  })

  it('同一段含中文、符号、emoji 的文本，8 个不同种子都能还原', () => {
    const { plain, ciphers } = JSON.parse(read('multi-seed.json')) as { plain: string; ciphers: string[] }
    expect(new Set(ciphers.map((c) => c.slice(0, 4))).size).toBe(8)
    for (const c of ciphers) expect(decryptPayload(c)).toBe(plain)
    expect(plain).toContain('✓')
    expect(plain).toContain('🙂')
  })

  it('解出来的是合法 JSON，中文没有乱码', () => {
    const data = JSON.parse(decryptPayload(read('today_review.cipher.txt')))
    expect(data.total).toBe(1000)
    expect(data.objects[0].unit).toMatch(/[\u4e00-\u9fa5]/)
  })

  it('版本校验不通过时抛错，而不是返回空串', () => {
    expect(isSupported('ZZZZabc')).toBe(false)
    expect(() => decryptPayload('ZZZZabc')).toThrow('不受支持')
    expect(() => decryptPayload('')).toThrow()
  })

  it('密文被截断或混入非法字符时抛错，不会死循环', () => {
    const cipher = read('ext_examples.cipher.txt')
    const broken = cipher.slice(0, 4) + '!!!!' + cipher.slice(8)
    expect(() => decryptPayload(broken)).toThrow('无法解码')
  })
})
