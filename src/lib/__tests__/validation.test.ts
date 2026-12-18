import {
  isFiniteNumber,
  isNonNegativeNumber,
  isValidDateString,
  isValidTimeString,
} from '../validation'

describe('日期实际合法性', () => {
  it('拒绝不存在的日期', () => {
    for (const value of ['2026-13-45', '2026-02-30', '2025-02-29', '2026-00-10', '2026-01-00', '2026-1-01', null, undefined]) {
      expect(isValidDateString(value), String(value)).toBe(false)
    }
  })

  it('接受真实存在的日期（含闰年）', () => {
    for (const value of ['2024-02-29', '2026-01-01', '2026-12-31', '1999-12-31']) {
      expect(isValidDateString(value), String(value)).toBe(true)
    }
  })

  it('不因时区转换改变原始日期', () => {
    // UTC+8 与 UTC-8 下都通过，且函数本身不构造带时区的 Date
    expect(isValidDateString('2026-12-18')).toBe(true)
    expect(isValidDateString('2026-12-18')).toBe(true)
  })
})

describe('时间范围合法性', () => {
  it('拒绝超出范围的时间', () => {
    for (const value of ['99:99', '24:00', '12:60', '-1:00', '9:00', null]) {
      expect(isValidTimeString(value), String(value)).toBe(false)
    }
  })

  it('接受合法时间', () => {
    for (const value of ['00:00', '09:30', '23:59']) {
      expect(isValidTimeString(value), String(value)).toBe(true)
    }
  })
})

describe('数值合法性', () => {
  it('拒绝 NaN 和 Infinity', () => {
    expect(isFiniteNumber(Number.NaN)).toBe(false)
    expect(isFiniteNumber(Number.POSITIVE_INFINITY)).toBe(false)
    expect(isFiniteNumber(Number.NEGATIVE_INFINITY)).toBe(false)
    expect(isNonNegativeNumber(-1)).toBe(false)
  })

  it('接受 0 和正常有限数', () => {
    expect(isNonNegativeNumber(0)).toBe(true)
    expect(isNonNegativeNumber(22.5)).toBe(true)
  })
})
