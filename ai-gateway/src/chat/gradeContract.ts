/**
 * 年级契约：文字年级到 year_1..year_5 的映射。与后端 grade_contract.py、前端 lib/profileContract.ts
 * 是同一套规则，三处共用 contracts/internal/grade-cases.json 的用例，改规则时要一起改。
 */

export const SUPPORTED_GRADES_TEXT = "本科大一到大五、专科一到三年级";

const DIGITS = "一二三四五";
const JUNIOR_YEARS = 3;
// 先排除不在范围内的学段，再认年级；否则“研究生一年级”会被当成大一。
const OTHER_STAGES =
	/研究生|硕士|博士|(?:^|[^考])研[一二三1-3]|[硕博高初][一二三四1-4]|高中|初中|小学|中专|中职|中技|技校|职高|预科/;
const JUNIOR = /专科|大专|高职|专[一二三1-3]/;
const GRADE_NUMBER = /[大专]([一二三四五1-5])(?!\d)|(?:^|[^十\d])([一二三四五1-5])年级/g;

export const UNDERGRADUATE_GRADES = ["大一", "大二", "大三", "大四", "大五"] as const;
export const JUNIOR_GRADES = ["专科一年级", "专科二年级", "专科三年级"] as const;

function parseGrade(grade: unknown): { year: number; junior: boolean } | null {
	const text = String(grade ?? "")
		.normalize("NFKC")
		.replace(/\s+/g, "")
		.replaceAll("专升本", "");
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
	const junior = JUNIOR.test(text);
	return junior && year > JUNIOR_YEARS ? null : { year, junior };
}

export function gradeYearFromCurrentGrade(grade: unknown): string {
	const parsed = parseGrade(grade);
	return parsed ? `year_${parsed.year}` : "";
}

/** “我是大2” -> “大二”，“大专二年级” -> “专科二年级”；不支持时为空串。 */
export function canonicalGrade(grade: unknown): string {
	const parsed = parseGrade(grade);
	if (!parsed) return "";
	return (parsed.junior ? JUNIOR_GRADES : UNDERGRADUATE_GRADES)[parsed.year - 1] ?? "";
}

export function isSupportedGrade(grade: unknown): boolean {
	return parseGrade(grade) !== null;
}

export function unsupportedGradeMessage(grade: unknown): string {
	const text = String(grade ?? "").trim();
	const head = `当前学习路径支持${SUPPORTED_GRADES_TEXT}，暂不支持研究生、高中等其他阶段。`;
	return text ? `${head}你当前提供的年级是「${text}」，请确认你现在的年级。` : `${head}请先确认你现在的年级。`;
}
