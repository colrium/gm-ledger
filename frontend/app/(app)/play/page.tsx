"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ChessProvider } from "@/app/core/ChessGameContext";
import { ChessGame } from "@/app/components/Game/Game";
import { BotGame } from "@/app/components/Game/BotGame";
import { PlayModeSwitcher } from "@/app/components/Game/PlayModeSwitcher";

function PlayInner() {
	// `?mode=bot` is the bot mode; anything else is the hotseat board.
	const mode = useSearchParams().get("mode") === "bot" ? "bot" : "two";

	return (
		<div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6">
			<h1 className="sr-only">Play</h1>
			<div className="flex flex-col gap-4">
				<PlayModeSwitcher mode={mode} />
				{/* Keyed so switching mode starts from a clean chess.js instance
				    instead of carrying the other mode's game across. */}
				<ChessProvider key={mode}>
					{mode === "bot" ? <BotGame /> : <ChessGame />}
				</ChessProvider>
			</div>
		</div>
	);
}

export default function PlayPage() {
	return (
		<Suspense fallback={<div className="h-96" />}>
			<PlayInner />
		</Suspense>
	);
}
