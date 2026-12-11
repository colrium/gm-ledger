"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

type ToastTone = "info" | "success" | "error";

interface ToastRow {
	id: number;
	tone: ToastTone;
	message: string;
}

interface ToastApi {
	push: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONES: Record<ToastTone, string> = {
	info: "border-seam-strong text-ink",
	success: "border-best/50 text-ink",
	error: "border-blunder/60 text-ink",
};

/**
 * Toasts for short facts after an action. They are announced politely, live
 * in a fixed region, and remove themselves. The provider is mounted once in
 * the app shell, so no page needs its own.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
	const [rows, setRows] = useState<ToastRow[]>([]);
	const nextId = useRef(1);

	const push = useCallback((message: string, tone: ToastTone = "info") => {
		const id = nextId.current++;
		setRows((current) => [...current.slice(-2), { id, tone, message }]);
		setTimeout(() => {
			setRows((current) => current.filter((row) => row.id !== id));
		}, 4_000);
	}, []);

	const api = useMemo(() => ({ push }), [push]);

	return (
		<ToastContext.Provider value={api}>
			{children}
			<div
				aria-live="polite"
				aria-atomic="false"
				className="pointer-events-none fixed bottom-16 right-4 z-[60] flex w-72 flex-col gap-2 md:bottom-4"
			>
				{rows.map((row) => (
					<div
						key={row.id}
						role="status"
						className={`float-in pointer-events-auto rounded-[var(--radius-control)] border bg-raised px-3 py-2 text-xs shadow-[var(--lift-2)] ${TONES[row.tone]}`}
					>
						{row.message}
					</div>
				))}
			</div>
		</ToastContext.Provider>
	);
}

export function useToast(): ToastApi["push"] {
	const context = useContext(ToastContext);
	// A page rendered without the shell (a test) still gets a no-op.
	return context?.push ?? (() => undefined);
}

export default ToastProvider;
