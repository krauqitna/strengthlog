import type { BackupFile, Exercise, Workout, WorkoutExercise, WorkoutSet } from '../types'
import { SCHEMA_VERSION } from '../types'

let counter = 0
const nextId = (prefix: string) => `${prefix}-${++counter}`

export function makeSet(
  weight: number | null,
  reps: number | null,
  rir: number | null = null,
): WorkoutSet {
  return { id: nextId('set'), weight, reps, rir }
}

export function makeExercise(
  name = '哑铃卧推',
  sets: WorkoutSet[] = [],
  exerciseId = 'seed-exercise-1',
): WorkoutExercise {
  return { exerciseId, exerciseName: name, sets }
}

export function makeWorkout(partial: Partial<Workout> = {}): Workout {
  return {
    id: nextId('workout'),
    date: '2026-12-18',
    startTime: '10:00',
    planId: null,
    planName: null,
    exercises: [],
    status: 'completed',
    note: '',
    createdAt: 1000,
    updatedAt: 1000,
    ...partial,
  }
}

export function makeExerciseRecord(partial: Partial<Exercise> = {}): Exercise {
  return {
    id: nextId('exercise'),
    name: '哑铃卧推',
    muscleGroup: '中胸',
    kind: '力量',
    isFavorite: false,
    isCustom: false,
    createdAt: 1000,
    primaryMuscles: ['中胸'],
    secondaryMuscles: ['大臂'],
    aliases: [],
    ...partial,
  }
}

/** 当前版本（也是现有合法备份）的完整结构 */
export function makeBackup(partial: Partial<BackupFile> = {}): BackupFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-18T04:00:00.000Z',
    app: 'StrengthLog',
    exercises: [makeExerciseRecord()],
    plans: [
      {
        id: nextId('plan'),
        name: '上推下拉',
        exercises: [
          {
            exerciseId: 'seed-exercise-1',
            targetSets: 3,
            targetRepsMin: 8,
            targetRepsMax: 12,
            note: '',
          },
        ],
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
    workouts: [
      makeWorkout({
        exercises: [makeExercise('哑铃卧推', [makeSet(20, 10, 2)])],
      }),
    ],
    ...partial,
  }
}
