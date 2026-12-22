import type { GradeId, SessionMessage } from "../types/chat";

/**
 * 文字年级到 year_1..year_5 的映射。与后端 grade_contract.py、网关 gradeContract.ts 是同一套规则，
 * 三处共用 contracts/internal/grade-cases.json 的用例，改规则时要一起改。
 */
const YEAR_IDS: readonly GradeId[] = [
	"year_1",
	"year_2",
	"year_3",
	"year_4",
	"year_5",
];
const DIGITS = "一二三四五";
const JUNIOR_YEARS = 3;
// 先排除不在范围内的学段，再认年级；否则“研究生一年级”会被当成大一。
const OTHER_STAGES =
	/研究生|硕士|博士|(?:^|[^考])研[一二三1-3]|[硕博高初][一二三四1-4]|高中|初中|小学|中专|中职|中技|技校|职高|预科/;
const JUNIOR = /专科|大专|高职|专[一二三1-3]/;
const GRADE_NUMBER =
	/[大专]([一二三四五1-5])(?!\d)|(?:^|[^十\d])([一二三四五1-5])年级/g;

export function profileYearIdFromCurrentGrade(
	currentGrade: string,
): GradeId | null {
	const text = currentGrade
		.normalize("NFKC")
		.replace(/\s+/g, "")
		.replace(/专升本/g, "");
	if (!text || OTHER_STAGES.test(text)) return null;
	const years = new Set(
		[...text.matchAll(GRADE_NUMBER)].map((match) => {
			const raw = match[1] ?? match[2] ?? "";
			const index = DIGITS.indexOf(raw);
			return index >= 0 ? index + 1 : Number(raw);
		}),
	);
	const [year] = years;
	// 前后说法不一（如“大一升大二”）时不猜，交给学生确认。
	if (years.size !== 1 || year === undefined) return null;
	if (JUNIOR.test(text) && year > JUNIOR_YEARS) return null;
	return YEAR_IDS[year - 1] ?? null;
}

export function isSupportedProfileCurrentGrade(currentGrade: unknown): boolean {
	return (
		typeof currentGrade === "string" &&
		profileYearIdFromCurrentGrade(currentGrade) !== null
	);
}

export function hasCompleteBasicProfileRecord(
	profile: Record<string, unknown> | null,
	requiredKeys: readonly string[],
): boolean {
	if (profile?.type !== "basic_profile") return false;
	const confirmedInfo = profile.confirmed_info;
	if (!confirmedInfo || typeof confirmedInfo !== "object") return false;
	if (
		!isSupportedProfileCurrentGrade(
			(confirmedInfo as Record<string, unknown>).current_grade,
		)
	)
		return false;
	return requiredKeys.every((key) => Object.hasOwn(confirmedInfo, key));
}

export function hasCompleteBasicProfileSessionMessage(
	profile: SessionMessage | null | undefined,
): boolean {
	if (profile?.type !== "basic_profile") return false;
	return isSupportedProfileCurrentGrade(profile.confirmed_info.current_grade);
}
