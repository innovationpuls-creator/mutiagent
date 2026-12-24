import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { PageError } from "./components/ui/PageError";
import { AuthProvider } from "./contexts/AuthContext";
import { ModelConfigProvider } from "./contexts/ModelConfigContext";
import { actionStore } from "./lib/ai-action";
import { connectPresenceToActions, presenceStore } from "./lib/presence";
import "@fontsource/caveat/600.css";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/brand-surfaces.css";
import "./styles/stage.css";
import "./styles/auth.css";

// AI 角色只听运行时的（docs/ui-design/12 §6）。
connectPresenceToActions(actionStore, presenceStore);

async function mountApp() {
	if (import.meta.env.VITE_DEMO_MODE === "true") {
		const { installDemoFetch } = await import("./demo/installDemoFetch");
		installDemoFetch();
	}

	ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
		<React.StrictMode>
			<ErrorBoundary
				fallback={(error) => <PageError error={error} standalone />}
			>
				<AuthProvider>
					<ModelConfigProvider>
						<App />
					</ModelConfigProvider>
				</AuthProvider>
			</ErrorBoundary>
		</React.StrictMode>,
	);
}

void mountApp();
