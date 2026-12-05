"use client";

import { ReviewTrainer } from "@/app/components/Review/ReviewTrainer";
import { PageTitle } from "@/app/components/ui";

export default function ReviewPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Review"
				description="Positions from your own analysed mistakes, scheduled by SM-2. The server judges every move, and the engine line only appears after you answer."
			/>
			<ReviewTrainer />
		</div>
	);
}
