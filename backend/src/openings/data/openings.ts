export const openings = [
  {
    id: 1,
    name: "Italian Game",
    eco: "C50",
    moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "Nf6"],
    difficulty: 1,
    category: "e4",
    metadata: {
      explanations: {
        0: "Control center with king pawn",
        2: "Develop knight attacking e5",
        4: "Italian Game: target f7 weakness",
        6: "Quiet Giuoco Piano setup"
      }
    }
  },
  {
    id: 2,
    name: "Sicilian Najdorf",
    eco: "B90",
    moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"],
    difficulty: 4,
    category: "sicilian",
    metadata: {
      explanations: {
        1: "Sicilian: fight for advantage asymmetrically",
        9: "Najdorf: flexible and aggressive"
      }
    }
  }
];
