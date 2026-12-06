"use server";

import { getDemoUser } from "@/lib/importChat";
import { completeLesson } from "@/lib/lessons";

export async function completeLessonAction(lessonId: string, score: number) {
  const user = await getDemoUser();
  return completeLesson(user.id, lessonId, Math.max(0, Math.min(1, score)));
}
