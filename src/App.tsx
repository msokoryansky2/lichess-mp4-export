import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FAMOUS_GAMES, type FamousGamePreset } from './data/famousGames';
import type { GameDetail, LichessUserGameItem } from './types/chess';
import {
  EXAMPLE_GAME_PGN,
  fetchLichessGamePgn,
  fetchLichessUserGames,
  parseLichessGameInput,
} from './utils/lichessApi';
import { fetchChessComUserGames } from './utils/chessComApi';
import { parsePgnToGameDetail } from './utils/pgnLoader';
import { EXAMPLE_GAME_UCI, parseUciToGameDetail } from './utils/uciLoader';
import { LiveShortAudioPlayer } from './utils/shorts/audio';
import {
  detectEncoderCapability,
  exportGameShort,
  triggerBlobDownload,
  type EncoderCapability,
  type ExportProgress,
  type ExportResult,
} from './utils/shorts/exporter';
import { loadPieceImages, type PieceImageMap } from './utils/shorts/pieces';
import { renderShortFrame } from './utils/shorts/renderer';
import {
  buildShortTimeline,
  createDefaultShortConfig,
  getTurningPointRange,
  sampleTimeline,
  saveShortOverlayPrefs,
} from './utils/shorts/timeline';
import {
  ASPECT_SPECS,
  BOARD_THEMES,
  type ShortAspect,
  type ShortConfig,
  type ShortThemeId,
} from './utils/shorts/types';

type SourceTab = 'lichess_url' | 'lichess_user' | 'chesscom_user' | 'pgn' | 'uci';

function formatSeconds(ms: number): string {
  const sec = Math.max(0, ms / 1000);
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  return `${sec.toFixed(1)}s`;
}

