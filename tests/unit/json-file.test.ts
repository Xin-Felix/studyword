import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JsonFile } from '../../src/main/store/json-file'

const tmp = (): string => mkdtempSync(join(tmpdir(), 'sw-json-'))

afterEach(() => vi.useRealTimers())

describe('JsonFile', () => {
  it('文件不存在时返回默认值', () => {
    const f = new JsonFile(join(tmp(), 'a.json'), () => ({ n: 0 }))
    expect(f.load()).toEqual({ n: 0 })
  })

  it('flush 同步写盘，且不留临时文件', () => {
    const dir = tmp()
    const f = new JsonFile(join(dir, 'a.json'), () => ({ n: 0 }))
    f.save({ n: 7 })
    f.flush()
    expect(JSON.parse(readFileSync(join(dir, 'a.json'), 'utf8'))).toEqual({ n: 7 })
    expect(readdirSync(dir)).toEqual(['a.json'])
  })

  it('延迟内的多次保存合并成一次，写的是最后一份', async () => {
    vi.useFakeTimers()
    const dir = tmp()
    const f = new JsonFile(join(dir, 'a.json'), () => ({ n: 0 }), 1000)
    f.save({ n: 1 })
    f.save({ n: 2 })
    f.save({ n: 3 })
    expect(existsSync(join(dir, 'a.json'))).toBe(false)
    vi.advanceTimersByTime(1000)
    vi.useRealTimers()
    await f.idle()
    expect(JSON.parse(readFileSync(join(dir, 'a.json'), 'utf8'))).toEqual({ n: 3 })
  })

  it('文件损坏时留备份并返回默认值', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'a.json'), '{"n": 1')
    const f = new JsonFile(join(dir, 'a.json'), () => ({ n: 0 }))
    expect(f.load()).toEqual({ n: 0 })
    expect(readdirSync(dir).some((n) => n.startsWith('a.json.corrupt-'))).toBe(true)
  })

  it('没有待写内容时 flush 什么都不做', () => {
    const dir = tmp()
    new JsonFile(join(dir, 'a.json'), () => ({})).flush()
    expect(readdirSync(dir)).toEqual([])
  })
})
