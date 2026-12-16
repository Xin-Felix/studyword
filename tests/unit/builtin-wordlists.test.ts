import { describe, expect, it } from 'vitest'
import { isValidWord } from '../../src/shared/wordlist'
import { builtinBookId, BUILTIN_WORDLISTS, findBuiltinWordlist } from '../../src/main/local/builtin-wordlists'
/**
 * 这份数据是脚本生成的（scripts/generate-builtin-wordlists.py），不是手写的，
 * 这里只检查结构：别写错了重名的 id、别混进大写或奇怪符号、别有空列表。
 * 具体有多少词不写死数字，免得每次重新生成都要改测试。
 */
describe('BUILTIN_WORDLISTS：数据本身的完整性', () => {
  it('至少有几本，每本的 id 不重复', () => {
    expect(BUILTIN_WORDLISTS.length).toBeGreaterThanOrEqual(1)
    const ids = BUILTIN_WORDLISTS.map((w) => w.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('每本都有名字、简介、分类，词表不是空的，词都合法（和手动导入走同一套校验）', () => {
    for (const list of BUILTIN_WORDLISTS) {
      expect(list.name.length, list.id).toBeGreaterThan(0)
      expect(list.desc.length, list.id).toBeGreaterThan(0)
      expect(list.category.length, list.id).toBeGreaterThan(0)
      expect(list.words.length, list.id).toBeGreaterThan(100)
      for (const w of list.words) expect(isValidWord(w), `${list.id}: ${w}`).toBe(true)
    }
  })
  it('同一本词表里没有重复词', () => {
    for (const list of BUILTIN_WORDLISTS) expect(new Set(list.words).size, list.id).toBe(list.words.length)
  })
  it('id 本身干净：只含小写字母和数字，不是路径、不带奇怪符号（将来拼进 book id 不会出岔子）', () => {
    for (const list of BUILTIN_WORDLISTS) expect(list.id).toMatch(/^[a-z0-9]+$/)
  })
})
describe('findBuiltinWordlist / builtinBookId', () => {
  it('能按 id 找到对应的词表；大小写不同、不存在的、原型链上的名字都找不到', () => {
    const real = BUILTIN_WORDLISTS[0]
    expect(findBuiltinWordlist(real.id)).toBe(real)
    for (const bad of [real.id.toUpperCase(), 'nope', '', '__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(findBuiltinWordlist(bad), bad).toBeUndefined()
    }
  })
  it('book id 固定是 local-list-<id>，不会和用户自己建的 local-mine-N 撞上', () => {
    for (const list of BUILTIN_WORDLISTS) {
      const id = builtinBookId(list.id)
      expect(id).toBe(`local-list-${list.id}`)
      expect(id).not.toMatch(/^local-mine-/)
    }
  })
})
