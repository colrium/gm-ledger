"use client";

import { ChessProvider } from "@/app/core/ChessGameContext";
import { ChessGame } from "@/app/components/Game/Game";

export default function Home() {
	return (
		<main className="min-h-screen min-w-screen flex flex-col items-center justify-center">
			<div className="text-center mb-4">
				<h1 className="text-4xl font-bold mb-8">GML — Grand Master Ledger</h1>
				<p className="text-lg text-gray-600">
					Chess analysis &amp; coaching platform
				</p>
			</div>
			<ChessProvider>
				<ChessGame />
			</ChessProvider>
		</main>
	);
}
