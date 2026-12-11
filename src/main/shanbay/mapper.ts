import type { Example, Freq, Sense, Word } from '../../shared/words'
import type { RawAudio, RawExample, RawExtExample, RawFreqGroup, RawItem } from './raw'

const first = (urls?: string[]): string => urls?.find((u) => !!u) ?? ''

export function mapItem(raw: RawItem): Word {
  const v = raw.vocab_with_senses
  const senses: Sense[] = (v.senses ?? [])
    .filter((s) => s.definition_cn || s.definition_en)
    .map((s) => ({ pos: s.pos ?? '', cn: s.definition_cn ?? '', en: s.definition_en ?? '' }))
  return {
    id: v.id,
    word: v.word,
    ipaUs: v.sound?.ipa_us ?? '',
    ipaUk: v.sound?.ipa_uk ?? '',
    audioUs: first(v.sound?.audio_us_urls),
    audioUk: first(v.sound?.audio_uk_urls),
    senses,
    familiarity: raw.familiarity ?? 0,
    unit: raw.unit ?? ''
  }
}

const plainLength = (html: string): number => html.replace(/<[^>]+>/g, '').length
const audioUrl = (a?: RawAudio): string | undefined => a?.url || first(a?.urls) || undefined

/** 浮窗里一句例句太长会撑得很高，优先选不超过这个长度的 */
const SHORT_LIMIT = 160
const MAX_EXAMPLES = 3

function mapExam(e: RawExtExample): Example {
  return {
    kind: 'exam',
    en: e.content_en,
    cn: e.content_cn,
    source: e.source_name || undefined,
    audioUs: audioUrl(e.audios?.us),
    audioUk: audioUrl(e.audios?.uk)
  }
}

function mapNormal(e: RawExample): Example {
  return {
    kind: 'normal',
    en: e.content_en,
    cn: e.content_cn,
    audioUs: first(e.audio_us_urls) || undefined,
    audioUk: first(e.audio_uk_urls) || undefined
  }
}

/** 真题例句在前（短的、相关度高的优先），普通例句垫在后面，最多 3 条 */
export function mapExamples(exam: RawExtExample[] = [], normal: RawExample[] = []): Example[] {
  const ranked = exam
    .filter((e) => e.content_en && e.content_cn)
    .map((e) => ({ e, long: plainLength(e.content_en) > SHORT_LIMIT, star: e.star ?? 0 }))
    .sort((a, b) => Number(a.long) - Number(b.long) || b.star - a.star)
    .map((x) => mapExam(x.e))
  const plain = normal.filter((e) => e.content_en && e.content_cn).map(mapNormal)
  return [...ranked.slice(0, 2), ...plain.slice(0, 1), ...ranked.slice(2)].slice(0, MAX_EXAMPLES)
}

/** 词频的 type 字段含义，来自扇贝网页端：0 考研、1 四级、2 六级、3 高考 */
const FREQ_KINDS: Record<number, string> = { 0: '考研', 1: '四级', 2: '六级', 3: '高考' }

export function mapFreq(raw?: RawFreqGroup): Freq | undefined {
  const f = raw?.freqs?.[0]
  if (!f || f.freq <= 0) return undefined
  return { count: f.freq, years: f.years, kind: f.type === undefined ? '' : (FREQ_KINDS[f.type] ?? '') }
}
