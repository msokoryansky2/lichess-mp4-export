import { Chess } from 'chess.js';
import { evalToBarPercent, formatScore } from '../evalScale';
import type { GameDetail, GamePly } from '../../types/chess';
import type {
  AudioCue,
  AudioCueKind,
  MoveQuality,
  PieceCode,
  PieceSlide,
  ShortConfig,
  ShortFrameState,
  ShortTimeline,
  TimelineStep,
} from './types';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

const FEN_TO_CODE: Record<string, PieceCode> = {
  P: 'wP',
  N: 'wN',
  B: 'wB',
  R: 'wR',
  Q: 'wQ',
  K: 'wK',
  p: 'bP',
  n: 'bN',
  b: 'bB',
  r: 'bR',
  q: 'bQ',
  k: 'bK',
};

const PIECE_VALUES: Record<string, number> = {
  P: 1,
  N: 3,
  B: 3,
  R: 5,
  Q: 9,
  K: 0,
};

const START_COUNTS: Record<'Q' | 'R' | 'B' | 'N' | 'P', number> = {
  Q: 1,
  R: 2,
  B: 2,
  N: 2,
  P: 8,
};

export function parseFenBoard(fen: string): Record<string, PieceCode> {
  const board: Record<string, PieceCode> = {};
  const placement = (fen || '').split(' ')[0] || '';
  const ranks = placement.split('/');
  for (let rIdx = 0; rIdx < 8 && rIdx < ranks.length; rIdx++) {
    const rankNum = 8 - rIdx;
    let fileIdx = 0;
    for (const ch of ranks[rIdx]) {
      if (ch >= '1' && ch <= '8') {
        fileIdx += Number(ch);
      } else {
        const code = FEN_TO_CODE[ch];
        if (code && fileIdx < 8) {
          board[`${FILES[fileIdx]}${rankNum}`] = code;
        }
        fileIdx += 1;
      }
    }
  }
  return board;
}

