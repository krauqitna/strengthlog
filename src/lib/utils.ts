/** 生成唯一 ID。优先用浏览器原生 UUID，旧环境降级到时间戳+随机数 */
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** 本地日期 YYYY-MM-DD（不能用 toISOString，它按 UTC 会差一天） */
export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 当前时间 HH:mm */
export function localTime(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 把数字转为展示字符串：去掉无意义的小数尾随 0 */
export function fmtNum(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined) return '-'
  const rounded = Number(n.toFixed(digits))
  return String(rounded)
}

/** 毫秒时间戳转可读日期时间 */
export function fmtDateTime(ts: number): string {
  const d = new Date(ts)
  return `${localDate(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 简单文件名安全化 */
export function safeFileName(s: string): string {
  return s.replace(/[\\/:*?"<>|]/g, '_')
}

/** 判断值是否为有限数字 */
export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}
