"use server";

import { getDemoUser } from "@/lib/importChat";
import { completeLesson, dismissStruggle, reportExercise } from "@/lib/lessons";

export async function completeLessonAction(lessonId: string, score: number) {
  const user = await getDemoUser();
  return completeLesson(user.id, lessonId, Math.max(0, Math.min(1, score)));
}

export async function reportExerciseAction(lessonId: string, index: number) {
  const user = await getDemoUser();
  await reportExercise(user.id, lessonId, index);
}

export async function dismissStruggleAction(struggleId: string) {
  const user = await getDemoUser();
  await dismissStruggle(user.id, struggleId);
}
