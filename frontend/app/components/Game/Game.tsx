"use client";

import { Chessboard } from "../Chessboard/Chessboard";
import { PositionInfo } from "../Chessboard/PositionInfo";
import { MoveHistory } from "../Chessboard/MoveHistory";
import { FenInput } from "../Chessboard/FenInput";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiRefresh, mdiSwapVertical, mdiUndo } from "@mdi/js";
import { Button } from "@/app/components/ui";
import { useChessGame } from "@/app/core/ChessGameContext";

export function ChessGame() {
	const { orientation, flipOrientation, undo, reset, history } = useChessGame();

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex w-full min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				<Chessboard
					orientation={orientation}
					showCoordinates
					mounted
					playerDetails={{
						white: { name: "White player", label: "White" },
						black: { name: "Black player", label: "Black" },
					}}
				/>
				<div className="flex flex-wrap items-center gap-2">
					<Button onClick={flipOrientation} size="sm">
						<Icon path={mdiSwapVertical} size="0.875rem" className="shrink-0" />
						Flip board
					</Button>
					<Button
						onClick={undo}
						size="sm"
						variant="secondary"
						disabled={history.length === 0}
					>
						<Icon path={mdiUndo} size="0.875rem" className="shrink-0" />
						Undo
					</Button>
					<Button
						onClick={reset}
						size="sm"
						variant="secondary"
						disabled={history.length === 0}
					>
						<Icon path={mdiRefresh} size="0.875rem" className="shrink-0" />
						New game
					</Button>
					<p className="ml-auto text-xs text-dim">
						Playing {orientation === "w" ? "white" : "black"}
					</p>
				</div>
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<PositionInfo />
				<MoveHistory />
				<FenInput />
			</div>
		</div>
	);
}

export default ChessGame;
