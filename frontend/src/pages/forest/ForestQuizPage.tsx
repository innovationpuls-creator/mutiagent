import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import {
	ForestSubmissionError,
	fetchForestQuizSession,
	fetchForestSubmission,
	generateForestQuiz,
	streamForestAi,
	submitForestQuizAttemptStream,
} from "../../api/forest";
import { ForestQuizOverlay } from "../../components/forest/ForestQuizOverlay";
import {
	type ModelErrorInfo,
	ModelGuidanceCard,
	modelErrorInfo,
} from "../../components/models/ModelGuidanceCard";
import { useAuth } from "../../contexts/AuthContext";
import { FOREST_SUBMIT_ANCHOR } from "../../lib/ai-action";
import { useMotionTier } from "../../lib/motion";
import { DraftNavigationGuard } from "../../lib/quizDraft/DraftNavigationGuard";
import type { PendingSubmission, QuizDraft } from "../../lib/quizDraft/store";
import { useQuizDraft } from "../../lib/quizDraft/useQuizDraft";
import type {
	ForestAttempt,
	ForestQuiz,
	ForestQuizSession,
	ForestSubmitStreamDonePayload,
} from "../../types/forest";
import { ForestTutorEntry } from "./ForestAiEntry";
import { ForestQuestionPanel } from "./ForestAnswerPane";
import { ForestDraftActions, ForestSaveStatus } from "./ForestDraftStatus";
import {
	ForestBackLink,
	ForestPaneMessage,
	ForestQuizAbsent,
} from "./ForestPaneStates";
import {
	buildAiContext,
	type ForestAiStatus,
	type ForestAnswerDraft,
	type ForestMessage,
	type ForestPageStatus,
	getAnswerValue,
	initAnswers,
	toAnswerRecord,
} from "./ForestQuizPanels";
import { ForestReviewLine, matchingReviewQuiz } from "./ForestReview";
import { ForestSheet } from "./ForestSheet";
import { useForestGrade } from "./useForestGrade";
import { useForestRetakeFocus } from "./useForestRetakeFocus";
import "./forest-answers.css";
import "./forest-quiz.css";

