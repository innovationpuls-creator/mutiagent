import type { BranchCourseNode } from "../types/branch";
import {
	API_BASE_URL,
	authenticatedFetch,
	notifyAuthInvalidFromError,
	readApiError,
} from "./http";

export interface CultivationProgram {
	program_id: string;
	admin_uid: string;
	admin_name: string;
	admin_identifier: string;
	school: string;
	major: string;
	class_name: string;
	courses: BranchCourseNode[];
	published_at: string | null;
	updated_at: string;
}

export interface ProgramScopePayload {
	school: string;
	major: string;
	className: string;
}

function programBody(courses: BranchCourseNode[], scope?: ProgramScopePayload) {
	if (!scope) return { courses };
	return {
		courses,
		school: scope.school,
		major: scope.major,
		class_name: scope.className,
	};
}

async function requestProgram<TResponse>(
	token: string,
	path: string,
	init: RequestInit = {},
): Promise<TResponse> {
	const response = await authenticatedFetch(`${API_BASE_URL}${path}`, {
		...init,
		headers: {
			...(init.body ? { "Content-Type": "application/json" } : {}),
			Authorization: `Bearer ${token}`,
			...init.headers,
		},
	});

	if (!response.ok) {
		const error = await readApiError(response);
		notifyAuthInvalidFromError(response, error);
		throw new Error(
			(typeof error?.detail === "string" ? error.detail : null) ??
				"人培方案操作失败",
		);
	}

	return (await response.json()) as TResponse;
}

export const adminProgramApi = {
	getProgram(token: string) {
		return requestProgram<CultivationProgram | null>(
			token,
			"/api/admin/program",
		);
	},
	saveProgram(
		token: string,
		courses: BranchCourseNode[],
		scope?: ProgramScopePayload,
	) {
		return requestProgram<CultivationProgram>(token, "/api/admin/program", {
			method: "PUT",
			body: JSON.stringify(programBody(courses, scope)),
		});
	},
	publishProgram(
		token: string,
		courses: BranchCourseNode[],
		scope?: ProgramScopePayload,
	) {
		return requestProgram<CultivationProgram>(
			token,
			"/api/admin/program/publish",
			{
				method: "POST",
				body: JSON.stringify(programBody(courses, scope)),
			},
		);
	},
	getMatchedProgram(token: string) {
		return requestProgram<CultivationProgram | null>(
			token,
			"/api/student/matched-program",
		);
	},
};
