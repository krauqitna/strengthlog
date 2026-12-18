import type { Workout, WorkoutExercise, WorkoutSet, WorkoutPlan, PlanExercise, Exercise } from '../types'
import { localDate, localTime, uid } from './utils'

export function createSet(partial: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: uid(), weight: null, reps: null, rir: null, ...partial }
}

export function createSets(count: number): WorkoutSet[] {
  return Array.from({ length: Math.max(0, count) }, () => createSet())
}

export function createWorkoutExercise(
  name: string,
  exerciseId = '',
  setCount = 0,
): WorkoutExercise {
  return { exerciseId, exerciseName: name, sets: createSets(setCount) }
}

export function createWorkout(plan: WorkoutPlan | null, exercises: Exercise[]): Workout {
  const now = Date.now()
  return {
    id: uid(),
    date: localDate(),
    startTime: localTime(),
    planId: plan?.id ?? null,
    planName: plan?.name ?? null,
    exercises: plan
      ? plan.exercises.map((pe) => {
          const ex = exercises.find((e) => e.id === pe.exerciseId)
          return createWorkoutExercise(ex?.name ?? '未知动作', pe.exerciseId, pe.targetSets)
        })
      : [],
    status: 'draft',
    note: '',
    createdAt: now,
    updatedAt: now,
  }
}

export function createPlanExercise(exerciseId: string): PlanExercise {
  return { exerciseId, targetSets: 3, targetRepsMin: 8, targetRepsMax: 12, note: '' }
}
