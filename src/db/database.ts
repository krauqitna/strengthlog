import Dexie, { type Table } from 'dexie'
import type { Exercise, Workout, WorkoutPlan } from '../types'
import { buildInitialExercises } from '../data/seed'

/**
 * 本地数据库。所有数据只存在于当前浏览器/设备的 IndexedDB 中。
 *
 * 版本迁移说明：
 * - 修改表结构时，增加一个新的 this.version(n).stores(...) 块，
 *   并在 upgrade 回调里转换旧数据。
 * - 绝不要删除旧版本块，也不要仅靠"清空数据库"来升级——那样会丢数据。
 * - 未来新增字段放在对象里、用可选值读取即可向前兼容。
 */
class AppDatabase extends Dexie {
  declare exercises: Table<Exercise, string>
  declare plans: Table<WorkoutPlan, string>
  declare workouts: Table<Workout, string>

  constructor() {
    super('StrengthLogDB')

    this.version(1).stores({
      // 索引 id 为主键；其余为可查询字段
      exercises: 'id, name, isFavorite, createdAt',
      plans: 'id, name, updatedAt',
      workouts: 'id, date, planId, status, createdAt',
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
