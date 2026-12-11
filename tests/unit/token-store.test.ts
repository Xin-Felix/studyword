import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TokenStore, type Cipher } from '../../src/main/auth/token-store'

const TOKEN = 'aaaaaaaa.bbbbbbbb.cccccccc'
const file = (): string => join(mkdtempSync(join(tmpdir(), 'sw-tok-')), 'secrets.bin')

/** 假的加密器：把字符串倒过来当“密文”，可以控制可用性和是否要求重新加密 */
function fake(opts: { available?: boolean; reEncrypt?: boolean; failEncrypt?: boolean } = {}): Cipher & { encrypts: number } {
  const c = {
    encrypts: 0,
    available: async () => opts.available ?? true,
    encrypt: async (s: string) => {
      c.encrypts++
      if (opts.failEncrypt) throw new Error('钥匙串拒绝访问')
      return Buffer.from(s.split('').reverse().join(''))
    },
    decrypt: async (b: Buffer) => ({ plain: b.toString().split('').reverse().join(''), shouldReEncrypt: opts.reEncrypt ?? false })
  }
  return c
}

describe('TokenStore', () => {
  it('加密可用：落盘内容里没有明文，权限 600，重启后能读回', async () => {
    const path = file()
    const s = new TokenStore(path, fake())
    await s.load()
    await s.set(TOKEN)
    expect(readFileSync(path).includes(TOKEN)).toBe(false)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    const again = new TokenStore(path, fake())
    await again.load()
    expect(again.get()).toBe(TOKEN)
  })

  it('加密不可用：退回明文文件，权限仍是 600', async () => {
    const path = file()
    const s = new TokenStore(path, fake({ available: false }))
    await s.load()
    await s.set(TOKEN)
    expect(await s.isEncrypted()).toBe(false)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    const again = new TokenStore(path, fake({ available: false }))
    await again.load()
    expect(again.get()).toBe(TOKEN)
  })

  it('clear 删除文件；没文件、文件损坏都读成没登录', async () => {
    const path = file()
    const s = new TokenStore(path, fake())
    await s.load()
    expect(s.get()).toBeNull()
    await s.set(TOKEN)
    await s.clear()
    expect(s.get()).toBeNull()
    writeFileSync(path, 'garbage')
    await s.load()
    expect(s.get()).toBeNull()
  })

  it('系统密钥轮换（shouldReEncrypt）时，读取后用新密钥重新加密一遍', async () => {
    const path = file()
    const writer = new TokenStore(path, fake())
    await writer.load()
    await writer.set(TOKEN)
    const cipher = fake({ reEncrypt: true })
    const s = new TokenStore(path, cipher)
    await s.load()
    expect(s.get()).toBe(TOKEN)
    expect(cipher.encrypts).toBe(1)
  })

  it('加密失败（比如钥匙串拒绝）时抛错，内存里也不会留下没存成功的 token', async () => {
    const s = new TokenStore(file(), fake({ failEncrypt: true }))
    await s.load()
    await expect(s.set(TOKEN)).rejects.toThrow('钥匙串拒绝访问')
    expect(s.get()).toBeNull()
  })

  it('override 优先且不落盘', async () => {
    const path = file()
    const s = new TokenStore(path, fake(), TOKEN)
    await s.load()
    expect(s.get()).toBe(TOKEN)
    expect(() => readFileSync(path)).toThrow()
  })

  it('没有 load() 就 get() 会报错，避免误把“还没读”当成“没登录”', () => {
    expect(() => new TokenStore(file(), fake()).get()).toThrow('load')
  })
})
