let current: HTMLAudioElement | null = null

export function stopAudio(): void {
  current?.pause()
  current = null
}

/** 播放一段音频，同一时间只播一个；rate 用于放慢例句，保持音调不变 */
export async function playUrl(url: string, rate = 1): Promise<void> {
  if (!url) return
  stopAudio()
  const audio = new Audio(url)
  audio.preservesPitch = true
  audio.playbackRate = rate
  current = audio
  try {
    await audio.play()
  } catch {
    // 被新的播放打断或网络错误，忽略
  }
}
