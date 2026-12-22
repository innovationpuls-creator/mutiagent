import { Plus } from "lucide-react";
import { type ChangeEvent, useState } from "react";
import type { ForestQuizQuestion } from "../../types/forest";

export function readImageAnswer(file: File): Promise<Record<string, string>> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			resolve({
				file_name: file.name,
				mime_type: file.type,
				data_url: typeof reader.result === "string" ? reader.result : "",
			});
		};
		reader.onerror = () => reject(new Error("图片读取失败"));
		reader.readAsDataURL(file);
	});
}

interface ImageAnswer {
	fileName: string;
	dataUrl: string;
}

/** 草稿里存的是 {file_name, mime_type, data_url}；缺字段就当没选。 */
export function imageAnswerOf(answer: unknown): ImageAnswer | null {
	if (answer === null || typeof answer !== "object") return null;
	const { file_name, data_url } = answer as Record<string, unknown>;
	if (typeof file_name !== "string" || typeof data_url !== "string")
		return null;
	if (!file_name && !data_url) return null;
	return { fileName: file_name, dataUrl: data_url };
}

/** 从 data URL 的 base64 长度推回文件大小：1.4 MB / 320 KB。 */
export function imageSizeLabel(dataUrl: string): string {
	const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
	const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
	const bytes = Math.max(0, (base64.length * 3) / 4 - padding);
	if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface ForestImageAnswerProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	onUpdateAnswer(questionId: string, value: unknown): void;
	onImageReading?(reading: boolean): void;
}

const ACCEPT = "image/png,image/jpeg,image/webp";

/**
 * 图片题：只收 1 张。没选时一整行“上传 1 张图片”；选了以后一行缩略图、文件名、大小、移除，
 * 下面一行“重新选择”。图片只存在本机草稿里，交卷时才随答案上传，所以写“已选择”不写“已上传”。
 */
export function ForestImageAnswer({
	question,
	selectedAnswer,
	onUpdateAnswer,
	onImageReading,
}: ForestImageAnswerProps) {
	const [imageError, setImageError] = useState("");
	const [reading, setReading] = useState(false);
	const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		setReading(true);
		onImageReading?.(true);
		setImageError("");
		try {
			onUpdateAnswer(question.question_id, await readImageAnswer(file));
		} catch {
			setImageError("图片读取失败，请重新选择图片");
		} finally {
			setReading(false);
			onImageReading?.(false);
		}
	};
	const picked = imageAnswerOf(selectedAnswer);
	return (
		<div className="forest-drop">
			{imageError && (
				<p className="forest-drop-error" role="alert">
					{imageError}
				</p>
			)}
			{picked && (
				<ForestImagePicked
					picked={picked}
					onRemove={() => onUpdateAnswer(question.question_id, "")}
				/>
			)}
			<label className="forest-drop-add">
				<input
					type="file"
					className="forest-drop-input"
					accept={ACCEPT}
					onChange={handleImageChange}
				/>
				<span className="forest-drop-icon" aria-hidden="true">
					<Plus />
				</span>
				<span className="forest-drop-text">
					{reading ? "正在读取图片…" : picked ? "重新选择" : "上传 1 张图片"}
					<span className="stage-note">PNG / JPG / WebP，拍照或从相册选</span>
				</span>
			</label>
		</div>
	);
}

function ForestImagePicked({
	picked,
	onRemove,
}: {
	picked: ImageAnswer;
	onRemove(): void;
}) {
	return (
		<div className="forest-drop-shot">
			{picked.dataUrl ? (
				<img className="forest-drop-thumb" src={picked.dataUrl} alt="" />
			) : (
				<span className="forest-drop-thumb" aria-hidden="true" />
			)}
			<span className="forest-drop-meta">
				<b>{picked.fileName || "图片"}</b>
				<span className="stage-note">
					{picked.dataUrl ? `${imageSizeLabel(picked.dataUrl)} · ` : ""}已选择
				</span>
			</span>
			<button
				type="button"
				className="forest-text-button forest-drop-remove"
				onClick={onRemove}
			>
				移除
			</button>
		</div>
	);
}
