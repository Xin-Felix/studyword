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
