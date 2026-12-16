import data from './builtin-wordlists.json'
/**
 * 内置词表：“词库”页“词书市场”一键导入用。数据由 scripts/generate-builtin-wordlists.py
 * 从 ECDICT（MIT 许可证）生成，只取单词本身和考试标签，不含 ECDICT 的释义、音标、例句——
 * 导入后这些词照样走应用自己的在线查词。要加新词表，改那个脚本重新生成，不要手改这个 json。
 */
export interface BuiltinWordlist {
  id: string
  name: string
  desc: string
  category: string
  words: readonly string[]
}
export const BUILTIN_WORDLISTS: readonly BuiltinWordlist[] = data as BuiltinWordlist[]
export function findBuiltinWordlist(id: string): BuiltinWordlist | undefined {
  return BUILTIN_WORDLISTS.find((w) => w.id === id)
}
/** 内置词书在本地词库里的 id：固定写法，所以重复点“导入”是同一本书，不会越点越多 */
export const builtinBookId = (listId: string): string => `local-list-${listId}`
