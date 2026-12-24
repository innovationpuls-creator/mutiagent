/// <reference types="vite/client" />

interface ImportMetaEnv {
	readonly VITE_ICP_BEIAN_NUMBER?: string;
	readonly VITE_DEMO_MODE?: string;
	readonly VITE_BASE_PATH?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
