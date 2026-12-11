export interface Segment {
  text: string
  hit: boolean
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' '
}

const clean = (s: string): string =>
  s.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m])

/**
 * 把例句里的 `<vocab>词</vocab>` 标记拆成片段，高亮的词 hit 为 true，其余标签一律去掉。
 * 模板里按片段渲染，不使用 v-html，接口返回的内容不会被当成 HTML 执行。
 */
export function splitHighlight(html: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  for (const m of html.matchAll(/<vocab[^>]*>([\s\S]*?)<\/vocab>/g)) {
    out.push({ text: clean(html.slice(last, m.index)), hit: false })
    out.push({ text: clean(m[1]), hit: true })
    last = m.index + m[0].length
  }
  out.push({ text: clean(html.slice(last)), hit: false })
  return out.filter((s) => s.text !== '')
}
