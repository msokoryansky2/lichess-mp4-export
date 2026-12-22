import { describe, expect, it } from 'vitest';
import { FAMOUS_GAMES } from '../data/famousGames';
import { EXAMPLE_GAME_PGN, parseLichessGameInput } from './lichessApi';
import { parsePgnToGameDetail } from './pgnLoader';
import { EXAMPLE_GAME_UCI, parseUciToGameDetail } from './uciLoader';
import {
  buildShortTimeline,
  createDefaultShortConfig,
  loadSavedShortOverlayPrefs,
  saveShortOverlayPrefs,
} from './shorts/timeline';

describe('standalone chess-shorts PGN & Lichess helpers', () => {
  it('parses Lichess URLs, player orientations, and raw IDs', () => {
    expect(parseLichessGameInput('https://lichess.org/q7ZvsdUF')).toEqual({
      gameId: 'q7ZvsdUF',
      orientation: null,
    });
    expect(parseLichessGameInput('https://lichess.org/q7ZvsdUF/black#32')).toEqual({
      gameId: 'q7ZvsdUF',
      orientation: 'black',
    });
    expect(parseLichessGameInput('https://lichess.org/q7ZvsdUFabcd/white')).toEqual({
      gameId: 'q7ZvsdUF',
      orientation: 'white',
    });
    expect(parseLichessGameInput('q7ZvsdUF')).toEqual({
      gameId: 'q7ZvsdUF',
      orientation: null,
    });
    expect(parseLichessGameInput('https://lichess.org/embed/game/q7ZvsdUF?theme=auto')).toEqual({
      gameId: 'q7ZvsdUF',
      orientation: null,
    });
    expect(parseLichessGameInput('https://lichess.org/game/export/q7ZvsdUF.pgn')).toEqual({
      gameId: 'q7ZvsdUF',
      orientation: null,
    });
    expect(parseLichessGameInput('https://lichess.org/analysis/fromPosition')).toBeNull();
    expect(parseLichessGameInput('not-a-game')).toBeNull();
  });

  it('parses Lichess PGN with evals, clocks, variations, NAGs, and comments', () => {
    const pgn = `[Event "Rated Blitz game"]
[Site "https://lichess.org/AbCdEf12"]
[UTCDate "2026.12.16"]
[White "Alice"]
[Black "Bob"]
[WhiteElo "1900"]
[BlackElo "1880"]
[Result "1-0"]
[TimeControl "180+2"]
[ECO "C50"]
[Opening "Italian Game"]

1. e4 { [%eval 0.25] [%clk 0:03:00] } 1... e5 { [%eval 0.30] [%clk 0:03:00] }
2. Nf3 { [%eval 0.20] [%clk 0:02:58] } 2... Nc6 { [%eval 0.25] [%clk 0:02:57] }
3. Bc4 { [%eval 0.15] [%clk 0:02:55] } 3... f5?? $4 { [%eval 4.50] [%clk 0:02:50] Huge blunder! (3... Bc5 4. c3) }
4. d4! { [%eval 4.60] [%clk 0:02:44] } 1-0`;

    const game = parsePgnToGameDetail(pgn);
    expect(game.white_name).toBe('Alice');
    expect(game.black_name).toBe('Bob');
    expect(game.white_elo).toBe(1900);
    expect(game.opening_name).toBe('Italian Game');
    expect(game.has_clocks).toBe(1);
    expect(game.plies).toHaveLength(8); // ply 0 + 7 moves

    // Ply 6 is 3... f5??
    expect(game.plies[6].move_san).toBe('f5');
    expect(game.plies[6].move_quality).toBe('blunder');
    expect(game.plies[6].clock_sec).toBe(170);
    expect(game.plies[6].comment).toContain('Huge blunder!');

    // Ply 7 is 4. d4!
    expect(game.plies[7].move_san).toBe('d4');
    expect(game.plies[7].move_quality).toBe('great');
    expect(game.analysis_stats?.flow?.turning_ply).toBe(6);
  });

  it('parses Chess.com PGN with ECOUrl opening and fractional clocks', () => {
    const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.16"]
[White "Hikaru"]
[Black "MagnusCarlsen"]
[Result "1-0"]
[ECO "B30"]
[ECOUrl "https://www.chess.com/openings/Sicilian-Defense-Old-Sicilian-2...Nc6"]
[WhiteElo "3300"]
[BlackElo "3290"]
[TimeControl "180"]

1. e4 {[%clk 0:02:59.9]} 1... c5 {[%clk 0:02:59.5]} 2. Nf3 {[%clk 0:02:58.2]} 2... Nc6 {[%clk 0:02:57.0]} 1-0`;

    const game = parsePgnToGameDetail(pgn);
    expect(game.opening_name).toBe('Sicilian Defense Old Sicilian');
    expect(game.has_clocks).toBe(1);
    expect(game.plies[1].clock_sec).toBeCloseTo(179.9, 1);
    expect(game.plies[4].clock_sec).toBeCloseTo(177.0, 1);
  });

  it('builds a valid timeline from the built-in Opera Game example', () => {
    const game = parsePgnToGameDetail(EXAMPLE_GAME_PGN);
    expect(game.plies.length).toBe(34);
    expect(game.plies[19].move_quality).toBe('brilliant'); // 10. Nxb5!!
    expect(game.plies[31].move_quality).toBe('brilliant'); // 16. Qb8+!!

    const cfg = createDefaultShortConfig(game, 'white', null);
    expect(cfg.aspect).toBe('square');
    expect(cfg.showHeader).toBe(false);
    expect(cfg.showMoveNotation).toBe(false);
    expect(cfg.showResultCard).toBe(true);
    expect(cfg.soundEnabled).toBe(false);

    const tl = buildShortTimeline(game, cfg);
    expect(tl.hasAnyEval).toBe(true);
    expect(tl.hasAnyNote).toBe(true);
    expect(tl.totalDurationMs).toBeGreaterThan(5000);
  });

  it('ignores legacy v1 soundEnabled=true so returning visitors default to sounds off', () => {
    const store = new Map<string, string>([
      ['chess_shorts_overlays_v1', JSON.stringify({ showCoordinates: false, soundEnabled: true })],
    ]);
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const migrated = loadSavedShortOverlayPrefs(mockStorage);
    expect(migrated).toEqual({ showCoordinates: false });

    const game = parsePgnToGameDetail(EXAMPLE_GAME_PGN);
    const cfg = createDefaultShortConfig(game, 'white', migrated);
    expect(cfg.showCoordinates).toBe(false);
    expect(cfg.soundEnabled).toBe(false);

    // Explicit v2 save still persists soundEnabled
    saveShortOverlayPrefs({ ...cfg, soundEnabled: true }, { hasAnyEval: true, hasAnyClock: false, hasAnyNote: true }, mockStorage);
    expect(loadSavedShortOverlayPrefs(mockStorage)?.soundEnabled).toBe(true);
  });

  it('parses UCI moves in plain text, engine position command, and JSON formats', () => {
    // 1. Built-in Opera Game UCI example (includes castling and checkmate detection)
    const opera = parseUciToGameDetail(EXAMPLE_GAME_UCI, {
      whiteName: 'Paul Morphy',
      blackName: 'Allies',
    });
    expect(opera.plies).toHaveLength(34);
    expect(opera.white_name).toBe('Paul Morphy');
    expect(opera.black_name).toBe('Allies');
    expect(opera.result).toBe('1-0');
    expect(opera.plies[23].move_san).toBe('O-O-O');
    expect(opera.plies[33].move_san).toBe('Rd8#');

    // 2. Engine `position fen ... moves ...` with promotion
    const promo = parseUciToGameDetail(
      'position fen 4k3/P7/8/8/8/8/8/4K3 w - - 0 1 moves a7a8q e8d7',
    );
    expect(promo.plies).toHaveLength(3);
    expect(promo.plies[1].move_san).toBe('a8=Q+');
    expect(promo.plies[1].move_uci).toBe('a7a8q');

    // 3. JSON array and Duolingo-like match JSON
    const jsonMatch = parseUciToGameDetail(
      JSON.stringify({
        match: {
          moveHistory: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
          outcome: 'black',
          playerColor: 'black',
          opponentName: 'Oscar',
        },
      }),
    );
    expect(jsonMatch.plies).toHaveLength(5);
    expect(jsonMatch.white_name).toBe('Oscar');
    expect(jsonMatch.black_name).toBe('You');
    expect(jsonMatch.result).toBe('0-1');
    expect(jsonMatch.user_color).toBe('black');

    // 4. Pasting plain UCI into parsePgnToGameDetail also falls back gracefully
    const viaPgn = parsePgnToGameDetail('e2e4 e7e5 g1f3 b8c6');
    expect(viaPgn.plies).toHaveLength(5);
    expect(viaPgn.plies[4].move_san).toBe('Nc6');
  });

  it('parses all famous master games with exact ply counts, results, and valid timelines', () => {
    expect(FAMOUS_GAMES).toHaveLength(11);
    const ids = new Set(FAMOUS_GAMES.map((g) => g.id));
    expect(ids.size).toBe(FAMOUS_GAMES.length);
    expect(ids.has('opera1858')).toBe(true);

    const expectedLastMove: Record<string, { plyCount: number; san: string }> = {
      opera1858: { plyCount: 33, san: 'Rd8#' },
      immortal1851: { plyCount: 45, san: 'Be7#' },
      evergreen1852: { plyCount: 47, san: 'Bxe7#' },
      'rotlewi-rubinstein1907': { plyCount: 50, san: 'Rh3' },
      'gold-coin1912': { plyCount: 46, san: 'Qg3' },
      'immortal-zugzwang1923': { plyCount: 50, san: 'h6' },
      'game-of-the-century1956': { plyCount: 82, san: 'Rc2#' },
      'fischer-spassky1972-g6': { plyCount: 81, san: 'Qf4' },
      'octopus-knight1985': { plyCount: 80, san: 'Re1+' },
      'kings-walk1991': { plyCount: 67, san: 'Kg5' },
      'kasparov-immortal1999': { plyCount: 87, san: 'Qa7' },
    };

    for (const preset of FAMOUS_GAMES) {
      const game = parsePgnToGameDetail(preset.pgn, { id: preset.id });
      const exp = expectedLastMove[preset.id];
      expect(exp, `missing expectation for ${preset.id}`).toBeDefined();
      expect(game.ply_count, preset.id).toBe(exp.plyCount);
      expect(game.plies.at(-1)?.move_san, preset.id).toBe(exp.san);
      expect(game.result, preset.id).toBe(preset.result);
      expect(game.white_name, preset.id).toBe(preset.white);
      expect(game.black_name, preset.id).toBe(preset.black);
      expect(game.opening_name.length, preset.id).toBeGreaterThan(0);

      const cfg = createDefaultShortConfig(game, preset.orientation, null);
      const tl = buildShortTimeline(game, cfg);
      expect(tl.totalDurationMs, preset.id).toBeGreaterThan(5000);
    }
  });
});
