/** What the two groups read: the product's internal API, served read-only by `tool_server.py`. */
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { type BackendClient, type TextbookOutline, createBackendClient } from "../../src/backendClient.js";
import { INTERNAL_TOKEN_HEADER } from "../../src/internalAuth.js";
import { createLogger } from "../../src/observability.js";

const BACKEND_DIR = fileURLToPath(new URL("../../../backend/", import.meta.url));
/** OUTLINE_PAGE of the main-branch intake agent. */
export const OUTLINE_PAGE = 120;

export interface SectionRef {
	textbook_id: string;
	section_id: string;
}

export interface OutlinePage extends TextbookOutline {
	total: number;
}

export interface Library {
	backend: Pick<BackendClient, "listPublishedTextbooks" | "openTextbook" | "openChapter" | "readSection" | "searchSections">;
	/** `undefined` for unknown or unpublished textbooks. The product client dropped this route; the backend did not. */
	outline(textbookId: string, offset: number): Promise<OutlinePage | undefined>;
}

export interface LibraryServer extends Library {
	/** What the search index was built with; goes into the results file. */
	index: Record<string, unknown>;
	close(): void;
}

/** Start the read-only Python tool server on a free loopback port. Needs DATABASE_URL and EMBEDDING_*. */
export async function startLibrary(): Promise<LibraryServer> {
	const token = randomBytes(24).toString("hex");
	const child = spawn("uv", ["run", "python", "-m", "benchmarks.section_retrieval.tool_server"], {
		cwd: BACKEND_DIR,
		env: { ...process.env, EVAL_INTERNAL_TOKEN: token },
		stdio: ["ignore", "pipe", "inherit"],
	});
	const { url, index } = JSON.parse(await firstLine(child)) as { url: string; index: Record<string, unknown> };

	return {
		index,
		backend: createBackendClient({
			baseUrl: url,
			internalToken: token,
			timeoutMs: 60_000,
			logger: createLogger((line) => process.stderr.write(`${line}\n`)),
		}),
		async outline(textbookId, offset) {
			const query = new URLSearchParams({ offset: String(offset), limit: String(OUTLINE_PAGE) });
			const response = await fetch(`${url}/internal/knowledge-base/published-textbooks/${encodeURIComponent(textbookId)}/outline?${query}`, {
				headers: { [INTERNAL_TOKEN_HEADER]: token },
				signal: AbortSignal.timeout(60_000),
			});
			if (response.status === 404) return undefined;
			if (!response.ok) throw new Error(`outline returned ${response.status}`);
			return (await response.json()) as OutlinePage;
		},
		close: () => child.kill(),
	};
}

function firstLine(child: ChildProcess): Promise<string> {
	return new Promise((resolve, reject) => {
		child.once("error", reject);
		child.once("exit", (code) => reject(new Error(`评测工具服务启动失败（退出码 ${code}）`)));
		createInterface({ input: child.stdout! }).once("line", (line) => resolve(line.trim()));
	});
}
