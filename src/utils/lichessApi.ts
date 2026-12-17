import type { LichessUserGameItem } from '../types/chess';

export interface ParsedLichessInput {
  gameId: string;
  orientation: 'white' | 'black' | null;
}

const RESERVED_LICHESS_SEGMENTS = new Set([
  'analysis',
  'training',
  'tournament',
  'broadcast',
  'practice',
  'coordinate',
  'streamer',
  'timeline',
  'account',
  'contact',
]);

export function parseLichessGameInput(raw: string): ParsedLichessInput | null {
  const input = raw.trim();
  if (!input) return null;

  // Full Lichess URL (supports /, /white, /black, /game/export/, /embed/game/, /embed/, /game/, /api/game/, .pgn, etc.)
  const hostMatch = input.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*lichess\.org\/[^\s]*/i);
  if (hostMatch) {
    try {
      const candidate = /^https?:\/\//i.test(hostMatch[0]) ? hostMatch[0] : `https://${hostMatch[0]}`;
      const url = new URL(candidate);
      let segments = url.pathname.split('/').filter(Boolean);

      if (segments[0]?.toLowerCase() === 'embed' && segments[1]?.toLowerCase() === 'game') {
        segments = segments.slice(2);
      } else if (
        (segments[0]?.toLowerCase() === 'game' && segments[1]?.toLowerCase() === 'export') ||
        (segments[0]?.toLowerCase() === 'export' && segments[1]?.toLowerCase() === 'game') ||
        (segments[0]?.toLowerCase() === 'api' && segments[1]?.toLowerCase() === 'game')
      ) {
        segments = segments.slice(2);
      } else if (segments[0]?.toLowerCase() === 'embed' || segments[0]?.toLowerCase() === 'game') {
        segments = segments.slice(1);
      }

      const rawId = (segments[0] || '').replace(/\.pgn$/i, '');
      const idPart = rawId.match(/^([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?$/);
      if (idPart && !RESERVED_LICHESS_SEGMENTS.has(idPart[1].toLowerCase())) {
        const orientSeg = segments[1]?.toLowerCase();
        return {
          gameId: idPart[1],
          orientation: orientSeg === 'black' ? 'black' : orientSeg === 'white' ? 'white' : null,
        };
      }
    } catch {
      // fall through
    }
  }

  // Raw 8-char or 12-char game ID
  const idMatch = input.match(/^([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?$/);
  if (idMatch) {
    return { gameId: idMatch[1], orientation: null };
  }

  return null;
}

export async function fetchLichessGamePgn(gameId: string): Promise<string> {
  const url = `https://lichess.org/game/export/${encodeURIComponent(gameId)}?evals=true&clocks=true&opening=true`;
  const resp = await fetch(url, {
    headers: { Accept: 'application/x-chess-pgn' },
  });
  if (resp.status === 404) {
    throw new Error(`Lichess game "${gameId}" not found.`);
  }
  if (!resp.ok) {
    throw new Error(`Lichess returned HTTP ${resp.status}. Please try again.`);
  }
  const text = await resp.text();
  if (!text.trim()) {
    throw new Error('Lichess returned an empty PGN.');
  }
  return text;
}

export async function fetchLichessUserGames(
  username: string,
  max = 25,
): Promise<LichessUserGameItem[]> {
  const cleanUser = username.trim().replace(/^@/, '');
  if (!cleanUser) throw new Error('Enter a Lichess username.');

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}?max=${max}&evals=true&clocks=true&opening=true&pgnInJson=true`;
  const resp = await fetch(url, {
    headers: { Accept: 'application/x-ndjson' },
  });
  if (resp.status === 404) {
    throw new Error(`Lichess user "${cleanUser}" not found.`);
  }
  if (!resp.ok) {
    throw new Error(`Lichess returned HTTP ${resp.status}. Please try again.`);
  }

  const text = await resp.text();
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  const lower = cleanUser.toLowerCase();
  const items: LichessUserGameItem[] = [];

  for (const line of lines) {
    try {
      const g = JSON.parse(line);
      if (!g || typeof g.pgn !== 'string') continue;
      const whiteName: string = g.players?.white?.user?.name || g.players?.white?.aiLevel ? `Stockfish Lv${g.players.white.aiLevel}` : g.players?.white?.user?.name || 'White';
      const blackName: string = g.players?.black?.user?.name || g.players?.black?.aiLevel ? `Stockfish Lv${g.players.black.aiLevel}` : g.players?.black?.user?.name || 'Black';
      const wName = g.players?.white?.user?.name || whiteName;
      const bName = g.players?.black?.user?.name || blackName;
      const wElo: number | null = typeof g.players?.white?.rating === 'number' ? g.players.white.rating : null;
      const bElo: number | null = typeof g.players?.black?.rating === 'number' ? g.players.black.rating : null;

      let result = '1/2-1/2';
      if (g.winner === 'white') result = '1-0';
      else if (g.winner === 'black') result = '0-1';

      const initialSec = g.clock?.initial;
      const incSec = g.clock?.increment ?? 0;
      const timeControl =
        typeof initialSec === 'number' ? `${initialSec}+${incSec}` : g.speed || '';

      const playedAt =
        typeof g.createdAt === 'number'
          ? new Date(g.createdAt).toISOString().slice(0, 10)
          : null;

      const userColor: 'white' | 'black' | null =
        wName.toLowerCase() === lower
          ? 'white'
          : bName.toLowerCase() === lower
            ? 'black'
            : null;

      items.push({
        id: String(g.id || items.length),
        white: wName,
        black: bName,
        whiteElo: wElo,
        blackElo: bElo,
        result,
        speed: String(g.speed || ''),
        timeControl,
        opening: String(g.opening?.name || ''),
        playedAt,
        hasEval: g.pgn.includes('[%eval '),
        userColor,
        pgn: g.pgn,
      });
    } catch {
      // skip malformed ndjson line
    }
  }
  return items;
}

/** Classic Opera Game (Morphy 1858) with evals so first-time visitors can preview & export in 1 click. */
export const EXAMPLE_GAME_PGN = `[Event "Paris Opera"]
[Site "https://lichess.org/opera1858"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl & Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]
[TimeControl "600+0"]

1. e4 { [%eval 0.25] } 1... e5 { [%eval 0.25] }
2. Nf3 { [%eval 0.25] } 2... d6 { [%eval 0.55] }
3. d4 { [%eval 0.60] } 3... Bg4?! { [%eval 1.15] }
4. dxe5 { [%eval 1.15] } 4... Bxf3 { [%eval 1.20] }
5. Qxf3 { [%eval 1.20] } 5... dxe5 { [%eval 1.25] }
6. Bc4 { [%eval 1.25] } 6... Nf6 { [%eval 1.50] }
7. Qb3 { [%eval 1.60] } 7... Qe7 { [%eval 2.10] }
8. Nc3 { [%eval 1.75] } 8... c6 { [%eval 2.10] }
9. Bg5 { [%eval 2.10] } 9... b5? { [%eval 5.20] }
10. Nxb5!! { [%eval 5.20] Classical piece sacrifice to keep the black king trapped! } 10... cxb5 { [%eval 5.40] }
11. Bxb5+ { [%eval 5.40] } 11... Nbd7 { [%eval 5.80] }
12. O-O-O! { [%eval 5.90] } 12... Rd8 { [%eval 6.50] }
13. Rxd7!! { [%eval 6.80] } 13... Rxd7 { [%eval 7.10] }
14. Rd1 { [%eval 7.20] } 14... Qe6 { [%eval #3] }
15. Bxd7+ { [%eval #3] } 15... Nxd7 { [%eval #2] }
16. Qb8+!! { [%eval #2] Queen sacrifice for the opera-box mate! } 16... Nxb8 { [%eval #1] }
17. Rd8# 1-0`;
