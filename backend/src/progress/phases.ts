/** Game phases used by the progress report and the dashboard panels. */
export type GamePhase = 'opening' | 'middlegame' | 'endgame';

/** Ply ranges per phase (opening <20, middlegame 20–59, endgame 60+). */
export function phaseOfPly(ply: number): GamePhase {
  if (ply < 20) return 'opening';
  if (ply < 60) return 'middlegame';
  return 'endgame';
}
