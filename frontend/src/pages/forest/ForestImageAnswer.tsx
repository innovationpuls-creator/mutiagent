import { type ChangeEvent, useState } from "react";
import type { ForestQuizQuestion } from "../../types/forest";
import { getUploadedFileName } from "./forestAnswers";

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

interface ForestImageAnswerProps {
	question: ForestQuizQuestion;
	selectedAnswer: unknown;
	onUpdateAnswer(questionId: string, value: unknown): void;
	onImageReading?(reading: boolean): void;
}

export function ForestImageAnswer({
	question,
	selectedAnswer,
	onUpdateAnswer,
	onImageReading,
}: ForestImageAnswerProps) {
	const [imageError, setImageError] = useState("");
	const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) return;
		onImageReading?.(true);
		setImageError("");
		try {
			onUpdateAnswer(question.question_id, await readImageAnswer(file));
		} catch {
			setImageError("图片读取失败，请重新选择图片");
		} finally {
			onImageReading?.(false);
		}
	};
	const uploadedFileName = getUploadedFileName(selectedAnswer);

	return (
		<>
			{imageError && <p role="alert">{imageError}</p>}
			<label className="forest-upload-box">
				<input
					type="file"
					accept="image/png,image/jpeg,image/webp"
					onChange={handleImageChange}
				/>
				<span>
					{uploadedFileName || question.image_prompt || "上传图片答案"}
				</span>
			</label>
		</>
	);
}
