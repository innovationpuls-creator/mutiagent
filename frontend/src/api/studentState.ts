import {
	API_BASE_URL,
	ApiRequestError,
	authenticatedFetch,
	getApiErrorDetail,
	notifyAuthInvalidFromError,
	readApiError,
} from "./http";

/** 当前年级；next_grade 为空表示没有默认的下一学年（大四、专科三年级、大五）。 */
export interface StudentGrade {
	currentGrade: string;
	gradeYear: string;
	nextGrade: string | null;
}

/** 最近一份还没确认完的课程草案。 */
export interface PendingDraft {
	sessionId: string;
	status: "draft" | "risk_pending" | "confirmed";
	gradeName: string;
	courseTitles: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object";
}

async function request(
	path: string,
	token: string,
	fallback: string,
	init: RequestInit = {},
): Promise<unknown> {
	const response = await authenticatedFetch(`${API_BASE_URL}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${token}`,
			...(init.body ? { "Content-Type": "application/json" } : {}),
		},
	});
	if (!response.ok) {
		const error = await readApiError(response);
		notifyAuthInvalidFromError(response, error);
		throw new ApiRequestError(
			getApiErrorDetail(error) ?? fallback,
			response.status,
			error,
		);
	}
	return response.json();
}

function parseGrade(value: unknown): StudentGrade {
	if (
		!isRecord(value) ||
		typeof value.current_grade !== "string" ||
		typeof value.grade_year !== "string"
	) {
		throw new Error("年级数据格式不正确");
	}
	return {
		currentGrade: value.current_grade,
		gradeYear: value.grade_year,
		nextGrade: typeof value.next_grade === "string" ? value.next_grade : null,
	};
}

export async function fetchStudentGrade(token: string): Promise<StudentGrade> {
	return parseGrade(
		await request("/api/profile/grade", token, "年级读取失败，请稍后重试"),
	);
}

/** 只改年级：其他画像内容和各年级的课程、讲解、进度都不动。 */
export async function updateStudentGrade(
	token: string,
	currentGrade: string,
): Promise<StudentGrade> {
	return parseGrade(
		await request("/api/profile/grade", token, "年级更新失败，请稍后重试", {
			method: "PUT",
			body: JSON.stringify({ current_grade: currentGrade }),
		}),
	);
}

function parseDraft(value: unknown): PendingDraft | null {
	if (!isRecord(value) || !isRecord(value.draft)) return null;
	const { draft } = value;
	const { status } = draft;
	if (
		typeof draft.session_id !== "string" ||
		(status !== "draft" && status !== "risk_pending" && status !== "confirmed")
	) {
		return null;
	}
	const courses = Array.isArray(draft.courses) ? draft.courses : [];
	return {
		sessionId: draft.session_id,
		status,
		gradeName: typeof draft.grade_name === "string" ? draft.grade_name : "",
		courseTitles: courses.flatMap((course) =>
			isRecord(course) && typeof course.title === "string"
				? [course.title]
				: [],
		),
	};
}

export async function fetchPendingDraft(
	token: string,
): Promise<PendingDraft | null> {
	return parseDraft(
		await request("/api/chat/drafts/latest", token, "课程草案读取失败"),
	);
}
