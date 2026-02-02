import { File, Rank } from "./types";

export default class Square {
	readonly file: File;
	readonly rank: Rank;
	readonly notation: string;
	readonly color: "light" | "dark";
	readonly index: number;

	constructor(file: File, rank: Rank) {
		this.file = file;
		this.rank = rank;
		this.notation = `${file}${rank}`;

		const fileIndex = "abcdefgh".indexOf(file);
		this.index = (8 - rank) * 8 + fileIndex;
		this.color = (fileIndex + rank) % 2 === 0 ? "light" : "dark";
	}

	static fromNotation(notation: string): Square {
		const file = notation[0] as File;
		const rank = parseInt(notation[1]) as Rank;
		return new Square(file, rank);
	}

	static fromIndex(index: number): Square {
		const rank = (8 - Math.floor(index / 8)) as Rank;
		const file = "abcdefgh"[index % 8] as File;
		return new Square(file, rank);
	}

	equals(other: Square): boolean {
		return this.notation === other.notation;
	}

	distanceTo(other: Square): number {
		const fileDistance = Math.abs(
			"abcdefgh".indexOf(this.file) - "abcdefgh".indexOf(other.file),
		);
		const rankDistance = Math.abs(this.rank - other.rank);
		return Math.max(fileDistance, rankDistance);
	}
}
