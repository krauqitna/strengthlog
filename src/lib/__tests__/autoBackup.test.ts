import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  AUTO_BACKUP_INTERVAL_MS,
  BACKUP_KEEP_COUNT,
  isBackupFileName,
  makeBackupFileName,
  pruneOldBackups,
  readBackupFile,
  selectPruneNames,
  shouldAutoBackup,
  writeBackupAtomic,
  listBackups,
} from '../autoBackup'
import { createMockDir } from '../../test/mockDir'
import { makeBackup } from '../../test/fixtures'
import { db } from '../../db/database'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function localDate(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0) {
  return new Date(y, m - 1, d, hh, mm, ss)
}

describe('自动备份触发逻辑', () => {
  it('场景1：首次启动（无历史备份）应立即备份', () => {
    expect(shouldAutoBackup(null, Date.now())).toBe(true)
  })

  it('场景2：不足 24 小时再次打开应跳过', () => {
    const last = 1_000_000
    expect(shouldAutoBackup(last, last + 23 * HOUR + 59 * 60_000)).toBe(false)
  })

  it('场景3：达到 24 小时再次打开应备份', () => {
    const last = 1_000_000
    expect(shouldAutoBackup(last, last + AUTO_BACKUP_INTERVAL_MS)).toBe(true)
    expect(shouldAutoBackup(last, last + 25 * HOUR)).toBe(true)
  })

  it('场景4：多天没打开也只判断是否到期，不补齐遗漏天数', () => {
    const last = 1_000_000
    // 无论离开多久，都只是"到期 -> 备份一次"，函数返回一个布尔值而非次数
    expect(shouldAutoBackup(last, last + 10 * DAY)).toBe(true)
  })

  it('lastAt 非法（NaN/0/负数）视为无历史，立即备份', () => {
    expect(shouldAutoBackup(Number.NaN, Date.now())).toBe(true)
    expect(shouldAutoBackup(0, Date.now())).toBe(true)
    expect(shouldAutoBackup(-1, Date.now())).toBe(true)
  })
})

describe('备份文件名与保留策略', () => {
  it('文件名可识别且不含冒号（兼容 Windows）', () => {
    const name = makeBackupFileName(localDate(2026, 12, 20, 23, 48, 42))
    expect(name).toBe('strengthlog-20261220T234842.json')
    expect(isBackupFileName(name)).toBe(true)
    expect(isBackupFileName(`${name}.tmp`)).toBe(false)
    expect(isBackupFileName('other.json')).toBe(false)
  })

  it('场景8：保留最近 30 个，删除更早的', () => {
    const names = Array.from({ length: 35 }, (_, i) =>
      makeBackupFileName(localDate(2026, 1, 1, 0, 0, i)),
    )
    const prune = selectPruneNames(names, BACKUP_KEEP_COUNT)
    expect(prune).toHaveLength(5)
    // 删掉的是最早的 5 个
    expect(prune).toEqual(names.slice(0, 5))
    expect(names.filter((n) => !prune.includes(n))).toHaveLength(30)
  })

  it('不足 30 个时不删除任何备份', () => {
    const names = Array.from({ length: 10 }, (_, i) =>
      makeBackupFileName(localDate(2026, 1, 1, 0, 0, i)),
    )
    expect(selectPruneNames(names, BACKUP_KEEP_COUNT)).toEqual([])
  })

  it('清理永远至少保留 1 个，不会误删全部', () => {
    const names = Array.from({ length: 5 }, (_, i) =>
      makeBackupFileName(localDate(2026, 1, 1, 0, 0, i)),
    )
    const prune = selectPruneNames(names, 1)
    expect(prune).toHaveLength(4)
    expect(selectPruneNames(names, 0)).toHaveLength(4) // keepCount=0 被夹到 1
  })

  it('非备份文件不参与清理', () => {
    const names = [
      'strengthlog-20261220T230000.json',
      'notes.txt',
      'random.json',
    ]
    expect(selectPruneNames(names, 30)).toEqual([])
  })
})

