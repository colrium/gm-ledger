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
		<div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6">
			<h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
				Something went wrong
			</h2>
			<p className="max-w-md text-center text-sm text-neutral-500 dark:text-neutral-400">
				{error.message || "An unexpected error occurred."}
			</p>
			<Button onClick={reset}>Try again</Button>
		</div>
	);
}
