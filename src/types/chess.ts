export type MoveQuality = 'brilliant' | 'great' | 'interesting' | 'mistake' | 'blunder' | null;

export interface EvalLine {
  rank: number;
  uci: string;
  san: string;
  cp: number | null;
  mate: number | null;
  expected_score: number;
}

export interface PositionEval {
  lines: EvalLine[];
}

export interface GamePly {
  ply: number;
  fen: string;
  move_uci: string | null;
  move_san: string | null;
  clock_sec: number | null;
  comment: string;
  user_note: string;
  eval: PositionEval | null;
  white_expected_score: number | null;
  mover_wdl_delta: number | null;
  move_quality?: MoveQuality;
}

export interface GameDetail {
  id: string;
  white_name: string;
  black_name: string;
  white_elo: number | null;
  black_elo: number | null;
  result: string;
  time_control: string;
  speed: string;
  event: string;
  site: string;
  played_at: string | null;
  eco: string;
  opening_name: string;
  user_color: 'white' | 'black' | null;
  has_clocks: number;
  ply_count: number;
  analysis_stats?: {
    white?: { accuracy: number | null };
    black?: { accuracy: number | null };
    flow?: { label?: string; turning_ply?: number } | null;
  } | null;
  plies: GamePly[];
}

export interface LichessUserGameItem {
  id: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  speed: string;
  timeControl: string;
  opening: string;
  playedAt: string | null;
  hasEval: boolean;
  userColor: 'white' | 'black' | null;
  pgn: string;
}
