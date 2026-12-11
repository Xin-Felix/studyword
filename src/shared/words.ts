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
  /** 例句和词频补全完成的时间戳 */
  extrasAt?: number
}

export interface BookInfo {
  id: string
  name: string
  dictionaryId: string
  total: number
}
