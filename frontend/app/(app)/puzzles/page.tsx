"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PuzzleSolver } from "@/app/components/Puzzles/PuzzleSolver";
import { PageTitle, Spinner } from "@/app/components/ui";

/** `?theme=` deep-links a themed set (used by the progress page). */
function PuzzlesWithParams() {
	const params = useSearchParams();
	const theme = params.get("theme") ?? undefined;
	return <PuzzleSolver initialTheme={theme} />;
}

export default function PuzzlesPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Puzzles"
				description="Server-judged tactics from the Lichess puzzle set. A wrong move never advances the board."
			/>
			<Suspense
				fallback={
					<p className="flex items-center gap-2 text-xs text-dim">
						<Spinner size="sm" label="Loading puzzles" />
						Loading the trainer…
					</p>
				}
			>
				<PuzzlesWithParams />
			</Suspense>
		</div>
	);
}
