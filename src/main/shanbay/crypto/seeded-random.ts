/**
 * 扇贝网页端 bays4 解码器里的伪随机数发生器（TinyMT32 变体）。
 * 全部按无符号 32 位整数运算，与网页端脚本逐步对应。
 */
const MASK31 = 0x7fffffff

export class SeededRandom {
  private status: number[] = [0, 0, 0, 0]
  private readonly mat1: number
  private readonly mat2: number
  private readonly tmat: number

  constructor(seed: string) {
    for (let i = 0; i < 4; i++) {
      this.status[i] = seed.length > i ? seed.charCodeAt(i) >>> 0 : 110
    }
    this.mat1 = this.status[1]
    this.mat2 = this.status[2]
    this.tmat = this.status[3]
    this.init()
  }

  private init(): void {
    const s = this.status
    for (let t = 0; t < 7; t++) {
      const prev = s[t & 3]
      const mixed = Math.imul(1812433253, (prev ^ (prev >>> 30)) >>> 0) >>> 0
      s[(t + 1) & 3] = (s[(t + 1) & 3] ^ ((t + 1 + mixed) >>> 0)) >>> 0
    }
    if ((s[0] & MASK31) === 0 && s[1] === 0 && s[2] === 0 && s[3] === 0) {
      s[0] = 66
      s[1] = 65
      s[2] = 89
      s[3] = 83
    }
    for (let i = 0; i < 8; i++) this.nextState()
  }

  private nextState(): void {
    const s = this.status
    let x = ((s[0] & MASK31) ^ s[1] ^ s[2]) >>> 0
    x = (x ^ (x << 1)) >>> 0
    const y = (s[3] ^ ((s[3] >>> 1) ^ x)) >>> 0
    s[0] = s[1]
    s[1] = s[2]
    s[2] = (x ^ (y << 10)) >>> 0
    s[3] = y
    const mask = -(y & 1)
    s[1] = (s[1] ^ (mask & this.mat1)) >>> 0
    s[2] = (s[2] ^ (mask & this.mat2)) >>> 0
  }

  /** 返回 [0, n) 的整数 */
  generate(n: number): number {
    this.nextState()
    const s = this.status
    const e = (s[0] ^ (s[2] >>> 8)) >>> 0
    let r = (s[3] ^ e) >>> 0
    r = (r ^ (-(e & 1) & this.tmat)) >>> 0
    return r % n
  }
}
