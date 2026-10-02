import Link from "next/link";

export default function AnalyzePage() {
	return (
		<div className="mx-auto max-w-2xl">
			<h1 className="text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
				Analysis Workspace
			</h1>
			<p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
				PGN import, eval bar, move-by-move review and best-move arrows are
				landing in Milestone 2. The board and game state foundation is already
				in place.
			</p>
			<Link
				href="/play"
				className="mt-4 inline-block text-sm font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
			>
				Try the board meanwhile →
			</Link>
		</div>
	);
}
