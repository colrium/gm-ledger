"use client";

import { GameLibrary } from "@/app/components/library/GameLibrary";
import { PageTitle } from "@/app/components/ui";

export default function LibraryPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Game library"
				description="Every game you have imported, with its opening, class and analysis state."
			/>
			<GameLibrary />
		</div>
	);
}
