"use client";

import { ChessProvider } from "@/app/core/ChessGameContext";
import { ChessGame } from "@/app/components/Game/Game";

export default function PlayPage() {
	return (
		<ChessProvider>
			<ChessGame />
		</ChessProvider>
	);
}
