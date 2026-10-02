"use client";

import { useRef, useState } from "react";
import { Chess } from "chess.js";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { Button } from "@/app/components/ui";

/** Paste or upload a PGN; SAN moves land in the analysis store. */
export function PgnImport() {
	const loadMoves = useAnalysisStore((s) => s.loadMoves);
	const [error, setError] = useState<string | null>(null);
	const fileRef = useRef<HTMLInputElement>(null);

	const loadPgn = (pgnText: string) => {
		try {
			const chess = new Chess();
			chess.loadPgn(pgnText.trim());
			const moves = chess.history();
			if (moves.length === 0) {
				setError("No moves found in PGN");
				return;
			}
			setError(null);
			loadMoves(moves);
		} catch (err) {
			setError(`Invalid PGN: ${(err as Error).message}`);
		}
	};

	const onPaste = () => {
		const textarea = document.getElementById(
			"pgn-input",
		) as HTMLTextAreaElement | null;
		if (textarea?.value) loadPgn(textarea.value);
	};

	const onFile = (file: File) => {
		const reader = new FileReader();
		reader.onload = () => loadPgn(String(reader.result ?? ""));
		reader.readAsText(file);
	};

	return (
		<div className="space-y-2">
			<textarea
				id="pgn-input"
				rows={4}
				placeholder='Paste PGN here, e.g. 1. e4 e5 2. Nf3 ...'
				className="w-full rounded border border-neutral-300 bg-white p-2 font-mono text-xs text-neutral-800 focus:border-[#81b64c] focus:outline-none dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-200"
			/>
			<div className="flex gap-2">
				<Button size="sm" onClick={onPaste}>
					Load PGN
				</Button>
				<Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
					Upload file
				</Button>
				<input
					ref={fileRef}
					type="file"
					accept=".pgn,text/plain"
					className="hidden"
					onChange={(e) => {
						const file = e.target.files?.[0];
						if (file) onFile(file);
						e.target.value = "";
					}}
				/>
			</div>
			{error && <p className="text-xs font-semibold text-red-600">{error}</p>}
		</div>
	);
}

export default PgnImport;
