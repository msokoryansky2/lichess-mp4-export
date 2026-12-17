export type ShortAspect = 'vertical' | 'square' | 'landscape';
export type ShortThemeId = 'brown' | 'slate' | 'emerald' | 'walnut';
export type ShortPacingMode = 'speed' | 'fit';
export type MoveQuality = 'brilliant' | 'great' | 'interesting' | 'mistake' | 'blunder' | null;
export type AudioCueKind = 'move' | 'capture' | 'castle' | 'check' | 'end';

export type PieceCode =
  | 'wP'
  | 'wN'
  | 'wB'
  | 'wR'
  | 'wQ'
  | 'wK'
  | 'bP'
  | 'bN'
  | 'bB'
  | 'bR'
  | 'bQ'
  | 'bK';

export interface AspectSpec {
  id: ShortAspect;
  label: string;
  ratioLabel: string;
  subtitle: string;
  width: number;
  height: number;
}

export const ASPECT_SPECS: Record<ShortAspect, AspectSpec> = {
  vertical: {
    id: 'vertical',
    label: 'Short (9:16)',
    ratioLabel: '9:16',
    subtitle: 'Shorts · Reels · TikTok',
    width: 1080,
    height: 1920,
  },
  square: {
    id: 'square',
    label: 'Square (1:1)',
    ratioLabel: '1:1',
    subtitle: 'Discord · X · Feed',
    width: 1080,
    height: 1080,
  },
  landscape: {
    id: 'landscape',
    label: 'Wide (16:9)',
    ratioLabel: '16:9',
    subtitle: 'YouTube · Desktop',
    width: 1920,
    height: 1080,
  },
};

export interface BoardTheme {
  id: ShortThemeId;
  label: string;
  light: string;
  dark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  coordOnLight: string;
  coordOnDark: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
}

export const BOARD_THEMES: Record<ShortThemeId, BoardTheme> = {
  brown: {
    id: 'brown',
    label: 'Classic Wood',
    light: '#f0d9b5',
    dark: '#b58863',
    lastMoveLight: '#cdd16a',
    lastMoveDark: '#aaa23b',
    coordOnLight: '#966b47',
    coordOnDark: '#f0d9b5',
    bgTop: '#1a1815',
    bgBottom: '#11100e',
    accent: '#629924',
  },
  slate: {
    id: 'slate',
    label: 'Tournament Slate',
    light: '#dee3e6',
    dark: '#8ca2ad',
    lastMoveLight: '#c3d887',
    lastMoveDark: '#92b166',
    coordOnLight: '#5a727f',
    coordOnDark: '#e9eef1',
    bgTop: '#131920',
    bgBottom: '#0b0f14',
    accent: '#3692e7',
  },
  emerald: {
    id: 'emerald',
    label: 'Club Green',
    light: '#eeeed2',
    dark: '#769656',
    lastMoveLight: '#f6f669',
    lastMoveDark: '#baca2b',
    coordOnLight: '#5c7840',
    coordOnDark: '#eeeed2',
    bgTop: '#151b14',
    bgBottom: '#0d110c',
    accent: '#73b12c',
  },
  walnut: {
    id: 'walnut',
    label: 'Midnight Walnut',
    light: '#d8c5a8',
    dark: '#7a5a43',
    lastMoveLight: '#c8b45c',
    lastMoveDark: '#9d8938',
    coordOnLight: '#634632',
    coordOnDark: '#e2d2b9',
    bgTop: '#161311',
    bgBottom: '#0c0a09',
    accent: '#d89b28',
  },
};

export interface ShortConfig {
  aspect: ShortAspect;
  theme: ShortThemeId;
  orientation: 'white' | 'black';
  startPly: number;
  endPly: number;
  pacingMode: ShortPacingMode;
  /** Used when pacingMode === 'speed' (milliseconds per normal move). */
  msPerMove: number;
  /** Used when pacingMode === 'fit' (target total video duration in seconds). */
  targetDurationSec: number;
  dynamicPacing: boolean;
  showEvalBar: boolean;
  showSparkline: boolean;
  showMoveBadges: boolean;
  showClocks: boolean;
  showMaterial: boolean;
  showCoordinates: boolean;
  showHeader: boolean;
  showMoveNotation: boolean;
  showNotes: boolean;
  showResultCard: boolean;
  showVisualEffects: boolean;
  soundEnabled: boolean;
  fps: number;
  customTitle: string;
}

export interface PieceSlide {
  piece: PieceCode;
  from: string;
  to: string;
}

export interface TimelineStep {
  /** Index inside timeline.steps (0 = starting position before first animated move). */
  stepIndex: number;
  /** Original ply index in GameDetail.plies. */
  ply: number;
  fen: string;
  board: Record<string, PieceCode>;
  moveSan: string | null;
  moveUci: string | null;
  lastMove: [string, string] | null;
  slides: PieceSlide[];
  capturedSquare: string | null;
  capturedPiece: PieceCode | null;
  isCapture: boolean;
  isCastle: boolean;
  isPromotion: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  checkKingSquare: string | null;
  turnWhite: boolean;
  /** Eval bar percentage for White in [0, 100]. */
  evalPct: number;
  evalLabel: string;
  hasEval: boolean;
  moverWdlDelta: number | null;
  quality: MoveQuality;
  isTurningPoint: boolean;
  whiteClockSec: number | null;
  blackClockSec: number | null;
  /** Positive means White is ahead in material; negative means Black is ahead. */
  materialDiff: number;
  whiteCaptured: PieceCode[];
  blackCaptured: PieceCode[];
  noteText: string;
  /** Timestamp (ms) when this step begins (start of its move animation). */
  startMs: number;
  /** Duration (ms) spent on this step (animation + hold). */
  durationMs: number;
  /** Move piece slide duration (ms) at start of step. */
  animMs: number;
}

export interface AudioCue {
  timeMs: number;
  kind: AudioCueKind;
}

export interface ShortTimeline {
  steps: TimelineStep[];
  totalDurationMs: number;
  outroStartMs: number;
  outroDurationMs: number;
  hasAnyEval: boolean;
  hasAnyClock: boolean;
  hasAnyNote: boolean;
  audioCues: AudioCue[];
  whiteName: string;
  blackName: string;
  whiteElo: number | null;
  blackElo: number | null;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  result: string;
  resultHeadline: string;
  resultSubline: string;
  openingLabel: string;
  metaLabel: string;
  flowLabel: string | null;
  userColor: 'white' | 'black' | null;
}

export interface ShortFrameState {
  timeMs: number;
  stepIndex: number;
  step: TimelineStep;
  prevStep: TimelineStep;
  /** 0..1 eased piece slide progress for the current step's move. */
  slideProgress: number;
  /** Smoothly interpolated eval bar White share [0, 100]. */
  evalPct: number;
  /** 0..1 progress of outro result card reveal (0 until outroStartMs). */
  outroProgress: number;
  /** 0..1 progress across the full timeline. */
  overallProgress: number;
}
