"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ChessProvider } from "@/app/core/ChessGameContext";
import { ChessGame } from "@/app/components/Game/Game";
import { BotGame } from "@/app/components/Game/BotGame";
import { PlayModeSwitcher } from "@/app/components/Game/PlayModeSwitcher";

function PlayInner() {
	// `?mode=bot` and `?mode=coach` are the bot modes; anything else is the
	// hotseat board. Coach mode is the bot game with commentary on.
	const requested = useSearchParams().get("mode");
	const mode =
		requested === "bot" ? "bot" : requested === "coach" ? "coach" : "two";

	return (
		<div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6">
			<h1 className="sr-only">Play</h1>
			<div className="flex flex-col gap-4">
				<PlayModeSwitcher mode={mode} />
				{/* Keyed so switching mode starts from a clean chess.js instance
				    instead of carrying the other mode's game across. */}
				<ChessProvider key={mode}>
					{mode === "two" ? (
						<ChessGame />
					) : (
						<BotGame withCoach={mode === "coach"} />
					)}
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
