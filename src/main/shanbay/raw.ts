/** 扇贝接口返回的原始结构，只声明我们用到的字段 */
export interface RawSound {
  audio_uk_urls?: string[]
  audio_us_urls?: string[]
  ipa_uk?: string
  ipa_us?: string
}

export interface RawSense {
  pos?: string
  definition_cn?: string
  definition_en?: string
}

export interface RawVocab {
  id: string
  word: string
  sound?: RawSound
  senses?: RawSense[]
}

export interface RawItem {
  familiarity?: number
  unit?: string
  vocab_with_senses: RawVocab
}

export interface RawPage<T> {
  ipp: number
  page: number
  total: number
  objects: T[]
}

export interface RawExample {
  content_en: string
  content_cn: string
  audio_us_urls?: string[]
  audio_uk_urls?: string[]
}

export interface RawAudio {
  url?: string
  urls?: string[]
}

/** 真题例句：比普通例句多出处、年份和相关度 */
export interface RawExtExample {
  content_en: string
  content_cn: string
  source_name?: string
  year?: number
  star?: number
  audios?: { us?: RawAudio; uk?: RawAudio }
}

export interface RawExampleGroup<E> {
  vocab_id: string
  examples: E[]
}

export interface RawFreqGroup {
  id: string
  freqs?: { freq: number; type?: number; years: string }[]
}

export interface RawBook {
  materialbook_id?: string
  materialbook: { id: string; name: string; dictionary_id: string; total_count: number }
}

/** learning/items/sync 里一个今天还没学完的词，以及它今天学到哪一步 */
export interface RawSyncItem {
  item_id: string
  /** 0 没动过，1 答错过，2 答错后又认识了一次，3 今天学完（见 shanbay/snapshot.ts） */
  schedule: number
  failed_count: number
  /** 原样带回去，服务端可能拿它判断这条记录是不是最新的 */
  updated_at?: string
  /** 历史上标过“不认识”的总次数，只读，不会上报 */
  unknown_count?: number
}

/** GET learning/items/sync：今天还没学完的新词（a）和复习词（c） */
export interface RawLearningSync {
  a_not_finished_items: RawSyncItem[]
  c_not_finished_items: RawSyncItem[]
  date: string
  learning_time: number
}

/** PUT learning/items/sync 里的一个词，只有这四个字段（网页端同样如此，不含 unknown_count） */
export interface RawSyncPutItem {
  item_id: string
  schedule: number
  failed_count: number
  updated_at?: string
}

/** PUT learning/items/sync：整个当天学习快照。*_items 是没学完的，*_known 是这次学完的 */
export interface RawSyncPut {
  a_items: RawSyncPutItem[]
  a_items_known: RawSyncPutItem[]
  c_items: RawSyncPutItem[]
  c_items_known: RawSyncPutItem[]
  date: string
  learning_time: number
}
