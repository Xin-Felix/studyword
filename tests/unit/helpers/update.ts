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
