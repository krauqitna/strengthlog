import type { KeyboardEvent } from 'react'
import type { WorkoutSet } from '../types'
import { Icon } from './Icon'
import { fmtNum } from '../lib/utils'

function parseValue(raw: string): number | null {
  if (raw.trim() === '') return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** 跳到下一行相同字段的输入框（用 Enter 快速录入） */
function focusNext(current: HTMLInputElement, field: string) {
  const fieldIndex: Record<string, number> = { weight: 0, reps: 1, rir: 2 }
  const rows = Array.from(document.querySelectorAll<HTMLInputElement>('[data-set-row]'))
  const row = current.closest('[data-set-row]')
  const idx = row ? rows.indexOf(row as HTMLInputElement) : -1
  if (idx >= 0 && idx + 1 < rows.length) {
    const inputs = rows[idx + 1].querySelectorAll<HTMLInputElement>('[data-set-input]')
    inputs[fieldIndex[field] ?? 0]?.focus()
    inputs[fieldIndex[field] ?? 0]?.select()
  }
}

export function SetRow({
  set,
  index,
  lastSet,
  onChange,
  onDelete,
  onCopy,
  onEnter,
}: {
  set: WorkoutSet
  index: number
  lastSet?: WorkoutSet | null
  onChange: (patch: Partial<WorkoutSet>) => void
  onDelete: () => void
  onCopy: () => void
  onEnter?: () => void
}) {
  const handleKey = (field: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      focusNext(e.currentTarget, field)
      onEnter?.()
    }
  }

  return (
    <div data-set-row className="rounded-xl border border-slate-200 bg-white p-2.5">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-100 px-1.5 text-xs font-bold text-slate-600">
          {index + 1}
        </span>
        {lastSet && (lastSet.weight !== null || lastSet.reps !== null) && (
          <span className="truncate text-[11px] text-slate-400">
            上次 {fmtNum(lastSet.weight)}kg × {fmtNum(lastSet.reps)}
            {lastSet.rir !== null && ` · RIR ${lastSet.rir}`}
          </span>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <button onClick={onCopy} className="rounded-md p-1.5 text-slate-400 hover:bg-brand-50 hover:text-brand-600" title="复制上一组" aria-label="复制上一组">
            <Icon name="copy" className="h-4 w-4" />
          </button>
          <button onClick={onDelete} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="删除这一组" aria-label="删除这一组">
            <Icon name="trash" className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-[1fr_1fr_0.8fr] gap-2">
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-slate-500">重量 kg</span>
          <input
            data-set-input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            className="input px-2 py-2 text-center tabular-nums"
            placeholder={lastSet?.weight !== null && lastSet?.weight !== undefined ? String(lastSet.weight) : '0'}
            value={set.weight ?? ''}
            onChange={(e) => onChange({ weight: parseValue(e.target.value) })}
            onKeyDown={handleKey('weight')}
          />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-slate-500">次数</span>
          <input
            data-set-input
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            className="input px-2 py-2 text-center tabular-nums"
            placeholder={lastSet?.reps !== null && lastSet?.reps !== undefined ? String(lastSet.reps) : '0'}
            value={set.reps ?? ''}
            onChange={(e) => onChange({ reps: parseValue(e.target.value) })}
            onKeyDown={handleKey('reps')}
          />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-[10px] font-medium text-slate-500">RIR</span>
          <input
            data-set-input
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            className="input px-2 py-2 text-center tabular-nums"
            placeholder="-"
            value={set.rir ?? ''}
            onChange={(e) => onChange({ rir: parseValue(e.target.value) })}
            onKeyDown={handleKey('rir')}
          />
        </label>
      </div>
    </div>
  )
}
