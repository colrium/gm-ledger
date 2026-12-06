"use client";

import { BookOpeningTrainer } from "@/app/components/Training/BookOpeningTrainer";
import { PageTitle } from "@/app/components/ui";

export default function TrainingPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Training"
				description="Start with the book: play your side of a named opening while the server applies the opponent's replies. A wrong move never advances the board."
			/>
			<BookOpeningTrainer />
		</div>
	);
}
