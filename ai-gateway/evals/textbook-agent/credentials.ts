import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import type { Credential, CredentialStore } from "@earendil-works/pi-ai";

const LOCK_RETRY_MS = 100;
/** A token refresh takes seconds; an older lock was left by a killed process. */
const LOCK_STALE_MS = 60_000;

type Stored = Record<string, Credential>;

/**
 * Pi credentials in one JSON file (provider id -> credential), kept at mode 600.
 * Writes happen under a lock directory next to the file, so parallel processes
 * never overwrite each other's refreshed token, and replace the file atomically.
 * Nothing here logs or returns secrets to anyone but Pi.
 */
export function fileCredentialStore(path: string): CredentialStore {
	const load = async (): Promise<Stored> => JSON.parse(await readFile(path, "utf8")) as Stored;

	const save = async (stored: Stored): Promise<void> => {
		const temporary = `${path}.${randomUUID()}.tmp`;
		try {
			await writeFile(temporary, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600, flag: "wx" });
			await rename(temporary, path);
		} finally {
			await rm(temporary, { force: true });
		}
	};

	const locked = async <T>(task: () => Promise<T>): Promise<T> => {
		const lock = `${path}.lock`;
		for (;;) {
			try {
				await mkdir(lock);
				break;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
				const created = (await stat(lock).catch(() => undefined))?.mtimeMs ?? Date.now();
				if (Date.now() - created > LOCK_STALE_MS) await rmdir(lock).catch(() => undefined);
				else await new Promise((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
			}
		}
		try {
			return await task();
		} finally {
			await rmdir(lock).catch(() => undefined);
		}
	};

	return {
		read: async (providerId) => (await load())[providerId],
		list: async () => Object.entries(await load()).map(([providerId, credential]) => ({ providerId, type: credential.type })),
		modify: (providerId, update) =>
			locked(async () => {
				const stored = await load();
				const next = await update(stored[providerId]);
				if (next === undefined) return stored[providerId];
				await save({ ...stored, [providerId]: next });
				return next;
			}),
		delete: (providerId) =>
			locked(async () => {
				const { [providerId]: _removed, ...rest } = await load();
				await save(rest);
			}),
	};
}
