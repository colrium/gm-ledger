import Link from "next/link";

export default function NotFound() {
	return (
		<div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center gap-4 px-4">
			<h1 className="text-xl font-semibold tracking-tight text-ink">
				That page does not exist
			</h1>
			<p className="max-w-[60ch] text-sm text-muted">
				The link may be from an older version of GML. Everything lives on the
				dashboard, the workspace and your library.
			</p>
			<Link
				href="/"
				className="text-sm font-medium text-accent hover:underline"
			>
				Back to dashboard
			</Link>
		</div>
	);
}
