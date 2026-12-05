/**
 * The auth pages sit outside the app shell: no nav rail, no board, no links
 * into the product. They are the only pages a signed-out visitor can read.
 */
export default function AuthLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<div className="flex min-h-dvh flex-col bg-canvas">
			<header className="flex h-14 shrink-0 items-center border-b border-seam bg-panel px-5">
				<span className="flex items-baseline gap-2">
					<span className="text-[15px] font-semibold tracking-tight text-ink">
						GM
					</span>
					<span className="text-[11px] text-dim">Ledger</span>
				</span>
			</header>
			<main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
				<div className="w-full max-w-sm">{children}</div>
			</main>
		</div>
	);
}
