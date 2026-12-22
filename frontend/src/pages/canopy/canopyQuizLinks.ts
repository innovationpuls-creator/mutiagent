export const quizUrl = (courseId: string, chapterId: string) =>
	`/forest/${encodeURIComponent(courseId)}?chapter_id=${encodeURIComponent(chapterId)}`;

export const quizReviewUrl = (courseId: string, chapterId: string) =>
	`${quizUrl(courseId, chapterId)}&review=1`;
