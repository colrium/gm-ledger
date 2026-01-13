import { create } from 'zustand';

interface Opening {
  id: number;
  name: string;
  difficulty: number;
}

interface State {
  openings: Opening[];
  selected: Opening | null;
  setOpenings: (o: Opening[]) => void;
  setSelected: (o: Opening | null) => void;
}

export const useStore = create<State>((set) => ({
  openings: [
    { id: 1, name: 'Italian Game', difficulty: 1 },
    { id: 2, name: 'Sicilian Najdorf', difficulty: 4 }
  ],
  selected: null,
  setOpenings: (o) => set({ openings: o }),
  setSelected: (o) => set({ selected: o }),
}));
