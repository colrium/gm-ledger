import type { PieceColor, PieceType } from "@/app/core/types";

interface PromotionDialogProps {
	color: PieceColor;
	onSelect: (promotion: string) => void;
	onCancel: () => void;
}

const PROMOTION_CHOICES: { piece: PieceType; icon: string }[] = [
	{ piece: "q", icon: "icon-queen" },
	{ piece: "r", icon: "icon-rook" },
	{ piece: "b", icon: "icon-bishop" },
	{ piece: "n", icon: "icon-knight" },
];

export function PromotionDialog({
	color,
	onSelect,
	onCancel,
}: PromotionDialogProps) {
	return (
		<div className="promotion-overlay" onClick={onCancel}>
			<div
				className="promotion-dialog"
				onClick={(e) => e.stopPropagation()}
				role="dialog"
				aria-label="Choose promotion piece"
			>
				{PROMOTION_CHOICES.map(({ piece, icon }) => (
					<button
						key={piece}
						type="button"
						className={`promotion-piece piece-${
							color === "w" ? "white" : "black"
						}`}
						onClick={() => onSelect(piece)}
						aria-label={`Promote to ${piece}`}
					>
						<span className={`piece-symbol piece-icon ${icon}`} />
					</button>
				))}
			</div>
		</div>
	);
}

export default PromotionDialog;
