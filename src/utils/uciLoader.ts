import { Chess } from 'chess.js';
import type { GameDetail, GamePly } from '../types/chess';

export interface UciParseOptions {
  id?: string;
  whiteName?: string;
  blackName?: string;
  result?: string;
  userColor?: 'white' | 'black' | null;
}

const UCI_TOKEN_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i;

interface ExtractedUciPayload {
  moves: string[];
  startFen: string | null;
  whiteName: string | null;
  blackName: string | null;
  result: string | null;
  userColor: 'white' | 'black' | null;
  site: string;
  event: string;
}

function outcomeToResult(outcome: unknown): string | null {
  if (typeof outcome !== 'string') return null;
  const o = outcome.trim().toLowerCase();
  if (o === 'white' || o === '1-0') return '1-0';
  if (o === 'black' || o === '0-1') return '0-1';
  if (o === 'draw' || o === '1/2-1/2' || o === '½-½') return '1/2-1/2';
  return null;
}

function tryExtractJsonPayload(trimmed: string): ExtractedUciPayload | null {
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const moves = parsed
        .filter((x): x is string => typeof x === 'string')
        .map((s) => s.trim())
        .filter((s) => UCI_TOKEN_RE.test(s));
      if (moves.length === 0) return null;
      return {
        moves,
        startFen: null,
        whiteName: null,
        blackName: null,
        result: null,
        userColor: null,
        site: '',
        event: '',
      };
    }

    if (parsed && typeof parsed === 'object') {
      const obj = (parsed.match && typeof parsed.match === 'object' ? parsed.match : parsed) as Record<
        string,
        unknown
      >;
      const rawMoves =
        Array.isArray(obj.moveHistory)
          ? obj.moveHistory
          : Array.isArray(obj.moves)
            ? obj.moves
            : Array.isArray(obj.uciMoves)
              ? obj.uciMoves
              : typeof obj.moves === 'string'
                ? obj.moves.split(/[\s,]+/)
                : null;

      if (!rawMoves) return null;
      const moves = rawMoves
        .filter((x): x is string => typeof x === 'string')
        .map((s) => s.trim())
        .filter((s) => UCI_TOKEN_RE.test(s));
      if (moves.length === 0) return null;

      const playerColor: 'white' | 'black' | null =
        obj.playerColor === 'white' || obj.playerColor === 'black' ? obj.playerColor : null;
      const opponentName = typeof obj.opponentName === 'string' && obj.opponentName.trim() ? obj.opponentName.trim() : null;
      const explicitWhite = typeof obj.white === 'string' && obj.white.trim() ? obj.white.trim() : null;
      const explicitBlack = typeof obj.black === 'string' && obj.black.trim() ? obj.black.trim() : null;

      let whiteName = explicitWhite;
      let blackName = explicitBlack;
      if (!whiteName && !blackName && playerColor) {
        if (playerColor === 'white') {
          whiteName = 'You';
          blackName = opponentName || 'Opponent';
        } else {
          whiteName = opponentName || 'Opponent';
          blackName = 'You';
        }
      }

      const startFen = typeof obj.fen === 'string' && obj.fen.trim() ? obj.fen.trim() : null;
      const result = outcomeToResult(obj.result ?? obj.outcome);

      return {
        moves,
        startFen,
        whiteName,
        blackName,
        result,
        userColor: playerColor,
        site: typeof obj.site === 'string' ? obj.site : '',
        event: typeof obj.event === 'string' ? obj.event : '',
      };
    }
  } catch {
    return null;
  }
  return null;
}

