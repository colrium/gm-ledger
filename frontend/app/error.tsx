"use client";

import { Button } from "@/app/components/ui";

export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return (
		<div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center gap-4 px-4">
			<h1 className="text-xl font-semibold tracking-tight text-ink">
				Something broke on this screen
			</h1>
			<p className="max-w-[60ch] text-sm text-muted">
				{error.message ||
					"An unexpected error occurred. Your imported games are unaffected."}
			</p>
			<Button variant="primary" onClick={reset}>
				Try this screen again
			</Button>
		</div>
	);
}
