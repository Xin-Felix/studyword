import { builtinBookId } from '../../shared/words'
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
/** book id 的写法在 shared/words.ts 里（渲染进程也要按同样的写法判断某本是不是已经导入过了） */
export { builtinBookId }
