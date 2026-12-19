/**
 * 剪贴板复制封装。
 * 在 HTTPS / localhost 下 navigator.clipboard.writeText 可用；
 * 手机浏览器或权限被拒时返回失败，由 UI 显示可手动复制的文本区域降级。
 */
export interface CopyResult {
  ok: boolean
  error?: string
}

export async function copyTextToClipboard(text: string): Promise<CopyResult> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return { ok: false, error: '当前浏览器不支持自动复制' }
    }
    await navigator.clipboard.writeText(text)
    return { ok: true }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ok: false, error: `复制失败：${msg}` }
  }
}
