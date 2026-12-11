"use client";

import { useRef, useState } from "react";
import { Chess } from "chess.js";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiTrayArrowUp } from "@mdi/js";
import { Button, Message, TextArea } from "@/app/components/ui";
import { useAnalysisStore } from "@/app/store/analysisStore";

/** Paste or upload a PGN; SAN moves land in the analysis store. */
export function PgnImport() {
	const loadMoves = useAnalysisStore((s) => s.loadMoves);
	const [error, setError] = useState<string | null>(null);
	const [loaded, setLoaded] = useState<number | null>(null);
	const fileRef = useRef<HTMLInputElement>(null);

	const loadPgn = (pgnText: string) => {
		try {
			const chess = new Chess();
			chess.loadPgn(pgnText.trim());
			const moves = chess.history();
			if (moves.length === 0) {
				setError("No moves found in that PGN. Check the move text and try again.");
				setLoaded(null);
				return;
			}
			setError(null);
			setLoaded(moves.length);
			loadMoves(moves);
		} catch (err) {
			setError(
				`Could not read that PGN: ${(err as Error).message}. Paste the movetext and try again.`,
			);
			setLoaded(null);
		}
	};

	return (
		<div className="flex flex-col gap-2">
			<TextArea
				id="pgn-input"
				rows={4}
				placeholder="Paste PGN movetext, e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6"
				onChange={(e) => {
					const value = e.target.value;
					if (value.trim()) loadPgn(value);
				}}
				aria-label="PGN movetext"
			/>
			<div className="flex flex-wrap items-center gap-2">
				<Button
					size="sm"
					onClick={() => {
						const textarea = document.getElementById(
							"pgn-input",
						) as HTMLTextAreaElement | null;
						if (textarea?.value.trim()) loadPgn(textarea.value);
						else setError("Paste movetext first, then load it.");
					}}
				>
					Load moves
				</Button>
				<Button
					size="sm"
					variant="ghost"
					onClick={() => fileRef.current?.click()}
				>
					<Icon
						path={mdiTrayArrowUp}
						size="0.875rem"
						className="shrink-0"
					/>
					Upload .pgn
				</Button>
				<input
					ref={fileRef}
					type="file"
					accept=".pgn,text/plain"
					className="hidden"
					onChange={(e) => {
						const file = e.target.files?.[0];
						if (file) {
							const reader = new FileReader();
							reader.onload = () => loadPgn(String(reader.result ?? ""));
							reader.readAsText(file);
						}
						e.target.value = "";
					}}
				/>
				{loaded !== null && (
					<span className="ml-auto text-xs text-best">
						{loaded} plies loaded
					</span>
				)}
			</div>
			{error && <Message kind="err">{error}</Message>}
		</div>
	);
}

export default PgnImport;