export function computeMaterial(board: Record<string, PieceCode>): {
  materialDiff: number;
  whiteCaptured: PieceCode[];
  blackCaptured: PieceCode[];
} {
  const counts: Record<string, number> = {
    wQ: 0,
    wR: 0,
    wB: 0,
    wN: 0,
    wP: 0,
    bQ: 0,
    bR: 0,
    bB: 0,
    bN: 0,
    bP: 0,
  };
  let whitePts = 0;
  let blackPts = 0;
  for (const code of Object.values(board)) {
    if (code in counts) counts[code] += 1;
    const val = PIECE_VALUES[code[1]] || 0;
    if (code[0] === 'w') whitePts += val;
    else blackPts += val;
  }

  // Pieces captured BY White (missing Black pieces) and BY Black (missing White pieces)
  const order: ('Q' | 'R' | 'B' | 'N' | 'P')[] = ['Q', 'R', 'B', 'N', 'P'];
  const whiteCaptured: PieceCode[] = [];
  const blackCaptured: PieceCode[] = [];
  for (const t of order) {
    const missingBlack = Math.max(0, START_COUNTS[t] - counts[`b${t}`]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(`b${t}` as PieceCode);
    const missingWhite = Math.max(0, START_COUNTS[t] - counts[`w${t}`]);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(`w${t}` as PieceCode);
  }

  return {
    materialDiff: whitePts - blackPts,
    whiteCaptured,
    blackCaptured,
  };
}

function findKingSquare(board: Record<string, PieceCode>, color: 'w' | 'b'): string | null {
  const target: PieceCode = color === 'w' ? 'wK' : 'bK';
  for (const [sq, code] of Object.entries(board)) {
    if (code === target) return sq;
  }
  return null;
}

function detectCheckStatus(fen: string, san: string | null): { isCheck: boolean; isCheckmate: boolean } {
  if (san) {
    if (san.endsWith('#')) return { isCheck: true, isCheckmate: true };
    if (san.endsWith('+')) return { isCheck: true, isCheckmate: false };
  }
  try {
    const chess = new Chess(fen);
    return { isCheck: chess.inCheck(), isCheckmate: chess.isCheckmate() };
  } catch {
    return { isCheck: false, isCheckmate: false };
  }
}

function classifyMoveQuality(plyObj: GamePly, isCheckmate: boolean): MoveQuality {
  if (isCheckmate) return null; // Checkmate renders its own `#` badge
  if (plyObj.move_quality !== undefined) {
    return plyObj.move_quality;
  }
  const delta = plyObj.mover_wdl_delta;
  if (delta === null || delta === undefined) return null;
  if (delta <= -0.2) return 'blunder';
  if (delta <= -0.1) return 'mistake';
  return null;
}

function computeStepMotion(
  prevBoard: Record<string, PieceCode>,
  currBoard: Record<string, PieceCode>,
  moveUci: string | null,
  moveSan: string | null,
): {
  slides: PieceSlide[];
  capturedSquare: string | null;
  capturedPiece: PieceCode | null;
  isCapture: boolean;
  isCastle: boolean;
} {
  if (!moveUci || moveUci.length < 4) {
    return { slides: [], capturedSquare: null, capturedPiece: null, isCapture: false, isCastle: false };
  }
  const from = moveUci.slice(0, 2);
  const to = moveUci.slice(2, 4);
  const movedPiece = currBoard[to] || prevBoard[from];
  if (!movedPiece) {
    return { slides: [], capturedSquare: null, capturedPiece: null, isCapture: false, isCastle: false };
  }

  const slides: PieceSlide[] = [{ piece: movedPiece, from, to }];

  // Castling detection
  const isKingMove = prevBoard[from] === 'wK' || prevBoard[from] === 'bK';
  let isCastle = false;
  if (isKingMove && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    isCastle = true;
    const rank = from[1];
    const rookFrom = to[0] === 'g' ? `h${rank}` : `a${rank}`;
    const rookTo = to[0] === 'g' ? `f${rank}` : `d${rank}`;
    const rookPiece = currBoard[rookTo] || prevBoard[rookFrom];
    if (rookPiece) {
      slides.push({ piece: rookPiece, from: rookFrom, to: rookTo });
    }
  }

  // Capture detection (including en passant)
  let capturedSquare: string | null = null;
  let capturedPiece: PieceCode | null = null;
  if (prevBoard[to] && prevBoard[to][0] !== movedPiece[0]) {
    capturedSquare = to;
    capturedPiece = prevBoard[to];
  } else if (
    (prevBoard[from] === 'wP' || prevBoard[from] === 'bP') &&
    from[0] !== to[0] &&
    !prevBoard[to]
  ) {
    // En passant
    const epSq = `${to[0]}${from[1]}`;
    if (prevBoard[epSq]) {
      capturedSquare = epSq;
      capturedPiece = prevBoard[epSq];
    }
  }

  const isCapture = Boolean(capturedPiece) || Boolean(moveSan && moveSan.includes('x'));
  return { slides, capturedSquare, capturedPiece, isCapture, isCastle };
}

function formatShortTimeControl(tc: string | null | undefined, speed: string): string {
  const raw = (tc || '').trim();
  if (raw && raw !== '-' && raw !== '?') {
    const parts = raw.split('+');
    const baseSec = Number(parts[0]);
    const incSec = parts.length > 1 ? Number(parts[1]) : 0;
    if (Number.isFinite(baseSec) && baseSec > 0) {
      const baseStr =
        baseSec === 15
          ? '¼'
          : baseSec === 30
            ? '½'
            : baseSec === 45
              ? '¾'
              : baseSec % 60 === 0
                ? String(baseSec / 60)
                : baseSec < 60
                  ? `${baseSec}s`
                  : (baseSec / 60).toFixed(1).replace(/\.0$/, '');
      const inc = Number.isFinite(incSec) ? incSec : 0;
      return `${baseStr}+${inc}`;
    }
  }
  if (!speed) return '';
  if (speed === 'otb_classical') return 'OTB';
  return speed[0].toUpperCase() + speed.slice(1);
}

function formatResultStrings(game: GameDetail): { headline: string; subline: string } {
  const r = (game.result || '').trim();
  const white = game.white_name || 'White';
  const black = game.black_name || 'Black';
  const lastPly = game.plies[game.plies.length - 1];
  const isMate = Boolean(lastPly?.move_san?.endsWith('#'));
  const flow = game.analysis_stats?.flow;

  let headline = r || 'Game Over';
  if (r === '1-0') headline = isMate ? '1–0 · Checkmate' : `1–0 · ${white} Wins`;
  else if (r === '0-1') headline = isMate ? '0–1 · Checkmate' : `0–1 · ${black} Wins`;
  else if (r === '1/2-1/2' || r === '½-½') headline = '½–½ · Draw';

  const parts: string[] = [];
  if (flow?.label) parts.push(flow.label);
  const wAcc = game.analysis_stats?.white?.accuracy;
  const bAcc = game.analysis_stats?.black?.accuracy;
  if (wAcc !== null && wAcc !== undefined && bAcc !== null && bAcc !== undefined) {
    parts.push(`Accuracy ${wAcc.toFixed(0)}% vs ${bAcc.toFixed(0)}%`);
  }
  return { headline, subline: parts.join(' · ') };
}

export function getTurningPointRange(game: GameDetail): { startPly: number; endPly: number } | null {
  const maxPly = Math.max(0, game.plies.length - 1);
  const tp = game.analysis_stats?.flow?.turning_ply;
  if (!tp || tp <= 0 || maxPly < 4) return null;
  const startPly = Math.max(0, tp - 8);
  const endPly = Math.min(maxPly, Math.max(tp + 12, maxPly - tp <= 16 ? maxPly : tp + 14));
  return { startPly, endPly };
}

const LEGACY_SHORT_OVERLAY_PREFS_KEY = 'chess_shorts_overlays_v1';
const SHORT_OVERLAY_PREFS_KEY = 'chess_shorts_overlays_v2';

export interface SavedShortOverlayPrefs {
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
}

type SimpleStorage = Pick<Storage, 'getItem' | 'setItem'>;

function getDefaultStorage(): SimpleStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
      return window.localStorage;
    }
  } catch {
    // ignore
  }
  return null;
}

