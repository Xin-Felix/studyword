export interface Sense {
  pos: string
  cn: string
  en: string
}

export interface Example {
  kind: 'exam' | 'normal'
  /** 含 <vocab>词</vocab> 高亮标记 */
  en: string
  cn: string
  /** 真题出处，如“2016年考研英语一，阅读 Text1” */
  source?: string
  audioUs?: string
  audioUk?: string
}

/** 近义词，按词性分组；本地词库在线查词时有道给了才有 */
export interface Synonym {
  pos: string
  words: string[]
  /** 这组近义词共同的释义，如“遗弃；放弃” */
  cn: string
}

/** 词形变化（派生词），如 abandon 的形容词 abandoned；本地词库在线查词时有道给了才有 */
export interface WordForm {
  pos: string
  word: string
  cn: string
}

export interface Freq {
  count: number
  /** 统计年份区间，如 "86-26" */
  years: string
  /**
   * 真题类别：考研、四级、六级、高考；服务端给了不认识的类型时是空字符串。
   * 老版本存下的词频没有这个字段（undefined），当时只支持考研词书。
   */
  kind?: string
}

export interface Word {
  id: string
  word: string
  ipaUs: string
  ipaUk: string
  audioUs: string
  audioUk: string
  senses: Sense[]
  /** 扇贝熟悉度 1-5，数值越大越熟；0 表示未知 */
  familiarity: number
  unit: string
  examples?: Example[]
  freq?: Freq
  /** 近义词、词形变化、词源：本地词库在线查词时，有道的返回里有才会有；扇贝词库的词没有这几个字段 */
  synonyms?: Synonym[]
  forms?: WordForm[]
  etymology?: string
  /** 例句和词频补全完成的时间戳 */
  extrasAt?: number
  /**
   * 本地词库里的词：在线查词的状态。pending 还没查（没有释义，不会出现在浮窗里），
   * ok 查到了，missing 在线词典里没有这个词。扇贝词库的词没有这个字段。
   */
  lookup?: 'pending' | 'ok' | 'missing'
  /** 最近一次在线查词的时间戳 */
  lookupAt?: number
}

export interface BookInfo {
  id: string
  name: string
  dictionaryId: string
  total: number
}
/** 本地词库里的词 id 都以它开头，不会和扇贝的词 id 撞上（进度表是两种模式共用的） */
export const LOCAL_ID_PREFIX = 'local:'
export const localWordId = (word: string): string => `${LOCAL_ID_PREFIX}${word}`
export const isLocalWordId = (id: string): boolean => id.startsWith(LOCAL_ID_PREFIX)
/** 本地词书的 id 约定：自己导入的叫 mine-<序号>，内置的叫 list-<名字> */
export const LOCAL_BOOK_PREFIX = 'local-'
/** 内置词表（词书市场）在本地词库里的 id：固定写法，重复导入还是同一本书。渲染进程不碰词表数据本身，但要按同样的写法判断某本内置词书是不是已经导入过了 */
export const builtinBookId = (listId: string): string => `${LOCAL_BOOK_PREFIX}list-${listId}`
