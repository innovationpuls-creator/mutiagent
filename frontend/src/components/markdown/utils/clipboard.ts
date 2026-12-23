export async function copyToClipboard(
	text: string,
	button: HTMLButtonElement,
): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		button.textContent = "已复制";
		button.ariaLabel = "代码已复制";
	} catch {
		button.textContent = "复制失败";
		button.ariaLabel = "复制失败";
	} finally {
		setTimeout(() => {
			button.textContent = "复制";
			button.ariaLabel = "复制代码";
		}, 2000);
	}
}
