/**
 * 共享的基础校验工具。
 *
 * 设计目的：备份恢复与剪贴板导入两条路径必须使用完全相同的日期/时间/数字判定，
 * 避免"一条严格、一条宽松"。这里只做判断，不修改任何原始数据。
 */

/** 对象（排除数组与 null） */
export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** 非空字符串（用于 id / name 等必填文本） */
export function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

/** 有限数值：拒绝 NaN 与 Infinity */
export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** 非负有限数值：重量、次数、RIR、时间戳等 */
export function isNonNegativeNumber(v: unknown): v is number {
  return isFiniteNumber(v) && v >= 0
}

/** 可为空的非负有限数值 */
export function isNullableNonNegativeNumber(v: unknown): v is number | null {
  return v === null || isNonNegativeNumber(v)
}

/** 正整数：目标组数等 */
export function isPositiveInteger(v: unknown): v is number {
  return isFiniteNumber(v) && Number.isInteger(v) && v >= 1
}

/**
 * 真实存在的日期（YYYY-MM-DD）。
 * 不使用 Date 解析再格式化的方式（那样 2026-02-30 会被悄悄滚动到 3 月），
 * 而是用 UTC 计算当月天数，避免本地时区导致日期偏移。
 */
export function isValidDateString(v: unknown): v is string {
  if (typeof v !== 'string') return false
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return false
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  // setUTCFullYear 的 month 参数为 0 基；传入 month 表示"下个月第 0 天"，即本月最后一天
  const lastDay = new Date(0)
  lastDay.setUTCFullYear(year, month, 0)
  return day <= lastDay.getUTCDate()
}

/** 合法时间（HH:mm，00:00-23:59），拒绝 99:99 这类仅格式正确的值 */
export function isValidTimeString(v: unknown): v is string {
  if (typeof v !== 'string') return false
  const m = /^(\d{2}):(\d{2})$/.exec(v)
  if (!m) return false
  const hours = Number(m[1])
  const minutes = Number(m[2])
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59
}

/** 枚举值校验 */
export function isOneOf<T extends string>(v: unknown, allowed: readonly T[]): v is T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v)
}

/**
 * ID 校验：项目现有 ID 有多种来源（种子 id、crypto UUID、时间戳+随机数、
 * 计划 id），共同规则只有"非空字符串"。这里不做格式猜测，也不改写值。
 */
export function isValidId(v: unknown): v is string {
  return isNonEmptyString(v)
}
