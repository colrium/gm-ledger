import Link from "next/link";

export default function NotFound() {
	return (
		<div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
			<h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
				Page not found
			</h2>
			<p className="text-sm text-neutral-500 dark:text-neutral-400">
				The page you are looking for does not exist.
			</p>
			<Link
				href="/"
				className="text-sm font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
			>
				Back to dashboard →
			</Link>
		</div>
	);
}