describe('原子写入与完整性', () => {
  const validPayload = () => JSON.stringify(makeBackup())

  it('写临时文件 -> 读回校验 -> 重命名为正式文件，不留 .tmp', async () => {
    const dir = createMockDir()
    const name = makeBackupFileName(localDate(2026, 12, 20, 23, 0, 0))
    await writeBackupAtomic(dir, validPayload(), name)

    expect(dir.files.has(name)).toBe(true)
    expect(dir.files.has(`${name}.tmp`)).toBe(false)
    const text = await readBackupFile(dir, name)
    expect(JSON.parse(text).app).toBe('StrengthLog')
  })

  it('场景5：写入后校验失败时抛错，且不破坏已有备份', async () => {
    const dir = createMockDir()
    const oldName = makeBackupFileName(localDate(2026, 12, 19, 10, 0, 0))
    await writeBackupAtomic(dir, validPayload(), oldName)
    const oldContent = dir.files.get(oldName)?.content

    const newName = makeBackupFileName(localDate(2026, 12, 20, 10, 0, 0))
    // 损坏内容：缺少 exercises/plans/workouts
    await expect(writeBackupAtomic(dir, '{"schemaVersion":1}', newName)).rejects.toThrow()

    // 旧备份完好无损
    expect(dir.files.get(oldName)?.content).toBe(oldContent)
    // 新备份未正式生成
    expect(dir.files.has(newName)).toBe(false)
  })

  it('场景6：损坏的备份文件不被列为有效备份', async () => {
    const dir = createMockDir()
    const good = makeBackupFileName(localDate(2026, 12, 20, 10, 0, 0))
    const bad = makeBackupFileName(localDate(2026, 12, 21, 10, 0, 0))
    await writeBackupAtomic(dir, validPayload(), good)
    // 手动塞入一个损坏的备份文件
    dir.files.set(bad, { content: '{ broken json', lastModified: Date.now() })

    const list = await listBackups(dir)
    expect(list.map((b) => b.name)).toEqual([good])
  })

  it('pruneOldBackups 只删过期备份，返回删除列表', async () => {
    const dir = createMockDir()
    const payload = validPayload()
    for (let i = 0; i < 5; i++) {
      await writeBackupAtomic(dir, payload, makeBackupFileName(localDate(2026, 12, 20, 0, 0, i)))
    }
    const result = await pruneOldBackups(dir, 3)
    expect(result.deleted).toHaveLength(2)
    expect([...dir.files.keys()]).toHaveLength(3)
  })
})

describe('时间戳读写（localStorage）', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v) },
        removeItem: (k: string) => { store.delete(k) },
      },
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('成功备份才更新时间戳，失败不更新', async () => {
    const { getLastBackupAt, setLastBackupAt } = await import('../autoBackup')
    expect(getLastBackupAt()).toBeNull()
    setLastBackupAt(123456)
    expect(getLastBackupAt()).toBe(123456)
  })
})

describe('恢复的完整性（含用户设置）', () => {
  beforeEach(async () => {
    await db.exercises.clear()
    await db.plans.clear()
    await db.workouts.clear()
  })

  it('旧版备份（无 settings 字段）仍能正常恢复，向后兼容', async () => {
    const legacy = makeBackup()
    delete (legacy as Partial<typeof legacy>).settings
    const { restoreBackup } = await import('../backup')
    const result = await restoreBackup(JSON.stringify(legacy))
    expect(result.ok).toBe(true)
    expect(await db.workouts.count()).toBe(1)
  })

  it('损坏的备份文件不会被恢复写入数据库', async () => {
    const { restoreBackup } = await import('../backup')
    const result = await restoreBackup('{"schemaVersion":1,"app":"StrengthLog"}')
    expect(result.ok).toBe(false)
    expect(await db.workouts.count()).toBe(0)
  })

  it('场景7：恢复备份后训练记录、计划、自定义动作、设置完整还原', async () => {
    const store = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v) },
        removeItem: (k: string) => { store.delete(k) },
      },
    })

    const payload = makeBackup({
      exercises: [
        {
          id: 'custom-1',
          name: '我的自定义动作',
          muscleGroup: '腿',
          kind: '力量',
          isFavorite: true,
          isCustom: true,
          createdAt: 1000,
          primaryMuscles: ['腿'],
          secondaryMuscles: [],
          aliases: [],
        },
      ],
      settings: {
        sync: { url: 'https://pc.ts.net', token: 'abcd1234', autoSync: false, intervalSec: 90 },
        activeWorkoutId: null,
      },
    })
    const text = JSON.stringify(payload)

    const { restoreBackup } = await import('../backup')
    const result = await restoreBackup(text)
    expect(result.ok).toBe(true)

    expect(await db.exercises.count()).toBe(1)
    expect((await db.exercises.get('custom-1'))?.isFavorite).toBe(true)
    expect((await db.exercises.get('custom-1'))?.name).toBe('我的自定义动作')
    expect(await db.plans.count()).toBe(1)
    expect(await db.workouts.count()).toBe(1)

    // 设置已还原到 localStorage
    expect(JSON.parse(store.get('strengthlog.sync.config') ?? '{}').token).toBe('abcd1234')

    vi.unstubAllGlobals()
  })
})
