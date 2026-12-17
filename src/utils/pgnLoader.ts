import { Chess } from 'chess.js';
import type { GameDetail, GamePly, MoveQuality } from '../types/chess';
import { whiteCpToExpected } from './evalScale';
import { parseUciToGameDetail } from './uciLoader';

const NAG_TO_QUALITY: Record<string, MoveQuality> = {
  $1: 'great',
  $2: 'mistake',
  $3: 'brilliant',
  $4: 'blunder',
  $5: 'interesting',
};

const GLYPH_TO_QUALITY: Record<string, MoveQuality> = {
  '!!': 'brilliant',
  '!': 'great',
  '!?': 'interesting',
  '?': 'mistake',
  '??': 'blunder',
};

function parseHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const regex = /^\s*\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    headers[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return headers;
}

function parseClockSeconds(comment: string): number | null {
  const m = comment.match(/\[%clk\s+(\d+):(\d+)(?::(\d+(?:\.\d+)?))?\]/);
  if (!m) return null;
  if (m[3] !== undefined) {
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return Number(m[1]) * 60 + Number(m[2]);
}

function parseEvalTag(comment: string): { whiteCp: number | null; whiteMate: number | null } | null {
  const m = comment.match(/\[%eval\s+([#+-]?[\d.]+|#-?\d+)\]/);
  if (!m) return null;
  const raw = m[1].trim();
  if (raw.startsWith('#')) {
    const n = Number(raw.slice(1));
    if (Number.isFinite(n)) return { whiteCp: null, whiteMate: n };
    return null;
  }
  const pawns = Number(raw);
  if (Number.isFinite(pawns)) {
    return { whiteCp: Math.round(pawns * 100), whiteMate: null };
  }
  return null;
}

function cleanHumanComment(comment: string): string {
  return comment
    .replace(/\[%[a-zA-Z]+[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferSpeed(tc: string, event: string): string {
  const ev = event.toLowerCase();
  if (ev.includes('bullet')) return 'bullet';
  if (ev.includes('blitz')) return 'blitz';
  if (ev.includes('rapid')) return 'rapid';
  if (ev.includes('classical')) return 'classical';
  if (ev.includes('correspondence')) return 'correspondence';

  const parts = tc.split('+');
  const base = Number(parts[0]);
  const inc = Number(parts[1] || 0);
  if (Number.isFinite(base) && base > 0) {
    const est = base + 40 * (Number.isFinite(inc) ? inc : 0);
    if (est < 179) return 'bullet';
    if (est < 480) return 'blitz';
    if (est < 1500) return 'rapid';
    return 'classical';
  }
  return '';
}

interface ParsedMoveToken {
  san: string;
  comment: string;
  nagQuality: MoveQuality;
}

function parseMainlineMoves(pgn: string): { moves: ParsedMoveToken[]; resultToken: string | null } {
  // Strip header lines
  const movetext = pgn
    .replace(/^\s*\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\]\s*$/gm, '')
    .replace(/;[^\n]*/g, '');

  const moves: ParsedMoveToken[] = [];
  let resultToken: string | null = null;
  let i = 0;
  const len = movetext.length;

  while (i < len) {
    const ch = movetext[i];

    // Skip whitespace
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Comment block `{ ... }` attaches to preceding move
    if (ch === '{') {
      const end = movetext.indexOf('}', i + 1);
      const body = end === -1 ? movetext.slice(i + 1) : movetext.slice(i + 1, end);
      if (moves.length > 0) {
        const prev = moves[moves.length - 1];
        prev.comment = prev.comment ? `${prev.comment} ${body}` : body;
      }
      i = end === -1 ? len : end + 1;
      continue;
    }

    // Skip recursive side variations `( ... )`
    if (ch === '(') {
      let depth = 1;
      i += 1;
      while (i < len && depth > 0) {
        if (movetext[i] === '{') {
          const end = movetext.indexOf('}', i + 1);
          i = end === -1 ? len : end + 1;
          continue;
        }
        if (movetext[i] === '(') depth += 1;
        else if (movetext[i] === ')') depth -= 1;
        i += 1;
      }
      continue;
    }

    // Read whitespace-delimited token stopping before `{`, `(`, `)`
    let start = i;
    while (i < len && !/[\s{}()]/.test(movetext[i])) {
      i += 1;
    }
    const rawTok = movetext.slice(start, i);
    if (!rawTok) continue;

    // Result tokens
    if (rawTok === '1-0' || rawTok === '0-1' || rawTok === '1/2-1/2' || rawTok === '*') {
      resultToken = rawTok;
      break;
    }

    // NAG tokens ($1, $2, $3, $4, $5, $6)
    if (rawTok.startsWith('$')) {
      const q = NAG_TO_QUALITY[rawTok] ?? null;
      if (q && moves.length > 0 && !moves[moves.length - 1].nagQuality) {
        moves[moves.length - 1].nagQuality = q;
      }
      continue;
    }

    // Move numbers like `1.`, `1...`, `24.`
    const strippedNum = rawTok.replace(/^\d+\.+/g, '');
    if (!strippedNum) continue;

    // Split trailing annotation glyphs (`!!`, `!?`, `?!`, `??`, `!`, `?`)
    const glyphMatch = strippedNum.match(/^(.*?)(!!|\?\?|!\?|\?!|!|\?)$/);
    const san = glyphMatch ? glyphMatch[1] : strippedNum;
    const glyph = glyphMatch ? glyphMatch[2] : '';
    if (!san) continue;

    moves.push({
      san,
      comment: '',
      nagQuality: GLYPH_TO_QUALITY[glyph] ?? null,
    });
  }

  return { moves, resultToken };
}

export function parsePgnToGameDetail(
  pgnText: string,
  opts: {
    id?: string;
    userColor?: 'white' | 'black' | null;
  } = {},
): GameDetail {
  const trimmed = pgnText.trim();
  if (!trimmed) {
    throw new Error('PGN is empty.');
  }

  const headers = parseHeaders(trimmed);
  const { moves, resultToken } = parseMainlineMoves(trimmed);

  const startFen = headers.FEN;
  const chess = new Chess();
  if (startFen) {
    try {
      chess.load(startFen);
    } catch {
      throw new Error('Invalid starting FEN in PGN header.');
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

  let hasClocks = false;
  let prevWhiteExp: number | null = 0.5;
  let sawAnyEval = false;
  let biggestDrop = 0;
  let turningPly = 0;

  for (let idx = 0; idx < moves.length; idx++) {
    const tok = moves[idx];
    let mv;
    try {
      mv = chess.move(tok.san);
    } catch {
      // Fallback: strip check/capture hints or stop cleanly if trailing garbage
      try {
        mv = chess.move(tok.san.replace(/[+#]+$/, ''));
      } catch {
        break;
      }
    }
    if (!mv) break;

    const plyNum = idx + 1;
    const turnWhiteAfter = chess.turn() === 'w';
    const moverIsWhite = !turnWhiteAfter;

    const clockSec = parseClockSeconds(tok.comment);
    if (clockSec !== null) hasClocks = true;

    const evalTag = parseEvalTag(tok.comment);
    let whiteExp: number | null = null;
    let evalObj: GamePly['eval'] = null;

    if (evalTag) {
      sawAnyEval = true;
      if (evalTag.whiteMate !== null) {
        whiteExp = evalTag.whiteMate > 0 ? 0.995 : evalTag.whiteMate < 0 ? 0.005 : moverIsWhite ? 1 : 0;
        const sideMate = turnWhiteAfter ? evalTag.whiteMate : -evalTag.whiteMate;
        evalObj = {
          lines: [
            {
              rank: 1,
              uci: '',
              san: '',
              cp: null,
              mate: sideMate,
              expected_score: turnWhiteAfter ? whiteExp : 1 - whiteExp,
            },
          ],
        };
      } else if (evalTag.whiteCp !== null) {
        whiteExp = whiteCpToExpected(evalTag.whiteCp);
        const sideCp = turnWhiteAfter ? evalTag.whiteCp : -evalTag.whiteCp;
        evalObj = {
          lines: [
            {
              rank: 1,
              uci: '',
              san: '',
              cp: sideCp,
              mate: null,
              expected_score: turnWhiteAfter ? whiteExp : 1 - whiteExp,
            },
          ],
        };
      }
    } else if (chess.isCheckmate()) {
      whiteExp = moverIsWhite ? 1 : 0;
      if (sawAnyEval) {
        evalObj = {
          lines: [
            {
              rank: 1,
              uci: '',
              san: '',
              cp: null,
              mate: 0,
              expected_score: 0,
            },
          ],
        };
      }
    }

    let moverDelta: number | null = null;
    if (whiteExp !== null && prevWhiteExp !== null) {
      const before = moverIsWhite ? prevWhiteExp : 1 - prevWhiteExp;
      const after = moverIsWhite ? whiteExp : 1 - whiteExp;
      moverDelta = Number((after - before).toFixed(5));
      if (before - after > biggestDrop) {
        biggestDrop = before - after;
        turningPly = plyNum;
      }
    }

    // Use explicit PGN NAG/glyph quality if present, otherwise derive blunder/mistake from eval drop
    let quality: MoveQuality = tok.nagQuality;
    if (!quality && moverDelta !== null) {
      if (moverDelta <= -0.2) quality = 'blunder';
      else if (moverDelta <= -0.1) quality = 'mistake';
    }

    plies.push({
      ply: plyNum,
      fen: chess.fen(),
      move_uci: `${mv.from}${mv.to}${mv.promotion || ''}`,
      move_san: mv.san,
      clock_sec: clockSec,
      comment: cleanHumanComment(tok.comment),
      user_note: '',
      eval: evalObj,
      white_expected_score: whiteExp,
      mover_wdl_delta: moverDelta,
      move_quality: quality,
    });

    if (whiteExp !== null) {
      prevWhiteExp = whiteExp;
    }
  }

  if (plies.length < 2) {
    try {
      return parseUciToGameDetail(trimmed, opts);
    } catch {
      throw new Error('Could not parse any valid chess moves from this PGN.');
    }
  }

  // If evals exist, seed ply 0 with 0.0 / 50% so the eval bar starts smoothly
  if (sawAnyEval) {
    plies[0].white_expected_score = 0.5;
    plies[0].eval = {
      lines: [{ rank: 1, uci: '', san: '', cp: 0, mate: null, expected_score: 0.5 }],
    };
  }

  const rawDate = headers.UTCDate || headers.Date || '';
  const playedAt = rawDate && !rawDate.includes('?') ? rawDate.replace(/\./g, '-') : null;
  const parseElo = (val?: string) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };
  const tc = headers.TimeControl || '';
  const event = headers.Event || '';
  const result = headers.Result || resultToken || (chess.isCheckmate() ? (chess.turn() === 'w' ? '0-1' : '1-0') : '*');

  let openingName = headers.Opening || '';
  if (!openingName && headers.ECOUrl) {
    const slug = headers.ECOUrl.split('/openings/')[1] || '';
    if (slug) {
      openingName = decodeURIComponent(slug)
        .replace(/-\d+\..*$/, '')
        .replace(/-/g, ' ')
        .trim();
    }
  }

  return {
    id: opts.id || headers.Site?.split('/').pop() || 'pgn-game',
    white_name: headers.White || 'White',
    black_name: headers.Black || 'Black',
    white_elo: parseElo(headers.WhiteElo),
    black_elo: parseElo(headers.BlackElo),
    result,
    time_control: tc,
    speed: inferSpeed(tc, event),
    event,
    site: headers.Site || '',
    played_at: playedAt,
    eco: headers.ECO || '',
    opening_name: openingName,
    user_color: opts.userColor ?? null,
    has_clocks: hasClocks ? 1 : 0,
    ply_count: plies.length - 1,
    analysis_stats:
      sawAnyEval && biggestDrop >= 0.14 && turningPly > 0
        ? { flow: { turning_ply: turningPly } }
        : null,
    plies,
  };
}
