/** 检查更新的测试夹具：GitHub “最新发布”接口的回复（内容自编） */
export const TAG_URL = 'https://github.com/Xin-Felix/studyword/releases/tag/v0.2.2'

export const release = (over: Record<string, unknown> = {}) => ({
  tag_name: 'v0.2.2',
  html_url: TAG_URL,
  body: '## StudyWord v0.2.2\n- 新增“关于”页和检查更新',
  published_at: '2026-12-12T01:02:03Z',
  draft: false,
  prerelease: false,
  ...over
})

export const reply = (body: unknown, status = 200): Response =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
/** 发布里的一个文件，地址、名字和接口返回的格式一致（内容自编） */
export const asset = (name: string, size = 117_000_000, tag = 'v0.2.2') => ({
  name,
  size,
  content_type: 'application/octet-stream',
  browser_download_url: `https://github.com/Xin-Felix/studyword/releases/download/${tag}/${name}`
})
/** 0.2.2 这个发布实际会有的三个文件 */
export const assets022 = () => [
  asset('StudyWord-0.2.2-arm64.dmg', 117_921_892),
  asset('StudyWord-0.2.2-win-x64-setup.exe', 113_455_244),
  asset('StudyWord-0.2.2-win-x64.zip', 142_875_191)
]