function extractTextPayload(trimmed: string): ExtractedUciPayload {
  // Optional PGN-style tag headers if included alongside UCI moves
  const headers: Record<string, string> = {};
  const headerRe = /^\s*\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/gm;
  let hm: RegExpExecArray | null;
  while ((hm = headerRe.exec(trimmed)) !== null) {
    headers[hm[1]] = hm[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }

  let body = trimmed.replace(headerRe, '').trim();
  let startFen: string | null = headers.FEN || null;

  // Handle standard UCI engine command: `position startpos moves ...` or `position fen <FEN> moves ...`
  const posFenMatch = body.match(/^(?:position\s+)?fen\s+(.+?)\s+moves\s+([\s\S]+)$/i);
  if (posFenMatch) {
    startFen = posFenMatch[1].trim();
    body = posFenMatch[2].trim();
  } else {
    const posStartMatch = body.match(/^(?:position\s+)?(?:startpos\s+)?moves\s+([\s\S]+)$/i);
    if (posStartMatch) {
      body = posStartMatch[1].trim();
    }
  }

  let resultToken: string | null = headers.Result || null;
  const moves: string[] = [];

  // Tokenize by whitespace, commas, semicolons, quotes, brackets
  const rawTokens = body.split(/[\s,;'"[\]]+/).filter(Boolean);
  for (const rawTok of rawTokens) {
    if (rawTok === '1-0' || rawTok === '0-1' || rawTok === '1/2-1/2' || rawTok === '*') {
      resultToken = rawTok;
      break;
    }
    // Strip optional move number prefix like `1.` or `12...`
    const tok = rawTok.replace(/^\d+\.+/g, '').replace(/[+#!?]+$/g, '');
    if (!tok) continue;
    if (UCI_TOKEN_RE.test(tok)) {
      moves.push(tok.toLowerCase());
    }
  }

  return {
    moves,
    startFen,
    whiteName: headers.White || null,
    blackName: headers.Black || null,
    result: resultToken,
    userColor: null,
    site: headers.Site || '',
    event: headers.Event || '',
  };
}

function applyUciMove(chess: Chess, uci: string) {
  const m = uci.match(UCI_TOKEN_RE);
  if (!m) return null;
  const from = m[1].toLowerCase();
  const to = m[2].toLowerCase();
  const promotion = m[3] ? m[3].toLowerCase() : undefined;

  try {
    return chess.move({ from, to, ...(promotion ? { promotion } : {}) });
  } catch {
    // Handle Chess960-style castling notation (e1h1 -> e1g1, e1a1 -> e1c1, etc.)
    const castleMap: Record<string, string> = {
      e1h1: 'g1',
      e1a1: 'c1',
      e8h8: 'g8',
      e8a8: 'c8',
    };
    const mappedTo = castleMap[`${from}${to}`];
    if (mappedTo) {
      try {
        return chess.move({ from, to: mappedTo });
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function parseUciToGameDetail(uciText: string, opts: UciParseOptions = {}): GameDetail {
  const trimmed = uciText.trim();
  if (!trimmed) {
    throw new Error('UCI input is empty.');
  }

  const extracted = tryExtractJsonPayload(trimmed) ?? extractTextPayload(trimmed);
  if (extracted.moves.length === 0) {
    throw new Error(
      'Could not find any valid UCI moves (expected e.g. "e2e4 e7e5 g1f3 b8c6" or "position startpos moves ...").',
    );
  }

  const chess = new Chess();
  if (extracted.startFen) {
    try {
      chess.load(extracted.startFen);
    } catch {
      throw new Error('Invalid starting FEN in UCI input.');
    }
  }

  const plies: GamePly[] = [
    {
      ply: 0,
      fen: chess.fen(),
      move_uci: null,
      move_san: null,
      clock_sec: null,
      comment: '',
      user_note: '',
      eval: null,
      white_expected_score: null,
      mover_wdl_delta: null,
      move_quality: null,
    },
  ];

  for (let idx = 0; idx < extracted.moves.length; idx++) {
    const rawUci = extracted.moves[idx];
    const mv = applyUciMove(chess, rawUci);
    if (!mv) {
      throw new Error(`Illegal UCI move #${idx + 1}: "${rawUci}".`);
    }

    plies.push({
      ply: idx + 1,
      fen: chess.fen(),
      move_uci: `${mv.from}${mv.to}${mv.promotion || ''}`,
      move_san: mv.san,
      clock_sec: null,
      comment: '',
      user_note: '',
      eval: null,
      white_expected_score: null,
      mover_wdl_delta: null,
      move_quality: null,
    });
  }

  if (plies.length < 2) {
    throw new Error('Could not parse any valid UCI moves.');
  }

  const inferredResult = chess.isCheckmate()
    ? chess.turn() === 'w'
      ? '0-1'
      : '1-0'
    : chess.isDraw()
      ? '1/2-1/2'
      : '*';

  const result = opts.result?.trim() || extracted.result || inferredResult;
  const whiteName = opts.whiteName?.trim() || extracted.whiteName || 'White';
  const blackName = opts.blackName?.trim() || extracted.blackName || 'Black';

  return {
    id: opts.id || 'uci-game',
    white_name: whiteName,
    black_name: blackName,
    white_elo: null,
    black_elo: null,
    result,
    time_control: '',
    speed: '',
    event: extracted.event,
    site: extracted.site,
    played_at: null,
    eco: '',
    opening_name: '',
    user_color: opts.userColor ?? extracted.userColor ?? null,
    has_clocks: 0,
    ply_count: plies.length - 1,
    analysis_stats: null,
    plies,
  };
}

/** Opera Game (Morphy 1858) in UCI format for the Paste UCI example button. */
export const EXAMPLE_GAME_UCI =
  'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8 d1d7 d8d7 h1d1 e7e6 b5d7 f6d7 b3b8 d7b8 d1d8';
