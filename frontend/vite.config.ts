import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const aiGatewayTarget =
	process.env.VITE_AI_GATEWAY_PROXY_TARGET ?? "http://127.0.0.1:8100";

export default defineConfig({
	base: process.env.VITE_BASE_PATH || "/",
	plugins: [react()],
	server: {
		port: 5173,
		proxy: {
			"^/api/(ai(/|$)|chat/message(\\?|$)|forest/ai/stream(\\?|$)|branch/canopy/report/stream(\\?|$)|admin/knowledge-base/agent/stream(\\?|$)|leaf/courses/[^/]+/chapters/[^/]+/generate(\\?|$))":
				{
					target: aiGatewayTarget,
					changeOrigin: true,
				},
			"/api": {
				target: "http://127.0.0.1:8000",
				changeOrigin: true,
			},
		},
	},
});