export function ForestQuizPage() {
	const { courseNodeId } = useParams<{ courseNodeId: string }>();
	const [searchParams] = useSearchParams();
	const { token, user } = useAuth();
	// 只有“减少动效”档才收掉位移；低配档仍由框架内的动词自己降级。
	const reduceMotion = useMotionTier() === "minimal";
	const chapterId = searchParams.get("chapter_id");

	const routeIdentity = `${user?.uid}/${courseNodeId}/${chapterId}`;
	const routeIdentityRef = useRef(routeIdentity);
	routeIdentityRef.current = routeIdentity;
	const [loadedIdentity, setLoadedIdentity] = useState("");

	const [status, setStatus] = useState<ForestPageStatus>("idle");
	const [session, setSession] = useState<ForestQuizSession | null>(null);
	const [quiz, setQuiz] = useState<ForestQuiz | null>(null);
	const [review, setReview] = useState<{
		attempt: ForestAttempt | null;
		quiz: ForestQuiz | null;
	} | null>(null);
	const attempt =
		review && review.quiz === quiz && matchingReviewQuiz(review.attempt, quiz)
			? review.attempt
			: null;
	// 换题复用 quiz_id。重测作答期间让助教使用当前草稿，避免服务端按 ID 取到旧答卷。
	const reviewedQuizId = review?.attempt?.quiz_id;

	const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
		null,
	);
	const [answers, setAnswers] = useState<ForestAnswerDraft[]>([]);
	const [quizGuidance, setQuizGuidance] = useState<ModelErrorInfo | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [isGenerating, setIsGenerating] = useState(false);
	const [submissionInvalid, setSubmissionInvalid] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const grade = useForestGrade(quiz?.quiz_id ?? null);
	const [submitStatusMessage, setSubmitStatusMessage] = useState<string | null>(
		null,
	);
	const [aiStatus, setAiStatus] = useState<ForestAiStatus>("idle");
	const [aiGuidance, setAiGuidance] = useState<ModelErrorInfo | null>(null);
	const [messages, setMessages] = useState<ForestMessage[]>([]);

	const [overlayOpen, setOverlayOpen] = useState(false);
	const doneDataRef = useRef<ForestSubmitStreamDonePayload | null>(null);

	const selectQuestion = useCallback((questionId: string | null) => {
		setSelectedQuestionId(questionId);
		setMessages([]);
	}, []);

	const selectedQuestion = useMemo(() => {
		if (!quiz) return null;
		return (
			quiz.questions.find(
				(question) => question.question_id === selectedQuestionId,
			) ??
			quiz.questions[0] ??
			null
		);
	}, [quiz, selectedQuestionId]);

	const selectedAnswer = selectedQuestion
		? getAnswerValue(answers, selectedQuestion.question_id)
		: "";
	const [imageReading, setImageReading] = useState(false);
	const unansweredCount = quiz
		? Math.max(
				quiz.questions.length - Object.keys(toAnswerRecord(answers)).length,
				0,
			)
		: 0;
	const canSubmit = Boolean(
		!imageReading &&
			quiz &&
			quiz.questions.length > 0 &&
			Object.keys(toAnswerRecord(answers)).length === quiz.questions.length,
	);

	const loadSession = useCallback(async () => {
		if (!token || !courseNodeId || !chapterId) return;
		const requestIdentity = routeIdentity;
		setStatus("loading");
		setImageReading(false);
		setErrorMessage(null);
		setQuizGuidance(null);
		// 换章节时上一章还在进行的出题、提交失效状态不能带过来。
		setIsGenerating(false);
		setSubmissionInvalid(false);
		setOverlayOpen(false);
		doneDataRef.current = null;
		try {
			const nextSession = await fetchForestQuizSession(
				token,
				courseNodeId,
				chapterId,
			);
			if (requestIdentity !== routeIdentityRef.current) return;
			setLoadedIdentity(requestIdentity);
			setSession(nextSession);
			setQuiz(nextSession.quiz);
			setReview({
				attempt: nextSession.latest_attempt,
				quiz: nextSession.quiz,
			});
			selectQuestion(nextSession.quiz?.questions[0]?.question_id ?? null);
			if (
				nextSession.latest_attempt &&
				matchingReviewQuiz(nextSession.latest_attempt, nextSession.quiz)
			) {
				const attemptAnswers = Object.entries(
					nextSession.latest_attempt.answers,
				).map(([qId, val]) => ({
					question_id: qId,
					value: val,
				}));
				setAnswers(attemptAnswers);
			} else if (nextSession.quiz) {
				setAnswers(initAnswers(nextSession.quiz.questions));
			} else {
				setAnswers([]);
			}
			setStatus("ready");
		} catch (error) {
			if (requestIdentity !== routeIdentityRef.current) return;
			setErrorMessage(
				error instanceof Error ? error.message : "成林测验加载失败",
			);
			setStatus("error");
		}
	}, [chapterId, courseNodeId, selectQuestion, token, routeIdentity]);

	useEffect(() => {
		void loadSession();
	}, [loadSession]);

	const draftAnswers = useMemo(() => toAnswerRecord(answers), [answers]);
	const answeredIds = useMemo(
		() => new Set(Object.keys(draftAnswers)),
		[draftAnswers],
	);
	const scope = useMemo(
		() =>
			loadedIdentity === routeIdentity &&
			status === "ready" &&
			user &&
			quiz?.quiz_version &&
			courseNodeId &&
			chapterId
				? {
						uid: user.uid,
						courseId: courseNodeId,
						chapterId,
						quizId: quiz.quiz_id,
						version: quiz.quiz_version,
					}
				: null,
		[
			user,
			quiz,
			courseNodeId,
			chapterId,
			loadedIdentity,
			routeIdentity,
			status,
		],
	);
	const restoreDraft = useCallback((saved: QuizDraft) => {
		setAnswers(
			Object.entries(saved.answers).map(([question_id, value]) => ({
				question_id,
				value,
			})),
		);
		setSelectedQuestionId(saved.selectedQuestionId);
	}, []);
	const draft = useQuizDraft(
		scope,
		draftAnswers,
		selectedQuestionId,
		restoreDraft,
	);
	const saveBeforeLeaving = useCallback(async () => {
		if (imageReading) throw new Error("图片仍在读取，请稍后重试保存");
		await draft.save();
	}, [imageReading, draft.save]);
	const scopeIdentity = `${user?.uid}/${courseNodeId}/${chapterId}/${quiz?.quiz_version}`;
	const scopeIdentityRef = useRef(scopeIdentity);
	scopeIdentityRef.current = scopeIdentity;
	const submissionBusyRef = useRef(false);

	const updateAnswer = useCallback(
		(questionId: string, value: unknown) => {
			if (submissionBusyRef.current || draft.pending) return;
			draft.markDirty();
			setAnswers((currentAnswers) => {
				const exists = currentAnswers.some(
					(answer) => answer.question_id === questionId,
				);
				if (exists) {
					return currentAnswers.map((answer) =>
						answer.question_id === questionId
							? { question_id: questionId, value }
							: answer,
					);
				}
				return [...currentAnswers, { question_id: questionId, value }];
			});
		},
		[draft.pending, draft.markDirty],
	);

	const handleGenerateQuiz = useCallback(
		async (regenerate = false) => {
			if (!token || !courseNodeId || !chapterId) return;
			const requestIdentity = routeIdentity;
			setIsGenerating(true);
			setErrorMessage(null);
			setQuizGuidance(null);
			try {
				const nextQuiz = await generateForestQuiz(
					token,
					courseNodeId,
					chapterId,
					regenerate,
				);
				if (requestIdentity !== routeIdentityRef.current) return;
				setQuiz(nextQuiz);
				setIsSubmitting(false);
				selectQuestion(nextQuiz.questions[0]?.question_id ?? null);
				setAnswers(initAnswers(nextQuiz.questions));
			} catch (error) {
				if (requestIdentity !== routeIdentityRef.current) return;
				setQuizGuidance(modelErrorInfo(error));
				setErrorMessage(
					error instanceof Error ? error.message : "章节测验生成失败",
				);
			} finally {
				if (requestIdentity === routeIdentityRef.current)
					setIsGenerating(false);
			}
		},
		[chapterId, courseNodeId, selectQuestion, token, routeIdentity],
	);

	const askForestAi = useCallback(
		async (
			customMessage?: string,
			attachment?: string | null,
			nextAttempt: ForestAttempt | null = attempt,
		) => {
			if (!token || !courseNodeId || !chapterId) return;
			const graded = matchingReviewQuiz(nextAttempt, quiz) ? nextAttempt : null;
			const tutorQuiz =
				!graded && reviewedQuizId === quiz?.quiz_id ? null : quiz;
			const context = buildAiContext(
				courseNodeId,
				chapterId,
				tutorQuiz,
				selectedQuestion,
				selectedAnswer,
				graded,
			);

			const promptText =
				customMessage || "请结合当前题目、我的答案与判题结果，给出简洁解析。";

			const userMsg: ForestMessage = {
				id: `user-${Date.now()}`,
				role: "user",
				content: promptText,
				imageAttachment: attachment,
			};

			const assistantMsgId = `assistant-${Date.now()}`;
			const assistantMsg: ForestMessage = {
				id: assistantMsgId,
				role: "assistant",
				content: "",
			};

			setMessages((prev) => [...prev, userMsg, assistantMsg]);
			setAiStatus("streaming");
			setAiGuidance(null);

			try {
				await streamForestAi(
					token,
					context,
					promptText,
					(event) => {
						if (event.event === "forest_ai_text_chunk" && event.chunk) {
							setMessages((prev) =>
								prev.map((msg) =>
									msg.id === assistantMsgId
										? { ...msg, content: msg.content + event.chunk }
										: msg,
								),
							);
						}
						if (event.event === "forest_error") {
							setAiGuidance(modelErrorInfo(event));
							setAiStatus("error");
							setMessages((prev) =>
								prev.map((msg) =>
									msg.id === assistantMsgId
										? {
												...msg,
												content: event.message ?? "AI 助教暂时不可用",
											}
										: msg,
								),
							);
						}
						if (event.event === "forest_ai_completed") {
							setAiStatus("idle");
						}
					},
					attachment,
				);
			} catch (error) {
				setAiStatus("error");
				setAiGuidance(modelErrorInfo(error));
				const errMsg =
					error instanceof Error ? error.message : "AI 助教暂时不可用";
				setMessages((prev) =>
					prev.map((msg) =>
						msg.id === assistantMsgId ? { ...msg, content: errMsg } : msg,
					),
				);
			}
		},
		[
			chapterId,
			courseNodeId,
			quiz,
			reviewedQuizId,
			selectedAnswer,
			selectedQuestion,
			token,
			attempt,
		],
	);

	// ----------- Overlay state -----------

	const acceptResult = useCallback(
		async (result: ForestSubmitStreamDonePayload) => {
			const submitted = result.attempt;
			setReview({ attempt: submitted, quiz });
			setSession(
				(current) =>
					current && {
						...current,
						progress: {
							...current.progress,
							state: submitted.passed ? "passed" : current.progress.state,
							best_score: Math.max(
								current.progress.best_score,
								submitted.score,
							),
							latest_attempt_id: submitted.attempt_id,
						},
					},
			);
			doneDataRef.current = result;
			setOverlayOpen(true);
			setErrorMessage(null);
			setQuizGuidance(null);
			setSubmitStatusMessage(null);
			try {
				await draft.complete();
			} catch {
				setErrorMessage(
					"成绩已保存，本机草稿清理失败；再次进入时会重新确认结果",
				);
			}
		},
		[draft.complete, quiz],
	);
	const confirmSubmission = useCallback(
		async (pending: PendingSubmission) => {
			if (!token || !quiz || !courseNodeId || !chapterId) return false;
			const identity = scopeIdentityRef.current;
			setSubmitStatusMessage("正在确认本次提交结果…");
			try {
				const result = await fetchForestSubmission(
					token,
					quiz.quiz_id,
					pending.client_submission_id,
				);
				if (identity !== scopeIdentityRef.current) return false;
				if (result) {
					await acceptResult(result);
					return true;
				}
				const current = await fetchForestQuizSession(
					token,
					courseNodeId,
					chapterId,
				);
				if (current.quiz?.quiz_version !== pending.quiz_version) {
					setSubmissionInvalid(true);
					setErrorMessage("题目已更新，原草稿仍保留。请重新加载当前题目。");
					return false;
				}
				setErrorMessage(
					"尚未确认本次提交是否保存。请重新查询，或使用原答案重试；本机草稿仍保留。",
				);
			} catch (error) {
				if (identity === scopeIdentityRef.current) {
					if (
						error instanceof ForestSubmissionError &&
						[403, 404, 409].includes(error.status)
					)
						setSubmissionInvalid(true);
					setErrorMessage(
						error instanceof Error ? error.message : "结果查询失败，请重试",
					);
				}
			} finally {
				if (identity === scopeIdentityRef.current) setSubmitStatusMessage(null);
			}
			return false;
		},
		[token, quiz, acceptResult, courseNodeId, chapterId],
	);
	const resumedSubmissionRef = useRef("");
	useEffect(() => {
		if (!draft.ready || !draft.pending || !quiz || submissionBusyRef.current)
			return;
		const key = `${scopeIdentity}/${draft.pending.client_submission_id}`;
		if (resumedSubmissionRef.current === key) return;
		resumedSubmissionRef.current = key;
		void confirmSubmission(draft.pending);
	}, [draft.ready, draft.pending, quiz, scopeIdentity, confirmSubmission]);
	const handleSubmit = useCallback(async () => {
		if (
			!token ||
			!quiz ||
			(!canSubmit && !draft.pending) ||
			submissionBusyRef.current ||
			!draft.ready
		)
			return;
		const identity = scopeIdentityRef.current;
		submissionBusyRef.current = true;
		setIsSubmitting(true);
		setErrorMessage(null);
		setQuizGuidance(null);
		const pending = draft.pending ?? {
			client_submission_id: crypto.randomUUID(),
			quiz_version: quiz.quiz_version,
			answers: toAnswerRecord(answers),
		};
		let result: ForestSubmitStreamDonePayload | null = null;
		let snapshotSaved = false;
		const run = grade.begin();
		try {
			await draft.save(false, pending);
			snapshotSaved = true;
			await submitForestQuizAttemptStream(
				token,
				quiz.quiz_id,
				pending,
				(event) => {
					if (identity !== scopeIdentityRef.current) return;
					run.push(event);
					if (event.event === "done" && event.doneData) result = event.doneData;
					// An "error" event is turned into a ForestSubmissionError (with the
					// HTTP-like status) by submitForestQuizAttemptStream itself.
				},
			);
			if (result && identity === scopeIdentityRef.current) {
				await acceptResult(result);
				if (identity !== scopeIdentityRef.current) return;
				void askForestAi(
					undefined,
					null,
					(result as ForestSubmitStreamDonePayload).attempt,
				);
			} else if (identity === scopeIdentityRef.current)
				await confirmSubmission(pending);
		} catch (error) {
			if (identity === scopeIdentityRef.current) {
				const message = error instanceof Error ? error.message : "测验提交失败";
				setErrorMessage(message);
				const guidance = modelErrorInfo(error);
				setQuizGuidance(guidance);
				run.fail(message);
				if (guidance) return;
				if (
					error instanceof ForestSubmissionError &&
					[403, 404, 409].includes(error.status)
				)
					setSubmissionInvalid(true);
				else if (
					error instanceof ForestSubmissionError &&
					error.status >= 400 &&
					error.status < 500
				) {
					// Rejected before anything was saved (e.g. 428 model not configured):
					// keep the real message instead of the generic "unconfirmed" one.
				} else if (snapshotSaved) await confirmSubmission(pending);
			}
		} finally {
			run.end();
			submissionBusyRef.current = false;
			if (identity === scopeIdentityRef.current) {
				setIsSubmitting(false);
				setSubmitStatusMessage(null);
			}
		}
	}, [
		token,
		quiz,
		canSubmit,
		draft.pending,
		draft.ready,
		draft.save,
		answers,
		acceptResult,
		confirmSubmission,
		askForestAi,
		grade.begin,
	]);

	const handleAskForestAi = useCallback(
		(customMessage?: string, attachment?: string | null) => {
			void askForestAi(customMessage, attachment, attempt);
		},
		[askForestAi, attempt],
	);

	const answering =
		quiz !== null &&
		quiz.status === "ready" &&
		quiz.questions.length > 0 &&
		!isGenerating &&
		session?.progress.state !== "locked";

	const retakeFocus = useForestRetakeFocus(
		routeIdentity,
		isGenerating,
		answering,
		overlayOpen,
	);

	if (!token || !courseNodeId) {
		return null;
	}

	// 没带章节：回到章节测验目录并选中这门课，直接挑章节，不留死路。
	if (!chapterId) {
		return (
			<Navigate
				replace
				to={`/forest?course=${encodeURIComponent(courseNodeId)}`}
			/>
		);
	}

	if (
		status === "loading" ||
		status === "idle" ||
		(status === "ready" && loadedIdentity !== routeIdentity)
	) {
		return (
			<ForestSheet label="成林测验加载中">
				<ForestPaneMessage
					label="成林测验加载中"
					title="正在加载测验"
					busy
					reduceMotion={reduceMotion}
				/>
			</ForestSheet>
		);
	}

	if (status === "error" || !session) {
		return (
			<ForestSheet label="成林测验加载失败">
				<ForestPaneMessage
					label="成林测验加载失败"
					title="测验加载失败"
					note={errorMessage ?? "请稍后再试。"}
					tone="error"
					reduceMotion={reduceMotion}
				>
					<button
						type="button"
						className="forest-cream-button"
						onClick={() => void loadSession()}
					>
						重新加载
					</button>
					<ForestBackLink />
				</ForestPaneMessage>
			</ForestSheet>
		);
	}

	const reviewQuiz = matchingReviewQuiz(review?.attempt, review?.quiz);
	const reviewQuestionIds =
		reviewQuiz?.questions.map(({ question_id }) => question_id) ?? [];
	const reviewLine = (
		<ForestReviewLine
			attempt={review?.attempt ?? null}
			questionIds={reviewQuestionIds}
			expanded={searchParams.get("review") === "1"}
			previous={!attempt || isGenerating}
		/>
	);

	const guidanceCard = quizGuidance && (
		<ModelGuidanceCard info={quizGuidance} />
	);
	const absent = (
		<ForestQuizAbsent
			session={session}
			quiz={quiz}
			isGenerating={isGenerating}
			errorMessage={errorMessage}
			reduceMotion={reduceMotion}
			onGenerate={(regenerate) => void handleGenerateQuiz(regenerate)}
			onReload={() => void loadSession()}
			headingRef={retakeFocus.statusHeading}
			footer={
				<>
					{guidanceCard}
					{reviewLine}
				</>
			}
		/>
	);

	return (
		<ForestSheet
			label={`${session.chapter.title}章节测验`}
			session={session}
			tone={attempt && !attempt.passed ? "cool" : "warm"}
			entry={
				<ForestTutorEntry
					resultOpen={overlayOpen}
					quiz={quiz}
					attempt={attempt}
					selectedQuestion={selectedQuestion}
					aiStatus={aiStatus}
					aiGuidance={aiGuidance}
					messages={messages}
					reduceMotion={reduceMotion}
					onAskForestAi={handleAskForestAi}
				/>
			}
		>
			<DraftNavigationGuard
				dirty={draft.dirty || imageReading}
				save={saveBeforeLeaving}
			/>
			{submissionInvalid ? (
				<ForestPaneMessage
					label="提交结果无法确认"
					title="提交结果无法确认"
					note={errorMessage}
					tone="error"
					reduceMotion={reduceMotion}
				>
					<button
						type="button"
						className="forest-cream-button"
						onClick={() => window.location.reload()}
					>
						重新加载题目
					</button>
					<ForestBackLink />
				</ForestPaneMessage>
			) : answering ? (
				<ForestQuestionPanel
					quiz={quiz}
					attempt={attempt}
					selectedQuestion={selectedQuestion}
					selectedAnswer={selectedAnswer}
					promptRef={retakeFocus.questionHeading}
					answeredIds={answeredIds}
					canSubmit={canSubmit && draft.ready && !draft.conflict}
					unansweredCount={unansweredCount}
					isSubmitting={isSubmitting}
					submitProgress={submitStatusMessage ?? grade.stepText}
					submitFailureKey={grade.failureKey}
					errorMessage={errorMessage}
					reduceMotion={reduceMotion}
					locked={
						!draft.ready ||
						imageReading ||
						isSubmitting ||
						Boolean(draft.pending)
					}
					saveStatus={<ForestSaveStatus draft={draft} />}
					footer={
						<>
							{guidanceCard}
							{reviewLine}
							<ForestDraftActions
								draft={draft}
								isSubmitting={isSubmitting}
								submissionInvalid={submissionInvalid}
								onReloadFailed={() => setErrorMessage("草稿读取失败，请重试")}
								onConfirm={() => {
									if (draft.pending) void confirmSubmission(draft.pending);
								}}
								onRetrySubmit={() => void handleSubmit()}
							/>
						</>
					}
					onSelectQuestion={(id) => {
						draft.markDirty();
						selectQuestion(id);
					}}
					onUpdateAnswer={updateAnswer}
					onImageReading={setImageReading}
					onSubmit={handleSubmit}
				/>
			) : (
				absent
			)}

			{doneDataRef.current && (
				<ForestQuizOverlay
					isOpen={overlayOpen}
					onClose={() => setOverlayOpen(false)}
					onRegenerate={() => {
						retakeFocus.request();
						setOverlayOpen(false);
						void handleGenerateQuiz(true);
					}}
					result={doneDataRef.current}
					session={session}
					questionIds={reviewQuestionIds}
					origin={FOREST_SUBMIT_ANCHOR}
				/>
			)}
		</ForestSheet>
	);
}
