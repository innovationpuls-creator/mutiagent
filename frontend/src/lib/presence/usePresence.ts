import { useSyncExternalStore } from "react";
import { type Presence, type PresenceStore, presenceStore } from "./store";

export function usePresence(store: PresenceStore = presenceStore): Presence {
	return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
