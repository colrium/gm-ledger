import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import { LedgerRule } from "@/app/components/ui/LedgerRule";

/**
 * The auth pages sit outside the app shell: no nav rail, no links into the
 * product. They are the only pages a signed-out visitor can read.
 *
 * Split layout (DESIGN.md, M62): a quiet real position on the Mount beside
 * the form plate. The position is decorative only: no claims, no
 * testimonials, no fake numbers. Mobile shows the form only.
 */
const DECORATIVE_FEN =
	"r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";

export default function AuthLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<div className="flex min-h-dvh flex-col bg-canvas">
			<header className="shrink-0 px-5 pt-3">
				<span className="flex items-baseline gap-2">
					<span className="text-[15px] font-semibold tracking-tight text-ink">
						GM
					</span>
					<span className="text-[11px] text-dim">Ledger</span>
				</span>
				<LedgerRule animate={false} className="mt-3" />
			</header>
			<main className="grid flex-1 items-center gap-10 px-4 py-10 lg:grid-cols-2 lg:px-10">
				<div className="mx-auto hidden w-full max-w-[560px] lg:block" aria-hidden="true">
					<Chessboard
						position={DECORATIVE_FEN}
						orientation="w"
						showCoordinates
						mounted
						disabled
					/>
				</div>
				<div className="mx-auto w-full max-w-sm">{children}</div>
			</main>
		</div>
	);
}
