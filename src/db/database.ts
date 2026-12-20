import Dexie, { type Table } from 'dexie'
import type { Exercise, Workout, WorkoutPlan } from '../types'
import { buildAddedExercises, buildInitialExercises } from '../data/seed'

/**
 * 本地数据库。所有数据只存在于当前浏览器/设备的 IndexedDB 中。
 *
 * 版本迁移说明：
 * - 修改表结构时，增加一个新的 this.version(n).stores(...) 块，
 *   并在 upgrade 回调里转换旧数据。
 * - 绝不要删除旧版本块，也不要仅靠"清空数据库"来升级——那样会丢数据。
 * - 未来新增字段放在对象里、用可选值读取即可向前兼容。
 */
/** 本地元数据（非用户数据，不进备份）：如自动备份授权的目录句柄 */
export interface MetaRecord {
  key: string
  value: unknown
}

class AppDatabase extends Dexie {
  declare exercises: Table<Exercise, string>
  declare plans: Table<WorkoutPlan, string>
  declare workouts: Table<Workout, string>
  declare meta: Table<MetaRecord, string>

  constructor() {
    super('StrengthLogDB')

    this.version(1).stores({
      exercises: 'id, name, isFavorite, createdAt',
      plans: 'id, name, updatedAt',
      workouts: 'id, date, planId, status, createdAt',
    })

    // v2：动作库扩充与部位标签。
    // - 表结构未变，只新增可选字段，因此 stores 保持一致。
    // - 为老库补齐新增动作（不覆盖已有动作，收藏与自定义改名都保留）。
    // - 为原 16 个动作补上统一部位标签；已有同名动作的自定义改动不被覆盖。
    this.version(2).stores({
      exercises: 'id, name, isFavorite, createdAt',
      plans: 'id, name, updatedAt',
      workouts: 'id, date, planId, status, createdAt',
    }).upgrade(async (tx) => {
      const table = tx.table('exercises')

      // 1) 补齐新增动作：只添加 id 不存在的，绝不覆盖用户已有数据
      const added = buildAddedExercises()
      const existingIds = new Set((await table.toArray()).map((e) => e.id))
      const toAdd = added.filter((e) => !existingIds.has(e.id))
      if (toAdd.length) await table.bulkAdd(toAdd)

      // 2) 为已有种子动作补部位标签（仅在字段缺失时补，不覆盖用户改过的关联）
      const seedById = new Map(buildInitialExercises().map((e) => [e.id, e]))
      const all = await table.toArray()
      for (const ex of all) {
        const seed = seedById.get(ex.id)
        if (!seed) continue
        const needPatch =
          ex.primaryMuscles === undefined ||
          ex.secondaryMuscles === undefined ||
          ex.aliases === undefined
        if (needPatch) {
          await table.update(ex.id, {
            primaryMuscles: ex.primaryMuscles ?? seed.primaryMuscles,
            secondaryMuscles: ex.secondaryMuscles ?? seed.secondaryMuscles,
            aliases: ex.aliases ?? seed.aliases,
          })
        }
      }
    })

    // v3：新增 meta 表存本地元数据（自动备份目录句柄等）。
    // 该表不参与备份/恢复，也不覆盖已有数据。
    this.version(3).stores({
      exercises: 'id, name, isFavorite, createdAt',
      plans: 'id, name, updatedAt',
      workouts: 'id, date, planId, status, createdAt',
      meta: 'key',
    })

    // 仅当数据库第一次创建（全新安装）时写入初始动作库。
    // 已有的数据库（哪怕用户删光了动作）不会被重新填充。
    this.on('populate', () => {
      void this.exercises.bulkAdd(buildInitialExercises())
    })
  }
}

export const db = new AppDatabase()

/** 判断数据库是否已初始化过（用于首次启动提示） */
export async function isDatabaseEmpty(): Promise<boolean> {
  const count = await db.workouts.count()
  return count === 0
}
