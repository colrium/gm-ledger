"use client";

import { useEffect, useState } from "react";

/**
 * Pings the backend health endpoint and exposes connection state.
 * Works offline: shows "offline mode" instead of erroring the UI.
 */
export function useBackendHealth() {
	const [state, setState] = useState<"checking" | "online" | "offline">(
		"checking",
	);

	useEffect(() => {
		let cancelled = false;
		const controller = new AbortController();

		const check = async () => {
			try {
				const base =
					process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";
				const res = await fetch(`${base}/api/health`, {
					signal: controller.signal,
				});
				if (!cancelled) setState(res.ok ? "online" : "offline");
			} catch {
				if (!cancelled) setState("offline");
			}
		};

		check();
		const interval = setInterval(check, 30_000);

		return () => {
			cancelled = true;
			controller.abort();
			clearInterval(interval);
		};
	}, []);

	return state;
}
