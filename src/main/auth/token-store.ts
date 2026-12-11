import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export interface Cipher {
  available(): Promise<boolean>
  encrypt(plain: string): Promise<Buffer>
  /** shouldReEncrypt 为 true 表示系统密钥已轮换，应该用新密钥重新加密一遍 */
  decrypt(data: Buffer): Promise<{ plain: string; shouldReEncrypt: boolean }>
}

const ENC = Buffer.from('enc1:')
const RAW = Buffer.from('raw1:')

/**
 * 登录 token 的落盘位置。优先用系统凭据库加密（macOS 钥匙串），
 * 加密不可用时退回明文文件，权限 600。override 只用于开发调试，不落盘。
 *
 * 启动时 load() 一次，把明文放进内存；之后 get() 是同步读内存，
 * 这样每个网络请求取 token 不必再碰钥匙串，也能用 Electron 推荐的异步加解密接口。
 */
export class TokenStore {
  private token: string | null = null
  private loaded = false

  constructor(
    private readonly path: string,
    private readonly cipher: Cipher,
    private readonly override: string | null = null
  ) {}

  async load(): Promise<void> {
    this.loaded = true
    this.token = null
    let buf: Buffer
    try {
      buf = await readFile(this.path)
    } catch {
      return
    }
    try {
      if (buf.subarray(0, ENC.length).equals(ENC)) {
        const r = await this.cipher.decrypt(buf.subarray(ENC.length))
        this.token = r.plain
        if (r.shouldReEncrypt) await this.write(r.plain)
      } else if (buf.subarray(0, RAW.length).equals(RAW)) {
        this.token = buf.subarray(RAW.length).toString('utf8')
      }
    } catch {
      // 钥匙串里的密钥换了或文件损坏：当作没登录，让用户重新登录
      this.token = null
    }
  }

  get(): string | null {
    if (!this.loaded) throw new Error('TokenStore 还没有 load()')
    return this.override || this.token
  }

  async set(token: string): Promise<void> {
    await this.write(token)
    this.token = token
  }

  async clear(): Promise<void> {
    this.token = null
    await rm(this.path, { force: true })
  }

  async isEncrypted(): Promise<boolean> {
    return this.cipher.available()
  }

  private async write(token: string): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true })
    const body = (await this.cipher.available())
      ? Buffer.concat([ENC, await this.cipher.encrypt(token)])
      : Buffer.concat([RAW, Buffer.from(token, 'utf8')])
    await writeFile(this.path, body, { mode: 0o600 })
    await chmod(this.path, 0o600)
  }
}
