import type { LichessUserGameItem } from '../types/chess';

function extractChessComOpening(ecoUrl: unknown): string {
  if (typeof ecoUrl !== 'string') return '';
  const slug = ecoUrl.split('/openings/')[1] || '';
  if (!slug) return '';
  return decodeURIComponent(slug)
    .replace(/-\d+\..*$/, '')
    .replace(/-/g, ' ')
    .trim();
}

export async function fetchChessComUserGames(
  username: string,
  max = 25,
): Promise<LichessUserGameItem[]> {
  const cleanUser = username.trim().replace(/^@/, '');
  if (!cleanUser) throw new Error('Enter a Chess.com username.');
  const lower = cleanUser.toLowerCase();

  const archivesResp = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(lower)}/games/archives`,
  );
  if (archivesResp.status === 404) {
    throw new Error(`Chess.com user "${cleanUser}" not found.`);
  }
  if (!archivesResp.ok) {
    throw new Error(`Chess.com returned HTTP ${archivesResp.status}. Please try again.`);
  }

  const archivesData = (await archivesResp.json()) as { archives?: unknown };
  const archives = Array.isArray(archivesData.archives)
    ? archivesData.archives.filter((u): u is string => typeof u === 'string')
    : [];

  if (archives.length === 0) {
    return [];
  }

  const items: LichessUserGameItem[] = [];
  // Fetch from most recent month backwards (at most 3 monthly archives) until we reach `max`
  for (let i = archives.length - 1; i >= Math.max(0, archives.length - 3) && items.length < max; i--) {
    const monthResp = await fetch(archives[i]);
    if (!monthResp.ok) continue;
    const monthData = (await monthResp.json()) as { games?: unknown[] };
    const monthGames = Array.isArray(monthData.games) ? monthData.games : [];

    for (let j = monthGames.length - 1; j >= 0 && items.length < max; j--) {
      const g = monthGames[j] as Record<string, any>;
      if (!g || typeof g.pgn !== 'string') continue;
      if (g.rules && g.rules !== 'chess') continue;

      const wName = String(g.white?.username || 'White');
      const bName = String(g.black?.username || 'Black');
      const wElo = typeof g.white?.rating === 'number' ? g.white.rating : null;
      const bElo = typeof g.black?.rating === 'number' ? g.black.rating : null;

      let result = '1/2-1/2';
      if (g.white?.result === 'win') result = '1-0';
      else if (g.black?.result === 'win') result = '0-1';

      const playedAt =
        typeof g.end_time === 'number'
          ? new Date(g.end_time * 1000).toISOString().slice(0, 10)
          : null;

      const userColor: 'white' | 'black' | null =
        wName.toLowerCase() === lower
          ? 'white'
          : bName.toLowerCase() === lower
            ? 'black'
            : null;

      const id = String(g.uuid || (typeof g.url === 'string' ? g.url.split('/').pop() : '') || `cc-${items.length}`);

      items.push({
        id,
        white: wName,
        black: bName,
        whiteElo: wElo,
        blackElo: bElo,
        result,
        speed: String(g.time_class || ''),
        timeControl: String(g.time_control || g.time_class || ''),
        opening: extractChessComOpening(g.eco),
        playedAt,
        hasEval: g.pgn.includes('[%eval '),
        userColor,
        pgn: g.pgn,
      });
    }
  }

  return items;
}