export function loadSavedShortOverlayPrefs(
  storage: SimpleStorage | null = getDefaultStorage(),
): Partial<SavedShortOverlayPrefs> | null {
  try {
    if (!storage) return null;
    const rawV2 = storage.getItem(SHORT_OVERLAY_PREFS_KEY);
    const isLegacy = !rawV2;
    const raw = rawV2 ?? storage.getItem(LEGACY_SHORT_OVERLAY_PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const keys: (keyof SavedShortOverlayPrefs)[] = [
      'showEvalBar',
      'showSparkline',
      'showMoveBadges',
      'showClocks',
      'showMaterial',
      'showCoordinates',
      'showHeader',
      'showMoveNotation',
      'showNotes',
      'showResultCard',
      ...(isLegacy ? [] : (['showVisualEffects', 'soundEnabled'] as const)),
    ];
    const out: Partial<SavedShortOverlayPrefs> = {};
    for (const k of keys) {
      if (typeof parsed[k] === 'boolean') {
        out[k] = parsed[k];
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function saveShortOverlayPrefs(
  config: ShortConfig,
  availability: { hasAnyEval: boolean; hasAnyClock: boolean; hasAnyNote: boolean },
  storage: SimpleStorage | null = getDefaultStorage(),
) {
  try {
    if (!storage) return;
    const prev = loadSavedShortOverlayPrefs(storage) || {};
    const next: Partial<SavedShortOverlayPrefs> = {
      ...prev,
      showMaterial: config.showMaterial,
      showCoordinates: config.showCoordinates,
      showHeader: config.showHeader,
      showMoveNotation: config.showMoveNotation,
      showResultCard: config.showResultCard,
      showVisualEffects: config.showVisualEffects,
      soundEnabled: config.soundEnabled,
    };
    if (availability.hasAnyEval) {
      next.showEvalBar = config.showEvalBar;
      next.showSparkline = config.showSparkline;
      next.showMoveBadges = config.showMoveBadges;
    }
    if (availability.hasAnyClock) {
      next.showClocks = config.showClocks;
    }
    if (availability.hasAnyNote) {
      next.showNotes = config.showNotes;
    }
    storage.setItem(SHORT_OVERLAY_PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function createDefaultShortConfig(
  game: GameDetail,
  initialOrientation: 'white' | 'black',
  savedOverlays?: Partial<SavedShortOverlayPrefs> | null,
): ShortConfig {
  const maxPly = Math.max(0, game.plies.length - 1);
  const hasEval = game.plies.some((p) => Boolean(p.eval?.lines?.length));
  const hasNotes = game.plies.some((p) => Boolean((p.user_note || p.comment || '').trim()));
  // If game is long (> 50 plies), default to Fit ~35s so it's Shorts-ready out of the box!
  const useFit = maxPly > 46;
  const saved = savedOverlays === undefined ? loadSavedShortOverlayPrefs() : savedOverlays;
  return {
    aspect: 'square',
    theme: 'brown',
    orientation: initialOrientation,
    startPly: 0,
    endPly: maxPly,
    pacingMode: useFit ? 'fit' : 'speed',
    msPerMove: 650,
    targetDurationSec: maxPly > 90 ? 45 : 30,
    dynamicPacing: true,
    showEvalBar: saved?.showEvalBar ?? hasEval,
    showSparkline: saved?.showSparkline ?? hasEval,
    showMoveBadges: saved?.showMoveBadges ?? hasEval,
    showClocks: saved?.showClocks ?? Boolean(game.has_clocks),
    showMaterial: saved?.showMaterial ?? true,
    showCoordinates: saved?.showCoordinates ?? true,
    showHeader: saved?.showHeader ?? false,
    showMoveNotation: saved?.showMoveNotation ?? false,
    showNotes: saved?.showNotes ?? (hasNotes && maxPly <= 80),
    showResultCard: saved?.showResultCard ?? true,
    showVisualEffects: saved?.showVisualEffects ?? false,
    soundEnabled: saved?.soundEnabled ?? false,
    fps: 30,
    customTitle: '',
  };
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

export function buildShortTimeline(game: GameDetail, config: ShortConfig): ShortTimeline {
  const allPlies = game.plies;
  const maxPly = Math.max(0, allPlies.length - 1);
  const startPly = Math.max(0, Math.min(maxPly, Math.floor(config.startPly)));
  const endPly = Math.max(startPly, Math.min(maxPly, Math.floor(config.endPly)));

  const turningPly = game.analysis_stats?.flow?.turning_ply ?? -1;

  // Build clock lookup for every ply in the game
  const whiteClocks: (number | null)[] = new Array(allPlies.length).fill(null);
  const blackClocks: (number | null)[] = new Array(allPlies.length).fill(null);
  let lastW: number | null = null;
  let lastB: number | null = null;
  for (let i = 0; i < allPlies.length; i++) {
    const p = allPlies[i];
    if (p.ply > 0 && p.clock_sec !== null && p.clock_sec !== undefined) {
      if (p.ply % 2 === 1) lastW = p.clock_sec;
      else lastB = p.clock_sec;
    }
    whiteClocks[i] = lastW;
    blackClocks[i] = lastB;
  }

  let hasAnyEval = false;
  let hasAnyClock = Boolean(game.has_clocks);
  let hasAnyNote = false;
  let lastKnownEvalPct = 50;
  let lastKnownEvalLabel = '0.0';

  // Seed lastKnownEval from plies before startPly if available
  for (let i = 0; i <= startPly && i < allPlies.length; i++) {
    const p = allPlies[i];
    const line = p.eval?.lines?.[0] || null;
    if (line || p.white_expected_score !== null) {
      const turnW = p.ply % 2 === 0;
      lastKnownEvalPct = evalToBarPercent(line, turnW, p.white_expected_score);
      lastKnownEvalLabel = formatScore(line, turnW);
      if (line) hasAnyEval = true;
    }
  }

  const rawSteps: Omit<TimelineStep, 'startMs' | 'durationMs' | 'animMs'>[] = [];

  for (let idx = startPly; idx <= endPly; idx++) {
    const p = allPlies[idx];
    const stepIndex = idx - startPly;
    const board = parseFenBoard(p.fen);
    const prevBoard = idx > 0 ? parseFenBoard(allPlies[idx - 1].fen) : board;
    const turnWhite = p.ply % 2 === 0;
    const { isCheck, isCheckmate } = detectCheckStatus(p.fen, p.move_san);
    const checkKingSquare = isCheck ? findKingSquare(board, turnWhite ? 'w' : 'b') : null;

    const motion =
      stepIndex === 0
        ? { slides: [], capturedSquare: null, capturedPiece: null, isCapture: false, isCastle: false }
        : computeStepMotion(prevBoard, board, p.move_uci, p.move_san);

    const lastMove: [string, string] | null =
      p.move_uci && p.move_uci.length >= 4 ? [p.move_uci.slice(0, 2), p.move_uci.slice(2, 4)] : null;

    const topLine = p.eval?.lines?.[0] || null;
    const stepHasEval = Boolean(topLine) || p.white_expected_score !== null;
    if (stepHasEval) {
      hasAnyEval = true;
      lastKnownEvalPct = evalToBarPercent(topLine, turnWhite, p.white_expected_score);
      lastKnownEvalLabel = topLine ? formatScore(topLine, turnWhite) : lastKnownEvalLabel;
    }

    const mat = computeMaterial(board);
    const noteText = (p.user_note || p.comment || '').trim();
    if (noteText) hasAnyNote = true;
    if (whiteClocks[idx] !== null || blackClocks[idx] !== null) hasAnyClock = true;

    rawSteps.push({
      stepIndex,
      ply: p.ply,
      fen: p.fen,
      board,
      moveSan: p.move_san,
      moveUci: p.move_uci,
      lastMove,
      slides: motion.slides,
      capturedSquare: motion.capturedSquare,
      capturedPiece: motion.capturedPiece,
      isCapture: motion.isCapture,
      isCastle: motion.isCastle,
      isPromotion:
        stepIndex > 0 &&
        (Boolean(p.move_uci && p.move_uci.length >= 5) || Boolean(p.move_san && p.move_san.includes('='))),
      isCheck,
      isCheckmate,
      checkKingSquare,
      turnWhite,
      evalPct: lastKnownEvalPct,
      evalLabel: lastKnownEvalLabel,
      hasEval: stepHasEval,
      moverWdlDelta: p.mover_wdl_delta,
      quality: stepIndex === 0 ? null : classifyMoveQuality(p, isCheckmate),
      isTurningPoint: p.ply === turningPly && turningPly > 0,
      whiteClockSec: whiteClocks[idx],
      blackClockSec: blackClocks[idx],
      materialDiff: mat.materialDiff,
      whiteCaptured: mat.whiteCaptured,
      blackCaptured: mat.blackCaptured,
      noteText,
    });
  }

  // Compute durations
  const introHoldMs = 750;
  const outroDurationMs = config.showResultCard ? 2000 : 1500;
  const moveCount = Math.max(0, rawSteps.length - 1);

  // Relative weights for each move step (stepIndex >= 1)
  const weights: number[] = rawSteps.map((st, i) => {
    if (i === 0) return 0;
    if (!config.dynamicPacing) return 1;
    let w = 1.0;
    if (st.isCapture) w += 0.14;
    if (st.isCheck) w += 0.24;
    if (st.quality === 'brilliant') w += 0.5;
    else if (st.quality === 'blunder') w += 0.35;
    else if (st.quality === 'great') w += 0.3;
    else if (st.quality === 'interesting') w += 0.22;
    else if (st.quality === 'mistake') w += 0.18;
    if (st.isTurningPoint) w += 0.45;
    if (st.isCheckmate) w += 0.55;
    if (config.showNotes && st.noteText) w += 1.35;
    return w;
  });

  const weightSum = weights.reduce((a, b) => a + b, 0);
  const clampedBaseSpeed = Math.max(160, Math.min(2500, config.msPerMove));
  let baseUnitMs = clampedBaseSpeed;

  if (config.pacingMode === 'fit' && moveCount > 0 && weightSum > 0) {
    const targetTotalMs = Math.max(5000, Math.min(180000, config.targetDurationSec * 1000));
    const budgetForMoves = Math.max(moveCount * 150, targetTotalMs - introHoldMs - outroDurationMs);
    baseUnitMs = budgetForMoves / weightSum;
  }

  let cursorMs = 0;
  const steps: TimelineStep[] = [];
  const audioCues: AudioCue[] = [];

  for (let i = 0; i < rawSteps.length; i++) {
    const st = rawSteps[i];
    const isLast = i === rawSteps.length - 1;
    let durationMs: number;
    let animMs: number;

    if (i === 0) {
      durationMs = introHoldMs;
      animMs = 0;
    } else {
      const moveDur = Math.max(150, Math.round(baseUnitMs * weights[i]));
      animMs = Math.max(90, Math.min(220, Math.round(moveDur * 0.36)));
      durationMs = moveDur + (isLast ? outroDurationMs : 0);

      let kind: AudioCueKind = 'move';
      if (st.isCheck) kind = 'check';
      else if (st.isCastle) kind = 'castle';
      else if (st.isCapture) kind = 'capture';
      // Trigger sound right as piece lands (~75% through slide)
      audioCues.push({ timeMs: cursorMs + Math.round(animMs * 0.72), kind });
    }

    steps.push({
      ...st,
      startMs: cursorMs,
      durationMs,
      animMs,
    });
    cursorMs += durationMs;
  }

  const totalDurationMs = Math.max(introHoldMs + outroDurationMs, cursorMs);
  const outroStartMs = Math.max(0, totalDurationMs - outroDurationMs);
  if (config.showResultCard && moveCount > 0) {
    audioCues.push({ timeMs: outroStartMs + 80, kind: 'end' });
  }

  const { headline, subline } = formatResultStrings(game);
  const tcLabel = formatShortTimeControl(game.time_control, game.speed);
  const datePart = game.played_at ? game.played_at.slice(0, 10) : '';
  const metaParts = [tcLabel, datePart].filter(Boolean);

  const openingLabel =
    [game.eco, game.opening_name].filter(Boolean).join(' · ') || game.event || 'Chess Game';

  return {
    steps,
    totalDurationMs,
    outroStartMs,
    outroDurationMs,
    hasAnyEval,
    hasAnyClock,
    hasAnyNote,
    audioCues,
    whiteName: game.white_name || 'White',
    blackName: game.black_name || 'Black',
    whiteElo: game.white_elo,
    blackElo: game.black_elo,
    whiteAccuracy: game.analysis_stats?.white?.accuracy ?? null,
    blackAccuracy: game.analysis_stats?.black?.accuracy ?? null,
    result: game.result || '*',
    resultHeadline: headline,
    resultSubline: subline,
    openingLabel,
    metaLabel: metaParts.join(' · '),
    flowLabel: game.analysis_stats?.flow?.label || null,
    userColor: game.user_color,
  };
}

export function sampleTimeline(timeline: ShortTimeline, rawTimeMs: number): ShortFrameState {
  const timeMs = Math.max(0, Math.min(timeline.totalDurationMs, rawTimeMs));
  const { steps } = timeline;

  // Binary search for step containing timeMs
  let lo = 0;
  let hi = steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (steps[mid].startMs <= timeMs) lo = mid;
    else hi = mid - 1;
  }
  const stepIndex = lo;
  const step = steps[stepIndex];
  const prevStep = steps[Math.max(0, stepIndex - 1)];
  const localMs = Math.max(0, timeMs - step.startMs);

  const slideLinear = step.animMs > 0 ? Math.min(1, localMs / step.animMs) : 1;
  const slideProgress = easeOutCubic(slideLinear);

  // Smoothly animate eval bar over 240ms
  const evalAnimMs = Math.max(step.animMs, 240);
  const evalT = stepIndex === 0 ? 1 : easeInOutCubic(Math.min(1, localMs / evalAnimMs));
  const evalPct = prevStep.evalPct + (step.evalPct - prevStep.evalPct) * evalT;

  const outroProgress =
    timeline.outroDurationMs > 0 && timeMs >= timeline.outroStartMs
      ? easeOutCubic(Math.min(1, (timeMs - timeline.outroStartMs) / 480))
      : 0;

  return {
    timeMs,
    stepIndex,
    step,
    prevStep,
    slideProgress,
    evalPct,
    outroProgress,
    overallProgress: timeline.totalDurationMs > 0 ? timeMs / timeline.totalDurationMs : 0,
  };
}
