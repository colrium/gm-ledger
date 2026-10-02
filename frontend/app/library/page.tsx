"use client";

import { GameLibrary } from "@/app/components/library/GameLibrary";

export default function LibraryPage() {
	return (
		<div className="mx-auto max-w-4xl">
			<h1 className="mb-4 text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
				Game Library
			</h1>
			<GameLibrary />
		</div>
	);
}