function formatPlyLabel(ply: number, game: GameDetail): string {
  if (ply <= 0) return 'Start';
  const p = game.plies[ply];
  const moveNum = Math.ceil(ply / 2);
  const dots = ply % 2 === 1 ? '.' : '...';
  return p?.move_san ? `${moveNum}${dots} ${p.move_san}` : `Ply ${ply}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatResultCompact(r: string): string {
  return r === '1/2-1/2' ? '½-½' : r;
}

export default function App() {
  const initialGame = useMemo(() => parsePgnToGameDetail(EXAMPLE_GAME_PGN, { id: 'opera1858' }), []);

  // Source loader state
  const [sourceTab, setSourceTab] = useState<SourceTab>('lichess_url');
  const [urlInput, setUrlInput] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [chessComInput, setChessComInput] = useState('');
  const [pgnInput, setPgnInput] = useState('');
  const [uciInput, setUciInput] = useState('');
  const [uciWhite, setUciWhite] = useState('');
  const [uciBlack, setUciBlack] = useState('');
  const [uciResult, setUciResult] = useState('');
  const [loadingSource, setLoadingSource] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [userGames, setUserGames] = useState<LichessUserGameItem[]>([]);
  const [userGamesOpen, setUserGamesOpen] = useState(false);
  const [examplesMenuOpen, setExamplesMenuOpen] = useState(false);

  // Active game + short config
  const [game, setGame] = useState<GameDetail>(initialGame);
  const [isExample, setIsExample] = useState(true);
  const [config, setConfig] = useState<ShortConfig>(() =>
    createDefaultShortConfig(initialGame, 'white'),
  );
  const [pieces, setPieces] = useState<PieceImageMap | null>(null);
  const [capability, setCapability] = useState<EncoderCapability | null>(null);

  // Preview playback
  const [playing, setPlaying] = useState(false);
  const [playTimeMs, setPlayTimeMs] = useState(0);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState('');
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const examplesMenuRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioPlayerRef = useRef<LiveShortAudioPlayer | null>(null);
  const lastCueIdxRef = useRef<number>(-1);
  const playTimeRef = useRef<number>(0);
  playTimeRef.current = playTimeMs;

  const maxPly = Math.max(0, game.plies.length - 1);
  const turningRange = useMemo(() => getTurningPointRange(game), [game]);
  const timeline = useMemo(() => buildShortTimeline(game, config), [game, config]);
  const spec = ASPECT_SPECS[config.aspect];

  const activateGame = useCallback(
    (nextGame: GameDetail, preferredOrientation?: 'white' | 'black' | null, example = false) => {
      const orient = preferredOrientation || (nextGame.user_color === 'black' ? 'black' : 'white');
      setPlaying(false);
      setPlayTimeMs(0);
      lastCueIdxRef.current = -1;
      setLastExport(null);
      setExportError('');
      setSourceError('');
      setGame(nextGame);
      setIsExample(example);
      setConfig((prev) => ({
        ...createDefaultShortConfig(nextGame, orient),
        aspect: prev.aspect,
        theme: prev.theme,
      }));
    },
    [],
  );

  const updateConfig = useCallback((patch: Partial<ShortConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    setLastExport(null);
    setExportError('');
  }, []);

  // Load piece SVGs once
  useEffect(() => {
    let alive = true;
    void loadPieceImages()
      .then((imgs) => {
        if (alive) setPieces(imgs);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      alive = false;
    };
  }, []);

  // Optional query params (?game=<id> or ?user=<name>) for shareable links
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qGame = params.get('game');
      const qUser = params.get('user');
      const qChessCom = params.get('chesscom');
      if (qGame) {
        const parsed = parseLichessGameInput(qGame);
        if (parsed) {
          setUrlInput(qGame);
          setLoadingSource(true);
          void fetchLichessGamePgn(parsed.gameId)
            .then((pgn) => {
              const detail = parsePgnToGameDetail(pgn, { id: parsed.gameId });
              activateGame(detail, parsed.orientation, false);
            })
            .catch((err) => {
              setSourceError(err instanceof Error ? err.message : 'Failed to load game');
            })
            .finally(() => setLoadingSource(false));
        }
      } else if (qUser) {
        setSourceTab('lichess_user');
        setUsernameInput(qUser);
        setLoadingSource(true);
        void fetchLichessUserGames(qUser, 25)
          .then((list) => {
            setUserGames(list);
            setUserGamesOpen(true);
            if (list.length > 0) {
              const first = list[0];
              const detail = parsePgnToGameDetail(first.pgn, {
                id: first.id,
                userColor: first.userColor,
              });
              activateGame(detail, first.userColor, false);
            }
          })
          .catch((err) => {
            setSourceError(err instanceof Error ? err.message : 'Failed to load user games');
          })
          .finally(() => setLoadingSource(false));
      } else if (qChessCom) {
        setSourceTab('chesscom_user');
        setChessComInput(qChessCom);
        setLoadingSource(true);
        void fetchChessComUserGames(qChessCom, 25)
          .then((list) => {
            setUserGames(list);
            setUserGamesOpen(true);
            if (list.length > 0) {
              const first = list[0];
              const detail = parsePgnToGameDetail(first.pgn, {
                id: first.id,
                userColor: first.userColor,
              });
              activateGame(detail, first.userColor, false);
            }
          })
          .catch((err) => {
            setSourceError(err instanceof Error ? err.message : 'Failed to load Chess.com games');
          })
          .finally(() => setLoadingSource(false));
      }
    } catch {
      // ignore
    }
  }, [activateGame]);

  // Detect encoder capability
  useEffect(() => {
    let alive = true;
    void detectEncoderCapability(spec.width, spec.height, config.fps).then((cap) => {
      if (alive) setCapability(cap);
    });
    return () => {
      alive = false;
    };
  }, [spec.width, spec.height, config.fps]);

  useEffect(() => {
    if (playTimeRef.current > timeline.totalDurationMs) {
      setPlayTimeMs(0);
      lastCueIdxRef.current = -1;
    }
  }, [timeline.totalDurationMs]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      audioPlayerRef.current?.dispose();
    };
  }, []);

  // Render preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== spec.width || canvas.height !== spec.height) {
      canvas.width = spec.width;
      canvas.height = spec.height;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const frame = sampleTimeline(timeline, playTimeMs);
    renderShortFrame(ctx, timeline, frame, pieces, config);
  }, [timeline, playTimeMs, pieces, config, spec.width, spec.height]);

  // Live playback loop
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastPerf = performance.now();

    let cueIdx = -1;
    for (let i = 0; i < timeline.audioCues.length; i++) {
      if (timeline.audioCues[i].timeMs <= playTimeRef.current) cueIdx = i;
      else break;
    }
    lastCueIdxRef.current = cueIdx;

    const tick = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastPerf));
      lastPerf = now;
      const nextTime = playTimeRef.current + dt;

      if (config.soundEnabled) {
        if (!audioPlayerRef.current) {
          audioPlayerRef.current = new LiveShortAudioPlayer();
        }
        while (
          lastCueIdxRef.current + 1 < timeline.audioCues.length &&
          timeline.audioCues[lastCueIdxRef.current + 1].timeMs <= nextTime
        ) {
          lastCueIdxRef.current += 1;
          audioPlayerRef.current.play(timeline.audioCues[lastCueIdxRef.current].kind);
        }
      }

      if (nextTime >= timeline.totalDurationMs) {
        setPlayTimeMs(timeline.totalDurationMs);
        setPlaying(false);
        return;
      }

      setPlayTimeMs(nextTime);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, timeline, config.soundEnabled]);

  // Spacebar toggles preview; Escape closes famous-games picker
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && examplesMenuOpen) {
        setExamplesMenuOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === ' ' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !exporting) {
        e.preventDefault();
        setPlaying((p) => {
          if (!p && playTimeRef.current >= timeline.totalDurationMs - 50) {
            setPlayTimeMs(0);
          }
          return !p;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exporting, timeline.totalDurationMs, examplesMenuOpen]);

  // Close famous-games menu on outside click
  useEffect(() => {
    if (!examplesMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (examplesMenuRef.current && !examplesMenuRef.current.contains(e.target as Node)) {
        setExamplesMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [examplesMenuOpen]);

  const handleSelectFamousGame = useCallback(
    (preset: FamousGamePreset) => {
      try {
        const detail = parsePgnToGameDetail(preset.pgn, { id: preset.id });
        activateGame(detail, preset.orientation, true);
        setExamplesMenuOpen(false);
      } catch (err) {
        setSourceError(err instanceof Error ? err.message : 'Could not load selected game.');
      }
    },
    [activateGame],
  );

  const handleLoadLichessUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError('');
    const parsed = parseLichessGameInput(urlInput);
    if (!parsed) {
      setSourceError('Paste a valid Lichess game URL (e.g. https://lichess.org/q7ZvsdUF) or 8-character game ID.');
      return;
    }
    setLoadingSource(true);
    try {
      const pgn = await fetchLichessGamePgn(parsed.gameId);
      const detail = parsePgnToGameDetail(pgn, { id: parsed.gameId });
      activateGame(detail, parsed.orientation, false);
      setUserGamesOpen(false);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to fetch game from Lichess.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleFetchUserGames = async (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError('');
    setLoadingSource(true);
    try {
      const list = await fetchLichessUserGames(usernameInput, 25);
      if (list.length === 0) {
        setSourceError('No public games found for that user.');
        setUserGames([]);
        setUserGamesOpen(false);
      } else {
        setUserGames(list);
        setUserGamesOpen(true);
      }
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to load Lichess games.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleFetchChessComGames = async (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError('');
    setLoadingSource(true);
    try {
      const list = await fetchChessComUserGames(chessComInput, 25);
      if (list.length === 0) {
        setSourceError('No recent standard chess games found for that Chess.com user.');
        setUserGames([]);
        setUserGamesOpen(false);
      } else {
        setUserGames(list);
        setUserGamesOpen(true);
      }
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to load Chess.com games.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleSelectUserGame = (item: LichessUserGameItem) => {
    try {
      const detail = parsePgnToGameDetail(item.pgn, {
        id: item.id,
        userColor: item.userColor,
      });
      activateGame(detail, item.userColor, false);
      setUserGamesOpen(false);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Could not parse selected game.');
    }
  };

  const handleLoadPgn = (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError('');
    try {
      const detail = parsePgnToGameDetail(pgnInput);
      activateGame(detail, null, false);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Could not parse PGN.');
    }
  };

  const handlePgnFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setPgnInput(text);
      try {
        const detail = parsePgnToGameDetail(text);
        activateGame(detail, null, false);
      } catch (err) {
        setSourceError(err instanceof Error ? err.message : 'Could not parse PGN file.');
      }
    };
    reader.readAsText(file);
  };

  const handleLoadUci = (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError('');
    try {
      const detail = parseUciToGameDetail(uciInput, {
        whiteName: uciWhite,
        blackName: uciBlack,
        result: uciResult,
      });
      activateGame(detail, detail.user_color, false);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Could not parse UCI moves.');
    }
  };

  const handleUciFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setUciInput(text);
      try {
        const detail = parseUciToGameDetail(text, {
          whiteName: uciWhite,
          blackName: uciBlack,
          result: uciResult,
        });
        activateGame(detail, detail.user_color, false);
      } catch (err) {
        setSourceError(err instanceof Error ? err.message : 'Could not parse UCI file.');
      }
    };
    reader.readAsText(file);
  };

  const togglePlay = () => {
    if (exporting) return;
    if (!playing && playTimeMs >= timeline.totalDurationMs - 50) {
      setPlayTimeMs(0);
    }
    setPlaying((p) => !p);
  };

  const handleRestart = () => {
    setPlayTimeMs(0);
    lastCueIdxRef.current = -1;
    setPlaying(true);
  };

  const handleExport = async () => {
    if (exporting) return;
    setPlaying(false);
    setExportError('');
    setLastExport(null);
    setExporting(true);
    setExportProgress({
      phase: 'preparing',
      percent: 0,
      currentFrame: 0,
      totalFrames: Math.ceil((timeline.totalDurationMs / 1000) * config.fps),
      detail: 'Loading assets...',
    });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const loadedPieces = pieces || (await loadPieceImages());
      if (!pieces) setPieces(loadedPieces);

      const res = await exportGameShort(
        timeline,
        loadedPieces,
        config,
        (prog) => setExportProgress(prog),
        controller.signal,
      );
      saveShortOverlayPrefs(config, {
        hasAnyEval: timeline.hasAnyEval,
        hasAnyClock: timeline.hasAnyClock,
        hasAnyNote: timeline.hasAnyNote,
      });
      setLastExport(res);
      triggerBlobDownload(res.blob, res.filename);
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        setExportError('');
      } else {
        setExportError(err instanceof Error ? err.message : 'Export failed');
      }
    } finally {
      abortRef.current = null;
      setExporting(false);
    }
  };

  const canWebShareFile = useMemo(() => {
    if (!lastExport || typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
      return false;
    }
    try {
      const f = new File([lastExport.blob], lastExport.filename, { type: lastExport.mimeType });
      return navigator.canShare({ files: [f] });
    } catch {
      return false;
    }
  }, [lastExport]);

  const handleShare = async () => {
    if (!lastExport || !navigator.share) return;
    try {
      const file = new File([lastExport.blob], lastExport.filename, { type: lastExport.mimeType });
      await navigator.share({
        title: `${timeline.whiteName} vs ${timeline.blackName}`,
        files: [file],
      });
    } catch {
      // dismissed
    }
  };

  const currentFrame = useMemo(() => sampleTimeline(timeline, playTimeMs), [timeline, playTimeMs]);
  const selectedMovesCount = Math.max(0, config.endPly - config.startPly);
  const durationSec = timeline.totalDurationMs / 1000;
  const overShortsLimit = config.aspect === 'vertical' && durationSec > 60;

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">♞</span>
          <div className="brand-text">
            <strong>Chess Shorts</strong>
            <span className="muted">Lichess · Chess.com · PGN · UCI to MP4</span>
          </div>
        </div>
        <div className="header-meta">
          <span className="badge subtle mono">
            {spec.width}×{spec.height} · {config.fps}fps
          </span>
          {capability && (
            <span className="badge subtle" title="Detected browser video encoder">
              {capability.label}
            </span>
          )}
        </div>
      </header>

      {/* Game Source Loader */}
      <section className="loader-bar">
        <div className="loader-tabs">
          <button
            type="button"
            className={`tab-pill ${sourceTab === 'lichess_url' ? 'active' : ''}`}
            disabled={exporting}
            onClick={() => {
              setSourceTab('lichess_url');
              setSourceError('');
            }}
          >
            Lichess URL
          </button>
          <button
            type="button"
            className={`tab-pill ${sourceTab === 'lichess_user' ? 'active' : ''}`}
            disabled={exporting}
            onClick={() => {
              setSourceTab('lichess_user');
              setSourceError('');
              setUserGames([]);
              setUserGamesOpen(false);
            }}
          >
            Lichess User
          </button>
          <button
            type="button"
            className={`tab-pill ${sourceTab === 'chesscom_user' ? 'active' : ''}`}
            disabled={exporting}
            onClick={() => {
              setSourceTab('chesscom_user');
              setSourceError('');
              setUserGames([]);
              setUserGamesOpen(false);
            }}
          >
            Chess.com User
          </button>
          <button
            type="button"
            className={`tab-pill ${sourceTab === 'pgn' ? 'active' : ''}`}
            disabled={exporting}
            onClick={() => {
              setSourceTab('pgn');
              setSourceError('');
            }}
          >
            Paste PGN
          </button>
          <button
            type="button"
            className={`tab-pill ${sourceTab === 'uci' ? 'active' : ''}`}
            disabled={exporting}
            onClick={() => {
              setSourceTab('uci');
              setSourceError('');
            }}
          >
            Paste UCI
          </button>

          <div className="loaded-game-summary">
            <span className="loaded-dot" aria-hidden="true" />
            <span>
              <strong>{game.white_name}</strong> vs <strong>{game.black_name}</strong>{' '}
              <span className="muted">({formatResultCompact(game.result)})</span>
            </span>
            <div className="examples-picker" ref={examplesMenuRef}>
              <button
                type="button"
                className={`badge subtle example-tag example-picker-btn ${examplesMenuOpen || isExample ? 'active' : ''}`}
                disabled={exporting}
                aria-haspopup="menu"
                aria-expanded={examplesMenuOpen}
                onClick={() => setExamplesMenuOpen((open) => !open)}
                title="Choose from famous master games"
              >
                <span>Examples</span>
                <span className="example-caret" aria-hidden="true">▾</span>
              </button>
              {examplesMenuOpen && (
                <div className="examples-menu" role="menu" aria-label="Famous master games">
                  <div className="examples-menu-head">
                    <span>Famous Master Games</span>
                    <span className="muted mono">{FAMOUS_GAMES.length}</span>
                  </div>
                  <div className="examples-menu-list">
                    {FAMOUS_GAMES.map((preset) => {
                      const active = isExample && game.id === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          role="menuitem"
                          className={`example-game-row ${active ? 'active' : ''}`}
                          onClick={() => handleSelectFamousGame(preset)}
                        >
                          <div className="eg-top">
                            <span className="eg-title">
                              <strong>{preset.title}</strong>
                              <span className="muted mono"> · {preset.year}</span>
                            </span>
                            <span className="badge subtle mono eg-result">
                              {formatResultCompact(preset.result)}
                            </span>
                          </div>
                          <div className="eg-meta muted">
                            <span>
                              {preset.white} vs {preset.black}
                            </span>
                            <span>
                              {preset.opening} · {preset.movesCount}m
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {sourceTab === 'lichess_url' && (
          <form className="loader-form" onSubmit={(e) => void handleLoadLichessUrl(e)}>
            <input
              type="text"
              className="input loader-input"
              disabled={loadingSource || exporting}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste Lichess game URL or ID (e.g. https://lichess.org/q7ZvsdUF/black)"
            />
            <button type="submit" className="btn btn-primary" disabled={loadingSource || exporting || !urlInput.trim()}>
              {loadingSource ? 'Loading…' : 'Load Game'}
            </button>
          </form>
        )}

        {(sourceTab === 'lichess_user' || sourceTab === 'chesscom_user') && (
          <div className="loader-user-wrap">
            <form
              className="loader-form"
              onSubmit={(e) =>
                void (sourceTab === 'lichess_user'
                  ? handleFetchUserGames(e)
                  : handleFetchChessComGames(e))
              }
            >
              <input
                type="text"
                className="input loader-input"
                disabled={loadingSource || exporting}
                value={sourceTab === 'lichess_user' ? usernameInput : chessComInput}
                onChange={(e) =>
                  sourceTab === 'lichess_user'
                    ? setUsernameInput(e.target.value)
                    : setChessComInput(e.target.value)
                }
                placeholder={
                  sourceTab === 'lichess_user'
                    ? 'Enter Lichess username to browse recent games'
                    : 'Enter Chess.com username to browse recent games'
                }
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={
                  loadingSource ||
                  exporting ||
                  !(sourceTab === 'lichess_user' ? usernameInput : chessComInput).trim()
                }
              >
                {loadingSource ? 'Fetching…' : 'Fetch Recent'}
              </button>
              {userGames.length > 0 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setUserGamesOpen((v) => !v)}
                >
                  {userGamesOpen ? 'Hide List' : `Show Games (${userGames.length})`}
                </button>
              )}
            </form>

            {userGamesOpen && userGames.length > 0 && (
              <div className="user-games-list">
                {userGames.map((ug) => (
                  <button
                    key={ug.id}
                    type="button"
                    className={`user-game-row ${game.id === ug.id ? 'active' : ''}`}
                    onClick={() => handleSelectUserGame(ug)}
                  >
                    <span className="ug-players">
                      <strong>{ug.white}</strong>
                      {ug.whiteElo ? <span className="muted"> ({ug.whiteElo})</span> : null}
                      <span className="muted"> vs </span>
                      <strong>{ug.black}</strong>
                      {ug.blackElo ? <span className="muted"> ({ug.blackElo})</span> : null}
                    </span>
                    <span className="ug-meta">
                      {ug.opening && <span className="muted ug-opening">{ug.opening}</span>}
                      {ug.hasEval && <span className="badge subtle">Eval</span>}
                      <span className="badge subtle mono">{formatResultCompact(ug.result)}</span>
                      {ug.playedAt && <span className="muted mono">{ug.playedAt}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {sourceTab === 'pgn' && (
          <form className="loader-pgn-form" onSubmit={handleLoadPgn}>
            <textarea
              className="textarea"
              rows={3}
              disabled={exporting}
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              placeholder="Paste any PGN from Lichess, Chess.com, or OTB (supports [%eval], [%clk], and comments)..."
            />
            <div className="loader-pgn-actions">
              <label className="btn btn-sm file-btn">
                Upload .pgn
                <input type="file" accept=".pgn,.txt" onChange={handlePgnFile} hidden />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setPgnInput(EXAMPLE_GAME_PGN);
                  activateGame(parsePgnToGameDetail(EXAMPLE_GAME_PGN, { id: 'opera1858' }), 'white', true);
                }}
              >
                Load Example
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={exporting || !pgnInput.trim()}>
                Load PGN
              </button>
            </div>
          </form>
        )}

        {sourceTab === 'uci' && (
          <form className="loader-pgn-form" onSubmit={handleLoadUci}>
            <textarea
              className="textarea"
              rows={3}
              disabled={exporting}
              value={uciInput}
              onChange={(e) => setUciInput(e.target.value)}
              placeholder='Paste UCI moves (e.g. e2e4 e7e5 g1f3 b8c6), engine "position startpos moves ...", or a JSON array...'
            />
            <div className="loader-uci-meta">
              <input
                type="text"
                className="input"
                disabled={exporting}
                value={uciWhite}
                onChange={(e) => setUciWhite(e.target.value)}
                placeholder="White player (optional)"
                maxLength={40}
              />
              <input
                type="text"
                className="input"
                disabled={exporting}
                value={uciBlack}
                onChange={(e) => setUciBlack(e.target.value)}
                placeholder="Black player (optional)"
                maxLength={40}
              />
              <select
                className="select"
                disabled={exporting}
                value={uciResult}
                onChange={(e) => setUciResult(e.target.value)}
                aria-label="Game result"
              >
                <option value="">Result: Auto</option>
                <option value="1-0">1-0 (White wins)</option>
                <option value="0-1">0-1 (Black wins)</option>
                <option value="1/2-1/2">½-½ (Draw)</option>
              </select>
            </div>
            <div className="loader-pgn-actions">
              <label className="btn btn-sm file-btn">
                Upload .uci / .txt
                <input type="file" accept=".uci,.txt,.json" onChange={handleUciFile} hidden />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setUciInput(EXAMPLE_GAME_UCI);
                  setUciWhite('Paul Morphy');
                  setUciBlack('Duke Karl & Count Isouard');
                  setUciResult('');
                  activateGame(
                    parseUciToGameDetail(EXAMPLE_GAME_UCI, {
                      id: 'opera1858-uci',
                      whiteName: 'Paul Morphy',
                      blackName: 'Duke Karl & Count Isouard',
                    }),
                    'white',
                    true,
                  );
                }}
              >
                Load Example
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={exporting || !uciInput.trim()}>
                Load UCI
              </button>
            </div>
          </form>
        )}

        {sourceError && <div className="error-text">{sourceError}</div>}
      </section>

      {/* Main Studio Workspace */}
      <main className="studio-main">
        {/* Left: Live WYSIWYG Preview */}
        <section className="preview-col">
          <div className={`preview-stage aspect-${config.aspect}`}>
            <canvas
              ref={canvasRef}
              className="preview-canvas"
              onClick={togglePlay}
              title="Click to play/pause preview"
            />
          </div>

          <div className="transport">
            <div className="transport-btns">
              <button
                type="button"
                className="btn btn-sm icon-btn"
                disabled={exporting}
                onClick={handleRestart}
                title="Restart preview"
              >
                ↺
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={exporting}
                onClick={togglePlay}
              >
                {playing ? '❚❚ Pause' : '▶ Preview'}
              </button>
              <span className="mono transport-move">
                {formatPlyLabel(currentFrame.step.ply, game)}
              </span>
              <span className={`mono transport-time ${overShortsLimit ? 'warn-text' : 'muted'}`}>
                {formatSeconds(playTimeMs)} / {formatSeconds(timeline.totalDurationMs)}
              </span>
            </div>

            <input
              type="range"
              className="scrubber"
              min={0}
              max={Math.max(1, timeline.totalDurationMs)}
              step={33}
              value={Math.round(playTimeMs)}
              disabled={exporting}
              onChange={(e) => {
                setPlaying(false);
                setPlayTimeMs(Number(e.target.value));
              }}
              aria-label="Preview timeline"
            />

            {overShortsLimit && (
              <div className="tip-warn">
                Tip: Video is {durationSec.toFixed(0)}s. Use &ldquo;30s&rdquo; or &ldquo;Under 60s&rdquo; for YouTube Shorts / Reels limits.
              </div>
            )}
          </div>
        </section>

        {/* Right: Controls */}
        <section className="controls-col">
          <div className="section">
            <div className="section-label">Format</div>
            <div className="aspect-grid">
              {(['vertical', 'square', 'landscape'] as ShortAspect[]).map((asp) => {
                const s = ASPECT_SPECS[asp];
                return (
                  <button
                    key={asp}
                    type="button"
                    disabled={exporting}
                    className={`choice-card ${config.aspect === asp ? 'active' : ''}`}
                    onClick={() => updateConfig({ aspect: asp })}
                  >
                    <strong>{s.ratioLabel}</strong>
                    <span className="muted">{s.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="section">
            <div className="section-head">
              <span className="section-label">Clip Range</span>
              <span className="muted mono">{selectedMovesCount} plies</span>
            </div>
            <div className="pill-row">
              <button
                type="button"
                disabled={exporting}
                className={`btn btn-sm ${config.startPly === 0 && config.endPly === maxPly ? 'btn-active' : ''}`}
                onClick={() => {
                  updateConfig({ startPly: 0, endPly: maxPly });
                  setPlayTimeMs(0);
                }}
              >
                Full Game
              </button>
              {turningRange && (
                <button
                  type="button"
                  disabled={exporting}
                  className={`btn btn-sm ${
                    config.startPly === turningRange.startPly && config.endPly === turningRange.endPly
                      ? 'btn-active'
                      : ''
                  }`}
                  onClick={() => {
                    updateConfig({
                      startPly: turningRange.startPly,
                      endPly: turningRange.endPly,
                    });
                    setPlayTimeMs(0);
                  }}
                >
                  Turning Point
                </button>
              )}
            </div>
            <div className="range-row">
              <label className="inline-field">
                <span className="muted">Start</span>
                <select
                  className="select"
                  disabled={exporting}
                  value={config.startPly}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    updateConfig({ startPly: s, endPly: Math.max(s, config.endPly) });
                    setPlayTimeMs(0);
                  }}
                >
                  {game.plies.map((p) => (
                    <option key={p.ply} value={p.ply}>
                      {formatPlyLabel(p.ply, game)}
                    </option>
                  ))}
                </select>
              </label>
              <span className="muted">→</span>
              <label className="inline-field">
                <span className="muted">End</span>
                <select
                  className="select"
                  disabled={exporting}
                  value={config.endPly}
                  onChange={(e) => {
                    const en = Number(e.target.value);
                    updateConfig({ endPly: en, startPly: Math.min(config.startPly, en) });
                    setPlayTimeMs(0);
                  }}
                >
                  {game.plies.map((p) => (
                    <option key={p.ply} value={p.ply}>
                      {formatPlyLabel(p.ply, game)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="section">
            <div className="section-head">
              <span className="section-label">Pacing</span>
              <div className="pill-row">
                <button
                  type="button"
                  disabled={exporting}
                  className={`btn btn-sm ${config.pacingMode === 'fit' ? 'btn-active' : ''}`}
                  onClick={() => updateConfig({ pacingMode: 'fit' })}
                >
                  Fit Duration
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  className={`btn btn-sm ${config.pacingMode === 'speed' ? 'btn-active' : ''}`}
                  onClick={() => updateConfig({ pacingMode: 'speed' })}
                >
                  Fixed Speed
                </button>
              </div>
            </div>

            {config.pacingMode === 'fit' ? (
              <div className="pill-row">
                {[15, 30, 45, 58].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={exporting}
                    className={`btn btn-sm ${config.targetDurationSec === sec ? 'btn-active' : ''}`}
                    onClick={() => updateConfig({ targetDurationSec: sec })}
                  >
                    {sec === 58 ? 'Under 60s' : `${sec}s`}
                  </button>
                ))}
              </div>
            ) : (
              <div className="speed-row">
                <div className="pill-row">
                  {[
                    { label: 'Fast', ms: 420 },
                    { label: 'Normal', ms: 650 },
                    { label: 'Dramatic', ms: 1000 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={exporting}
                      className={`btn btn-sm ${config.msPerMove === preset.ms ? 'btn-active' : ''}`}
                      onClick={() => updateConfig({ msPerMove: preset.ms })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="slider-row">
                  <input
                    type="range"
                    min={200}
                    max={1500}
                    step={50}
                    disabled={exporting}
                    value={config.msPerMove}
                    onChange={(e) => updateConfig({ msPerMove: Number(e.target.value) })}
                  />
                  <span className="mono muted">{(config.msPerMove / 1000).toFixed(2)}s / ply</span>
                </div>
              </div>
            )}

            <label className="check-row">
              <input
                type="checkbox"
                disabled={exporting}
                checked={config.dynamicPacing}
                onChange={(e) => updateConfig({ dynamicPacing: e.target.checked })}
              />
              <span>Dynamic drama (pause slightly on checks, blunders &amp; key moves)</span>
            </label>
          </div>

          <div className="section">
            <div className="section-head">
              <span className="section-label">Board Style</span>
              <button
                type="button"
                disabled={exporting}
                className="btn btn-sm"
                onClick={() =>
                  updateConfig({
                    orientation: config.orientation === 'white' ? 'black' : 'white',
                  })
                }
              >
                ⇄ {config.orientation === 'white' ? 'White Bottom' : 'Black Bottom'}
              </button>
            </div>
            <div className="theme-row">
              {(['brown', 'slate', 'emerald', 'walnut'] as ShortThemeId[]).map((tid) => {
                const t = BOARD_THEMES[tid];
                return (
                  <button
                    key={tid}
                    type="button"
                    disabled={exporting}
                    className={`theme-btn ${config.theme === tid ? 'active' : ''}`}
                    onClick={() => updateConfig({ theme: tid })}
                  >
                    <span className="theme-swatch" aria-hidden="true">
                      <span style={{ background: t.light }} />
                      <span style={{ background: t.dark }} />
                    </span>
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
            {config.showHeader && (
              <input
                type="text"
                className="input"
                disabled={exporting}
                value={config.customTitle}
                onChange={(e) => updateConfig({ customTitle: e.target.value })}
                placeholder="Optional hook title (defaults to opening name)"
                maxLength={80}
              />
            )}
          </div>

          <div className="section">
            <div className="section-label">Overlays &amp; Sound</div>
            <div className="toggles-grid">
              <label
                className="check-row"
                title={timeline.hasAnyEval ? 'Show animated evaluation bar' : 'No [%eval] data in this game'}
              >
                <input
                  type="checkbox"
                  disabled={exporting || !timeline.hasAnyEval}
                  checked={config.showEvalBar && timeline.hasAnyEval}
                  onChange={(e) => updateConfig({ showEvalBar: e.target.checked })}
                />
                <span>Eval Bar</span>
              </label>
              <label
                className="check-row"
                title={timeline.hasAnyEval ? 'Show animated evaluation sparkline' : 'No [%eval] data in this game'}
              >
                <input
                  type="checkbox"
                  disabled={exporting || !timeline.hasAnyEval}
                  checked={config.showSparkline && timeline.hasAnyEval}
                  onChange={(e) => updateConfig({ showSparkline: e.target.checked })}
                />
                <span>Eval Graph</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.showMoveBadges}
                  onChange={(e) => updateConfig({ showMoveBadges: e.target.checked })}
                />
                <span>Move Badges</span>
              </label>
              <label
                className="check-row"
                title={timeline.hasAnyClock ? 'Show live player clocks' : 'No [%clk] data in this game'}
              >
                <input
                  type="checkbox"
                  disabled={exporting || !timeline.hasAnyClock}
                  checked={config.showClocks && timeline.hasAnyClock}
                  onChange={(e) => updateConfig({ showClocks: e.target.checked })}
                />
                <span>Live Clocks</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.showMaterial}
                  onChange={(e) => updateConfig({ showMaterial: e.target.checked })}
                />
                <span>Material</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.showCoordinates}
                  onChange={(e) => updateConfig({ showCoordinates: e.target.checked })}
                />
                <span>Coordinates</span>
              </label>
              <label
                className="check-row"
                title="Show game title / opening name, time control, and date"
              >
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.showHeader}
                  onChange={(e) => updateConfig({ showHeader: e.target.checked })}
                />
                <span>Title &amp; Info</span>
              </label>
              <label
                className="check-row"
                title="Show the live move notation pill (e.g. 14. Qh5+)"
              >
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.showMoveNotation}
                  onChange={(e) => updateConfig({ showMoveNotation: e.target.checked })}
                />
                <span>Move Notation</span>
              </label>
              <label
                className="check-row"
                title="Show green (Win), red (Loss), or neutral (Draw) result badges next to each player at the end"
              >
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.showResultCard}
                  onChange={(e) => updateConfig({ showResultCard: e.target.checked })}
                />
                <span>Result Badges</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  disabled={exporting}
                  checked={config.soundEnabled}
                  onChange={(e) => updateConfig({ soundEnabled: e.target.checked })}
                />
                <span>Board Sounds</span>
              </label>
              {timeline.hasAnyNote && (
                <label className="check-row">
                  <input
                    type="checkbox"
                    disabled={exporting}
                    checked={config.showNotes}
                    onChange={(e) => updateConfig({ showNotes: e.target.checked })}
                  />
                  <span>Note Captions</span>
                </label>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Export Footer */}
      <footer className="export-footer">
        {exporting && exportProgress ? (
          <div className="progress-wrap">
            <div className="progress-meta">
              <span>{exportProgress.detail}</span>
              <span className="mono">{exportProgress.percent}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${exportProgress.percent}%` }} />
            </div>
          </div>
        ) : exportError ? (
          <div className="error-text status-msg">{exportError}</div>
        ) : lastExport ? (
          <div className="done-msg">
            <span className="done-check">✓</span>
            <span>
              Saved <strong>{lastExport.filename}</strong> ({formatBytes(lastExport.blob.size)} ·{' '}
              {lastExport.extension.toUpperCase()}
              {lastExport.hasAudio ? ' + Audio' : ''})
            </span>
          </div>
        ) : (
          <div className="muted status-msg">
            100% browser-side — rendered locally on your device as share-ready H.264 MP4.
          </div>
        )}

        <div className="footer-actions">
          {exporting ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => abortRef.current?.abort()}
            >
              Cancel Export
            </button>
          ) : (
            <>
              {lastExport && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => triggerBlobDownload(lastExport.blob, lastExport.filename)}
                >
                  Download Again
                </button>
              )}
              {lastExport && canWebShareFile && (
                <button type="button" className="btn" onClick={() => void handleShare()}>
                  Share…
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={selectedMovesCount === 0 || capability?.mode === 'unsupported'}
                onClick={() => void handleExport()}
              >
                {lastExport ? 'Re-Export MP4' : 'Export MP4'}
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
