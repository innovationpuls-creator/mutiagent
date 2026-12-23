import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { adminProgramApi } from "../api/adminProgram";
import { fetchBranchOverview } from "../api/branch";
import { fetchLeafCourse } from "../api/leaf";
import { PathStart, useAddToPath } from "../components/learning/PathStart";
import { Button } from "../components/ui/Button";
import { FeedbackState } from "../components/ui/FeedbackState";
import { useAuth } from "../contexts/AuthContext";
import { branchPathKey, useActionSucceeded } from "../lib/ai-action";
import { bringIntoView, Reveal } from "../lib/motion";
import {
	mergeProgramCourses,
	normalizeProgramCourses,
} from "../lib/studentCourses";
import type { BranchOverview } from "../types/branch";
import type { LeafCourseResponse } from "../types/leaf";
import {
	CatalogSummary,
	CurrentCourseCard,
	GradeSection,
} from "./courses/CourseCatalog";
import { groupByGrade, pickCurrentCourse } from "./courses/catalogData";
import { QuizChapterPanel } from "./courses/QuizChapterPanel";
import "./courses/courses.css";
// 去卡片化的目录样式，覆盖 courses.css，所以要在它之后引入
import "./courses/catalog-v2.css";
import "./student-workspace.css";

export function StudentCoursesPage({ mode }: { mode: "learn" | "quiz" }) {
	const { token, user } = useAuth();
	const addToPath = useAddToPath();
	const [overview, setOverview] = useState<BranchOverview | null>(null);
	const [courseId, setCourseId] = useState<string | null>(null);
	const [detail, setDetail] = useState<LeafCourseResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [programMissing, setProgramMissing] = useState(false);
	const [retry, setRetry] = useState(0);
	const [loading, setLoading] = useState(true);
	useEffect(() => {
		if (!token) return;
		void retry;
		let cancelled = false;
		setLoading(true);
		setError(null);
		setProgramMissing(false);
		Promise.all([
			fetchBranchOverview(token),
			// 培养方案单独失败时，学习路径照常显示。
			adminProgramApi.getMatchedProgram(token).catch(() => {
				if (!cancelled) setProgramMissing(true);
				return null;
			}),
		])
			.then(([data, program]) => {
				if (cancelled) return;
				mergeProgramCourses(data, normalizeProgramCourses(program?.courses));
				setOverview(data);
			})
			.catch((e) => {
				if (!cancelled)
					setError(e instanceof Error ? e.message : "课程加载失败");
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [token, retry]);
	useEffect(() => {
		if (!token || !courseId || mode !== "quiz") return;
		void retry;
		let cancelled = false;
		setDetail(null);
		setError(null);
		fetchLeafCourse(token, courseId)
			.then((data) => {
				if (!cancelled) setDetail(data);
			})
			.catch((e) => {
				if (!cancelled)
					setError(e instanceof Error ? e.message : "章节加载失败");
			});
		return () => {
			cancelled = true;
		};
	}, [token, courseId, mode, retry]);
	// 在这一页的对话里生成了路径：回来就能看到课程。
	useActionSucceeded([branchPathKey(user?.uid ?? "anonymous")], () =>
		setRetry((n) => n + 1),
	);
	const courses = Object.values(overview?.years ?? {}).flatMap(
		(year) => year.courses,
	);
	const chaptersRef = useRef<HTMLElement>(null);
	// 窄屏是单列、章节在课程列表上方：换了课程就把章节区滚回视口，不然看不到变化。
	function showChapters(id: string) {
		setCourseId(id);
		if (window.matchMedia?.("(max-width: 1023px)").matches) {
			bringIntoView(chaptersRef.current);
		}
	}
	// 测验页是“课程 | 章节”两栏：进来就选中地址里指定的课程（可学时），否则选当前
	// 在学的课程，右栏不留空。
	const [params] = useSearchParams();
	const requested = params.get("course");
	const requestedOpen = groupByGrade(overview)
		.flatMap((group) => group.courses)
		.some(
			(course) =>
				course.course_node_id === requested && course.status !== "locked",
		);
	const defaultCourseId =
		mode !== "quiz"
			? null
			: requestedOpen
				? requested
				: (pickCurrentCourse(overview)?.course_node_id ?? null);
	useEffect(() => {
		if (defaultCourseId) setCourseId((id) => id ?? defaultCourseId);
	}, [defaultCourseId]);
	const groups = groupByGrade(overview);
	const current = pickCurrentCourse(overview);
	const hasPath = courses.some((course) => !course.program_only);
	return (
		<section
			className="student-workspace"
			data-mode={mode}
			aria-label={mode === "learn" ? "课程学习" : "章节测验"}
		>
			<header className="student-workspace-head" data-travel-part="">
				<h1>{mode === "learn" ? "课程学习" : "章节测验"}</h1>
				<p>
					{mode === "learn"
						? "继续当前课程，或回顾已经完成的内容。"
						: "选一门课，逐章检验理解，通过后解锁下一章。"}
				</p>
				{courses.length > 0 && <CatalogSummary groups={groups} />}
			</header>
			{error && (
				<FeedbackState
					variant="error"
					title="加载失败"
					description={error}
					actions={
						<Button
							variant="secondary"
							size="sm"
							onClick={() => setRetry((n) => n + 1)}
						>
							重新加载
						</Button>
					}
				/>
			)}
			{programMissing && !loading && (
				<p className="student-program-missing" role="status">
					班级培养方案没有加载出来，下面只显示你的学习路径。
					<button type="button" onClick={() => setRetry((n) => n + 1)}>
						重新加载
					</button>
				</p>
			)}
			{loading ? (
				<FeedbackState variant="loading" title="正在加载课程…" />
			) : !courses.length ? (
				!error && <PathStart title="还没有学习课程" />
			) : (
				<div
					className="student-course-layout"
					data-mode={mode}
					data-travel-part=""
				>
					<div className="student-course-catalog">
						{!hasPath && <PathStart title="还没有学习路径" />}
						{mode === "learn" && current && (
							<CurrentCourseCard course={current} />
						)}
						{groups.map((group) => (
							<GradeSection
								key={group.gradeId}
								group={group}
								all={courses}
								selectedId={mode === "quiz" ? courseId : null}
								collapseLocked
								renderAction={(course) =>
									course.program_only ? (
										<button
											type="button"
											className="course-row-action"
											onClick={() => addToPath(course.course_or_chapter_theme)}
										>
											<span>加入学习路径</span>
											<ChevronRight aria-hidden="true" />
										</button>
									) : mode === "learn" ? (
										<Link
											className="course-row-action"
											to={`/leaf/${encodeURIComponent(course.course_node_id)}`}
										>
											<span>
												{course.status === "completed"
													? "回顾课程"
													: "进入课程"}
											</span>
											<ChevronRight aria-hidden="true" />
										</Link>
									) : (
										<button
											type="button"
											className="course-row-action"
											aria-pressed={courseId === course.course_node_id}
											onClick={() => showChapters(course.course_node_id)}
										>
											<span>查看章节</span>
											<ChevronRight aria-hidden="true" />
										</button>
									)
								}
							/>
						))}
					</div>
					{mode === "quiz" && courseId && (
						<section
							ref={chaptersRef}
							className="student-chapters"
							aria-label="章节进度"
						>
							{detail ? (
								<Reveal key={courseId}>
									<QuizChapterPanel courseId={courseId} detail={detail} />
								</Reveal>
							) : (
								!error && (
									<FeedbackState variant="loading" title="正在加载章节…" />
								)
							)}
						</section>
					)}
				</div>
			)}
		</section>
	);
}
