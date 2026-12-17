import {
  ASPECT_SPECS,
  BOARD_THEMES,
  type BoardTheme,
  type MoveQuality,
  type PieceCode,
  type ShortConfig,
  type ShortFrameState,
  type ShortTimeline,
} from './types';
import type { PieceImageMap } from './pieces';

const FONT_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

function easeOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string,
  alpha: number,
) {
  if (outerR <= 0.5 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${text.slice(0, lo)}…` : '…';
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${cur} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      cur = candidate;
    } else {
      lines.push(cur);
      cur = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (lines.length < maxLines) {
    lines.push(truncateText(ctx, cur, maxWidth));
  }
  return lines;
}

function formatClock(sec: number | null): string {
  if (sec === null || sec === undefined) return '';
  const total = Math.max(0, Math.round(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function squareToGrid(sq: string, orientation: 'white' | 'black'): { col: number; row: number } {
  const file = sq.charCodeAt(0) - 97; // 0..7
  const rank = Number(sq[1]) - 1; // 0..7
  if (orientation === 'white') {
    return { col: file, row: 7 - rank };
  }
  return { col: 7 - file, row: rank };
}

function getQualityBadgeStyle(
  quality: MoveQuality,
  isCheckmate: boolean,
): { glyph: string; bg: string; fg: string; label: string } | null {
  if (isCheckmate) return { glyph: '#', bg: '#629924', fg: '#ffffff', label: 'Checkmate' };
  if (quality === 'brilliant') return { glyph: '!!', bg: '#1fb6c8', fg: '#ffffff', label: 'Brilliant' };
  if (quality === 'great') return { glyph: '!', bg: '#3692e7', fg: '#ffffff', label: 'Great Move' };
  if (quality === 'interesting') return { glyph: '!?', bg: '#9b6bff', fg: '#ffffff', label: 'Interesting' };
  if (quality === 'blunder') return { glyph: '??', bg: '#d93838', fg: '#ffffff', label: 'Blunder' };
  if (quality === 'mistake') return { glyph: '?', bg: '#d89b28', fg: '#161512', label: 'Mistake' };
  return null;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: BoardTheme,
) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient vignette glow behind the board
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.05, w * 0.5, h * 0.48, Math.max(w, h) * 0.6);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function drawBoard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  frame: ShortFrameState,
  pieces: PieceImageMap | null,
  theme: BoardTheme,
  config: ShortConfig,
) {
  const sqSize = size / 8;
  const { step, prevStep, slideProgress } = frame;
  const radius = Math.round(size * 0.014);

  // Board drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = Math.round(size * 0.036);
  ctx.shadowOffsetY = Math.round(size * 0.014);
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.fillStyle = theme.dark;
  ctx.fill();
  ctx.restore();

  // Clip board interior
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.clip();

  const lastFrom = step.lastMove?.[0] || null;
  const lastTo = step.lastMove?.[1] || null;
  const fx = config.showVisualEffects && step.stepIndex > 0;
  const localMs = Math.max(0, frame.timeMs - step.startMs);
  const landMs = step.animMs * 0.72;
  const sinceLandMs = localMs - landMs;

  // Draw squares
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const isLight = (row + col) % 2 === 0;
      const fileIdx = config.orientation === 'white' ? col : 7 - col;
      const rankNum = config.orientation === 'white' ? 8 - row : row + 1;
      const sqName = `${String.fromCharCode(97 + fileIdx)}${rankNum}`;
      const isLast = sqName === lastFrom || sqName === lastTo;

      ctx.fillStyle = isLast
        ? isLight
          ? theme.lastMoveLight
          : theme.lastMoveDark
        : isLight
          ? theme.light
          : theme.dark;
      ctx.fillRect(x + col * sqSize, y + row * sqSize, sqSize + 0.5, sqSize + 0.5);
    }
  }

  // Check radial glow on king square (appears as piece nears landing)
  if (step.checkKingSquare && slideProgress >= 0.55) {
    const { col, row } = squareToGrid(step.checkKingSquare, config.orientation);
    const cx = x + (col + 0.5) * sqSize;
    const cy = y + (row + 0.5) * sqSize;
    const baseAlpha = Math.min(1, (slideProgress - 0.55) / 0.45);
    const pulse = fx ? 0.85 + 0.15 * Math.sin((localMs / 160) * Math.PI) : 1;
    const alpha = baseAlpha * pulse;
    const rad = ctx.createRadialGradient(cx, cy, sqSize * 0.08, cx, cy, sqSize * 0.62);
    rad.addColorStop(0, `rgba(235, 30, 30, ${0.88 * alpha})`);
    rad.addColorStop(0.65, `rgba(210, 20, 20, ${0.42 * alpha})`);
    rad.addColorStop(1, 'rgba(200, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(x + col * sqSize, y + row * sqSize, sqSize, sqSize);
  }

  // FX: Crisp capture ripple & soft square flash on landing
  if (fx && step.isCapture && step.capturedSquare && sinceLandMs >= 0 && sinceLandMs <= 320) {
    const t = sinceLandMs / 320;
    const eased = easeOut(t);
    const { col, row } = squareToGrid(step.capturedSquare, config.orientation);
    const cx = x + (col + 0.5) * sqSize;
    const cy = y + (row + 0.5) * sqSize;

    ctx.save();
    ctx.fillStyle = `rgba(255, 248, 230, ${0.18 * (1 - t)})`;
    ctx.fillRect(x + col * sqSize, y + row * sqSize, sqSize, sqSize);

    ctx.beginPath();
    ctx.arc(cx, cy, sqSize * (0.18 + 0.4 * eased), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 244, 214, ${0.62 * (1 - t)})`;
    ctx.lineWidth = Math.max(1.5, sqSize * 0.032 * (1 - t * 0.55));
    ctx.stroke();
    ctx.restore();
  }

  // FX: Subtle check attacker ring so the viewer spots which piece delivered check
  if (fx && step.isCheck && !step.isCheckmate && lastTo && sinceLandMs >= 0 && sinceLandMs <= 460) {
    const t = sinceLandMs / 460;
    const eased = easeOut(t);
    const { col, row } = squareToGrid(lastTo, config.orientation);
    const cx = x + (col + 0.5) * sqSize;
    const cy = y + (row + 0.5) * sqSize;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, sqSize * (0.26 + 0.3 * eased), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(235, 72, 66, ${0.58 * (1 - t)})`;
    ctx.lineWidth = Math.max(1.5, sqSize * 0.03 * (1 - t * 0.5));
    ctx.stroke();
    ctx.restore();
  }

  // Coordinates along left and bottom edges
  if (config.showCoordinates) {
    const coordFont = Math.max(12, Math.round(sqSize * 0.175));
    ctx.font = `700 ${coordFont}px ${FONT_SANS}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let row = 0; row < 8; row++) {
      const isLight = row % 2 === 0;
      const rankLabel = String(config.orientation === 'white' ? 8 - row : row + 1);
      ctx.fillStyle = isLight ? theme.coordOnLight : theme.coordOnDark;
      ctx.fillText(rankLabel, x + sqSize * 0.07, y + row * sqSize + sqSize * 0.06);
    }
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'right';
    for (let col = 0; col < 8; col++) {
      const isLight = (7 + col) % 2 === 0;
      const fileIdx = config.orientation === 'white' ? col : 7 - col;
      const fileLabel = String.fromCharCode(97 + fileIdx);
      ctx.fillStyle = isLight ? theme.coordOnLight : theme.coordOnDark;
      ctx.fillText(fileLabel, x + (col + 1) * sqSize - sqSize * 0.07, y + size - sqSize * 0.05);
    }
  }

  // Draw pieces
  const drawPieceAt = (
    code: PieceCode,
    px: number,
    py: number,
    lifted = false,
    scale = 1,
    liftOffsetY = 0,
    shadowBoost = 1,
  ) => {
    const pad = sqSize * 0.05;
    const baseDrawSize = sqSize - pad * 2;
    const drawSize = baseDrawSize * scale;
    const cx = px + sqSize / 2;
    const cy = py + sqSize / 2 + liftOffsetY;
    const drawX = cx - drawSize / 2;
    const drawY = cy - drawSize / 2;
    const img = pieces?.[code];
    if (img) {
      if (lifted) {
        ctx.save();
        ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.55, 0.38 * shadowBoost)})`;
        ctx.shadowBlur = sqSize * 0.16 * shadowBoost;
        ctx.shadowOffsetY = sqSize * 0.07 * shadowBoost;
        ctx.drawImage(img, drawX, drawY, drawSize, drawSize);
        ctx.restore();
      } else {
        ctx.drawImage(img, drawX, drawY, drawSize, drawSize);
      }
    }
  };

  const isAnimating = slideProgress < 1 && step.slides.length > 0;
  const animatedToSquares = new Set(isAnimating ? step.slides.map((s) => s.to) : []);
  const landedToSquares = new Set(!isAnimating ? step.slides.map((s) => s.to) : []);
  const settleScale =
    fx && !isAnimating && sinceLandMs >= 0 && sinceLandMs <= 120
      ? 1 - 0.025 * Math.sin(Math.PI * (sinceLandMs / 120))
      : 1;

  // FX: Checkmate spotlight — gently dim non-participating squares after mating move lands
  const mateSpotlightActive = fx && step.isCheckmate && sinceLandMs >= 0;
  const mateFade = mateSpotlightActive ? easeOut(Math.min(1, sinceLandMs / 360)) : 0;
  const mateSpotSquares = new Set<string>();
  if (mateSpotlightActive) {
    if (step.checkKingSquare) mateSpotSquares.add(step.checkKingSquare);
    if (lastTo) mateSpotSquares.add(lastTo);
  }

  // Draw static pieces from current board (excluding currently sliding destination squares)
  for (const [sq, code] of Object.entries(step.board)) {
    if (animatedToSquares.has(sq)) continue;
    if (mateSpotlightActive && mateSpotSquares.has(sq)) continue;
    const { col, row } = squareToGrid(sq, config.orientation);
    const sc = landedToSquares.has(sq) ? settleScale : 1;
    drawPieceAt(code, x + col * sqSize, y + row * sqSize, false, sc);
  }

  // Apply subtle dim across non-spotlight squares on checkmate, then draw mating piece & mated king crisp on top
  if (mateSpotlightActive && mateFade > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(10, 9, 8, ${0.26 * mateFade})`;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const fileIdx = config.orientation === 'white' ? col : 7 - col;
        const rankNum = config.orientation === 'white' ? 8 - row : row + 1;
        const sqName = `${String.fromCharCode(97 + fileIdx)}${rankNum}`;
        if (!mateSpotSquares.has(sqName)) {
          ctx.fillRect(x + col * sqSize, y + row * sqSize, sqSize + 0.5, sqSize + 0.5);
        }
      }
    }
    // Crisp subtle frame highlights on mated king and mating piece
    if (step.checkKingSquare) {
      const { col, row } = squareToGrid(step.checkKingSquare, config.orientation);
      ctx.strokeStyle = `rgba(235, 68, 62, ${0.72 * mateFade})`;
      ctx.lineWidth = Math.max(2, sqSize * 0.03);
      ctx.strokeRect(
        x + col * sqSize + ctx.lineWidth / 2,
        y + row * sqSize + ctx.lineWidth / 2,
        sqSize - ctx.lineWidth,
        sqSize - ctx.lineWidth,
      );
    }
    if (lastTo) {
      const { col, row } = squareToGrid(lastTo, config.orientation);
      ctx.strokeStyle = `rgba(230, 184, 76, ${0.68 * mateFade})`;
      ctx.lineWidth = Math.max(2, sqSize * 0.03);
      ctx.strokeRect(
        x + col * sqSize + ctx.lineWidth / 2,
        y + row * sqSize + ctx.lineWidth / 2,
        sqSize - ctx.lineWidth,
        sqSize - ctx.lineWidth,
      );
    }
    ctx.restore();

    for (const sq of mateSpotSquares) {
      const code = step.board[sq];
      if (!code || animatedToSquares.has(sq)) continue;
      const { col, row } = squareToGrid(sq, config.orientation);
      const sc = landedToSquares.has(sq) ? settleScale : 1;
      drawPieceAt(code, x + col * sqSize, y + row * sqSize, false, sc);
    }
  }

  // Keep captured piece visible on square until moving piece arrives (~72%)
  if (isAnimating && step.capturedSquare && step.capturedPiece && slideProgress < 0.72) {
    const { col, row } = squareToGrid(step.capturedSquare, config.orientation);
    ctx.save();
    if (slideProgress > 0.52) {
      ctx.globalAlpha = Math.max(0, 1 - (slideProgress - 0.52) / 0.2);
    }
    drawPieceAt(step.capturedPiece, x + col * sqSize, y + row * sqSize);
    ctx.restore();
  }

  // Draw sliding pieces on top
  if (isAnimating) {
    const arch = fx ? Math.sin(Math.PI * slideProgress) : 0;
    const slideScale = fx ? 1 + 0.08 * arch : 1;
    const liftY = fx ? -sqSize * 0.045 * arch : 0;
    const shadowBoost = fx ? 1 + 0.45 * arch : 1;
    for (const slide of step.slides) {
      const fromG = squareToGrid(slide.from, config.orientation);
      const toG = squareToGrid(slide.to, config.orientation);
      const curCol = fromG.col + (toG.col - fromG.col) * slideProgress;
      const curRow = fromG.row + (toG.row - fromG.row) * slideProgress;
      // Show original piece during promotion slide until arrival
      const movingCode =
        slideProgress < 0.85 && prevStep.board[slide.from] ? prevStep.board[slide.from] : slide.piece;
      drawPieceAt(movingCode, x + curCol * sqSize, y + curRow * sqSize, true, slideScale, liftY, shadowBoost);
    }
  }

  // FX: Soft halo + 4-point star glint for Promotions, Brilliant (!!), and Great (!) moves
  const isGlintMove =
    step.isPromotion || step.quality === 'brilliant' || step.quality === 'great';
  if (fx && isGlintMove && lastTo && sinceLandMs >= 0 && sinceLandMs <= 520) {
    const t = sinceLandMs / 520;
    const eased = easeOut(t);
    const { col, row } = squareToGrid(lastTo, config.orientation);
    const cx = x + (col + 0.5) * sqSize;
    const cy = y + (row + 0.5) * sqSize;
    const rgb = step.isPromotion
      ? '230, 184, 76'
      : step.quality === 'brilliant'
        ? '27, 173, 166'
        : '92, 139, 176';
    const starHex = step.isPromotion
      ? '#f7dc88'
      : step.quality === 'brilliant'
        ? '#7ff0e9'
        : '#a9d0f5';

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, sqSize * (0.22 + 0.4 * eased), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${rgb}, ${0.58 * (1 - t)})`;
    ctx.lineWidth = Math.max(1.5, sqSize * 0.032 * (1 - t * 0.55));
    ctx.stroke();
    ctx.restore();

    const starPhase = Math.sin(Math.PI * t);
    const starR = sqSize * 0.16 * starPhase;
    drawFourPointStar(
      ctx,
      x + (col + 0.8) * sqSize,
      y + (row + 0.2) * sqSize,
      starR,
      starR * 0.3,
      starHex,
      0.92 * starPhase,
    );
  }

  // Move quality badge on destination square
  if (config.showMoveBadges && lastTo && slideProgress >= 0.65) {
    const badge = getQualityBadgeStyle(step.quality, step.isCheckmate);
    if (badge) {
      const { col, row } = squareToGrid(lastTo, config.orientation);
      const bAlpha = Math.min(1, (slideProgress - 0.65) / 0.35);
      const r = sqSize * 0.2;
      const bx = x + (col + 1) * sqSize - r * 0.95;
      const by = y + row * sqSize + r * 0.95;
      ctx.save();
      ctx.globalAlpha = bAlpha;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fillStyle = badge.bg;
      ctx.fill();
      ctx.lineWidth = Math.max(2, sqSize * 0.022);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = badge.fg;
      ctx.font = `800 ${Math.round(r * 1.15)}px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.glyph, bx, by + 1);
      ctx.restore();
    }
  }

  ctx.restore(); // end board clip

  // Subtle crisp border around board
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawHorizontalEvalBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  evalPct: number,
  evalLabel: string,
  orientation: 'white' | 'black',
) {
  const radius = h / 2;
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  // Dark side base
  ctx.fillStyle = '#33312d';
  ctx.fillRect(x, y, w, h);

  // White fill (left-to-right if White on bottom, right-to-left if flipped so it matches board feel)
  const whiteW = (Math.max(0, Math.min(100, evalPct)) / 100) * w;
  ctx.fillStyle = '#ece9e1';
  if (orientation === 'white') {
    ctx.fillRect(x, y, whiteW, h);
  } else {
    ctx.fillRect(x + w - whiteW, y, whiteW, h);
  }

  // Center equality tick
  ctx.fillStyle = 'rgba(216, 155, 40, 0.85)';
  ctx.fillRect(x + w / 2 - 1.5, y, 3, h);

  // Eval readout pill inside the dominant side
  const fontSize = Math.max(14, Math.round(h * 0.62));
  ctx.font = `700 ${fontSize}px ${FONT_MONO}`;
  ctx.textBaseline = 'middle';
  const whiteAhead = evalPct >= 50;
  if (orientation === 'white') {
    if (whiteAhead) {
      ctx.fillStyle = '#1d1c19';
      ctx.textAlign = 'left';
      ctx.fillText(evalLabel, x + 14, y + h / 2 + 1);
    } else {
      ctx.fillStyle = '#f0ede6';
      ctx.textAlign = 'right';
      ctx.fillText(evalLabel, x + w - 14, y + h / 2 + 1);
    }
  } else {
    if (whiteAhead) {
      ctx.fillStyle = '#1d1c19';
      ctx.textAlign = 'right';
      ctx.fillText(evalLabel, x + w - 14, y + h / 2 + 1);
    } else {
      ctx.fillStyle = '#f0ede6';
      ctx.textAlign = 'left';
      ctx.fillText(evalLabel, x + 14, y + h / 2 + 1);
    }
  }
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawVerticalEvalBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  evalPct: number,
  evalLabel: string,
  orientation: 'white' | 'black',
) {
  const radius = Math.min(10, w / 2);
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  ctx.fillStyle = '#33312d';
  ctx.fillRect(x, y, w, h);

  const whiteH = (Math.max(0, Math.min(100, evalPct)) / 100) * h;
  ctx.fillStyle = '#ece9e1';
  if (orientation === 'white') {
    ctx.fillRect(x, y + h - whiteH, w, whiteH);
  } else {
    ctx.fillRect(x, y, w, whiteH);
  }

  // Midline
  ctx.fillStyle = 'rgba(216, 155, 40, 0.85)';
  ctx.fillRect(x, y + h / 2 - 1.5, w, 3);

  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Score readout above or below bar
  ctx.font = `700 ${Math.max(13, Math.round(w * 0.42))}px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#d6d2c9';
  ctx.fillText(evalLabel, x + w / 2, y - 8);
  ctx.restore();
}

function getPlayerOutcome(
  result: string,
  color: 'white' | 'black',
): 'win' | 'loss' | 'draw' | null {
  const r = (result || '').trim();
  if (r === '1/2-1/2' || r === '½-½') return 'draw';
  if (r === '1-0') return color === 'white' ? 'win' : 'loss';
  if (r === '0-1') return color === 'black' ? 'win' : 'loss';
  return null;
}

function drawPlayerBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    color: 'white' | 'black';
    name: string;
    elo: number | null;
    clockSec: number | null;
    showClock: boolean;
    isActiveTurn: boolean;
    materialAdvantage: number;
    captured: PieceCode[];
    showMaterial: boolean;
    pieces: PieceImageMap | null;
    theme: BoardTheme;
    outcome: 'win' | 'loss' | 'draw' | null;
    resultProgress: number;
  },
) {
  const cy = y + h / 2;
  const showOutcome = opts.outcome !== null && opts.resultProgress > 0.01;

  // Color swatch
  const swatchSize = Math.round(h * 0.48);
  const swatchX = x;
  const swatchY = cy - swatchSize / 2;
  ctx.save();
  drawRoundedRect(ctx, swatchX, swatchY, swatchSize, swatchSize, 6);
  ctx.fillStyle = opts.color === 'white' ? '#f2efe9' : '#2a2824';
  ctx.fill();
  const swatchBorder = showOutcome
    ? opts.outcome === 'win'
      ? '#73b12c'
      : opts.outcome === 'loss'
        ? '#e05252'
        : '#a09a90'
    : opts.isActiveTurn
      ? opts.theme.accent
      : 'rgba(255,255,255,0.28)';
  ctx.strokeStyle = swatchBorder;
  ctx.lineWidth = showOutcome || opts.isActiveTurn ? 3 : 1.5;
  ctx.stroke();
  ctx.restore();

  // Right-edge-aligned Result badge (fades/slides in at outro without covering the board)
  let rightEdge = x + w;
  if (showOutcome && opts.outcome) {
    const p = opts.resultProgress;
    const badgeSpec =
      opts.outcome === 'win'
        ? { text: '1 · WIN', bg: 'rgba(98, 153, 36, 0.28)', border: '#73b12c', dot: '#86d136', fg: '#eefae0' }
        : opts.outcome === 'loss'
          ? { text: '0 · LOSS', bg: 'rgba(204, 68, 68, 0.26)', border: '#e05252', dot: '#f06464', fg: '#fde8e8' }
          : { text: '½ · DRAW', bg: 'rgba(152, 147, 138, 0.24)', border: '#a39e95', dot: '#c2bdb4', fg: '#ece9e1' };

    const badgeFont = Math.round(h * 0.36);
    ctx.save();
    ctx.font = `800 ${badgeFont}px ${FONT_MONO}`;
    const textW = ctx.measureText(badgeSpec.text).width;
    const dotR = Math.max(4, Math.round(h * 0.085));
    const padX = Math.round(h * 0.26);
    const dotGap = Math.round(h * 0.14);
    const badgeW = Math.ceil(padX * 2 + dotR * 2 + dotGap + textW);
    const badgeH = Math.round(h * 0.76);
    const slideOffset = Math.round((1 - p) * 14);
    const badgeX = x + w - badgeW + slideOffset;
    const badgeY = cy - badgeH / 2;

    ctx.globalAlpha = p;
    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 8);
    ctx.fillStyle = badgeSpec.bg;
    ctx.fill();
    ctx.strokeStyle = badgeSpec.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Status indicator dot
    ctx.beginPath();
    ctx.arc(badgeX + padX + dotR, cy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = badgeSpec.dot;
    ctx.fill();

    // Label
    ctx.fillStyle = badgeSpec.fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeSpec.text, badgeX + padX + dotR * 2 + dotGap, cy + 1);
    ctx.restore();

    rightEdge = x + w - Math.round((badgeW + 12) * p);
  }

  // Clock box on the right (glides smoothly left of the result badge if both are shown)
  const clockStr = opts.showClock ? formatClock(opts.clockSec) : '';
  if (clockStr) {
    const clkFont = Math.round(h * 0.42);
    ctx.font = `700 ${clkFont}px ${FONT_MONO}`;
    const clkW = Math.max(Math.round(h * 2.1), Math.ceil(ctx.measureText(clockStr).width + 32));
    const clkH = Math.round(h * 0.78);
    const clkX = rightEdge - clkW;
    const clkY = cy - clkH / 2;

    ctx.save();
    drawRoundedRect(ctx, clkX, clkY, clkW, clkH, 8);
    ctx.fillStyle = opts.isActiveTurn ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = opts.isActiveTurn ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = opts.isActiveTurn ? '#ffffff' : '#9c968d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clockStr, clkX + clkW / 2, cy + 1);
    ctx.restore();

    rightEdge = clkX - 16;
  }

  // Player name + ELO + Material
  const textStartX = swatchX + swatchSize + 14;
  const nameFont = Math.round(h * 0.44);
  const eloFont = Math.round(h * 0.34);

  let curX = textStartX;
  ctx.save();
  ctx.font = `700 ${nameFont}px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const eloStr = opts.elo ? `(${opts.elo})` : '';
  const matStr = opts.showMaterial && opts.materialAdvantage > 0 ? `+${opts.materialAdvantage}` : '';

  ctx.font = `600 ${eloFont}px ${FONT_MONO}`;
  const eloW = eloStr ? ctx.measureText(eloStr).width + 10 : 0;
  const matW = matStr ? ctx.measureText(matStr).width + 14 : 0;

  ctx.font = `700 ${nameFont}px ${FONT_SANS}`;
  const maxNameW = Math.max(80, rightEdge - curX - eloW - matW - 8);
  const displayName = truncateText(ctx, opts.name, maxNameW);
  ctx.fillStyle = '#f2efe9';
  ctx.fillText(displayName, curX, cy + 1);
  curX += ctx.measureText(displayName).width + 10;

  if (eloStr) {
    ctx.font = `600 ${eloFont}px ${FONT_MONO}`;
    ctx.fillStyle = '#98938a';
    ctx.fillText(eloStr, curX, cy + 2);
    curX += eloW;
  }

  // Mini captured piece silhouettes if space allows
  if (opts.showMaterial && opts.pieces && opts.captured.length > 0) {
    const iconSz = Math.round(h * 0.38);
    const stepPx = Math.round(iconSz * 0.62);
    const available = rightEdge - curX - matW - 6;
    const maxIcons = Math.min(opts.captured.length, Math.max(0, Math.floor(available / stepPx)));
    if (maxIcons > 0) {
      ctx.globalAlpha = 0.85;
      for (let i = 0; i < maxIcons; i++) {
        const img = opts.pieces[opts.captured[i]];
        if (img) {
          ctx.drawImage(img, curX, cy - iconSz / 2, iconSz, iconSz);
          curX += stepPx;
        }
      }
      curX += iconSz * 0.45;
      ctx.globalAlpha = 1;
    }
  }

  if (matStr) {
    ctx.font = `700 ${eloFont}px ${FONT_MONO}`;
    ctx.fillStyle = '#a5d66b';
    ctx.fillText(matStr, curX, cy + 1);
  }
  ctx.restore();
}

function drawSparkline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  timeline: ShortTimeline,
  frame: ShortFrameState,
  theme: BoardTheme,
) {
  const { steps } = timeline;
  if (steps.length < 2) return;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.clip();

  const padX = 14;
  const padY = 10;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const midY = y + padY + innerH / 2;

  // Equality dashed line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x + padX, midY);
  ctx.lineTo(x + w - padX, midY);
  ctx.stroke();
  ctx.setLineDash([]);

  const maxIdx = steps.length - 1;
  const xFor = (i: number) => x + padX + (i / maxIdx) * innerW;
  const yFor = (pct: number) => y + padY + (1 - Math.max(0, Math.min(100, pct)) / 100) * innerH;

  // Faint full curve preview
  ctx.beginPath();
  for (let i = 0; i < steps.length; i++) {
    const px = xFor(i);
    const py = yFor(steps[i].evalPct);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Active progressed curve up to current frame
  const exactIdx = Math.min(maxIdx, frame.stepIndex);
  const curX = xFor(exactIdx);
  const curY = yFor(frame.evalPct);

  // Fill under active curve relative to midline
  ctx.beginPath();
  ctx.moveTo(xFor(0), midY);
  for (let i = 0; i <= exactIdx; i++) {
    const px = xFor(i);
    const py = i === exactIdx ? curY : yFor(steps[i].evalPct);
    ctx.lineTo(px, py);
  }
  ctx.lineTo(curX, midY);
  ctx.closePath();
  const areaGrad = ctx.createLinearGradient(0, y + padY, 0, y + h - padY);
  areaGrad.addColorStop(0, 'rgba(240, 237, 230, 0.28)');
  areaGrad.addColorStop(0.5, 'rgba(240, 237, 230, 0.04)');
  areaGrad.addColorStop(1, 'rgba(80, 140, 220, 0.22)');
  ctx.fillStyle = areaGrad;
  ctx.fill();

  // Crisp active stroke
  ctx.beginPath();
  for (let i = 0; i <= exactIdx; i++) {
    const px = xFor(i);
    const py = i === exactIdx ? curY : yFor(steps[i].evalPct);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = '#f2efe9';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Playhead dot
  ctx.beginPath();
  ctx.arc(curX, curY, 6, 0, Math.PI * 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.restore();
}

function drawMovePill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  h: number,
  frame: ShortFrameState,
  config: ShortConfig,
) {
  const { step } = frame;
  const moveNum = step.ply > 0 ? Math.ceil(step.ply / 2) : 0;
  const dots = step.ply > 0 ? (step.ply % 2 === 1 ? '.' : '...') : '';
  const mainLabel = step.moveSan ? `${moveNum}${dots} ${step.moveSan}` : 'Starting Position';

  const badge = config.showMoveBadges ? getQualityBadgeStyle(step.quality, step.isCheckmate) : null;
  const extraTag = step.isTurningPoint
    ? 'Turning Point'
    : badge
      ? badge.label
      : null;

  const fontSize = Math.round(h * 0.5);
  const tagFontSize = Math.round(h * 0.36);

  ctx.save();
  ctx.font = `700 ${fontSize}px ${FONT_MONO}`;
  const mainW = ctx.measureText(mainLabel).width;
  ctx.font = `700 ${tagFontSize}px ${FONT_SANS}`;
  const tagW = extraTag ? ctx.measureText(extraTag).width + 22 : 0;

  const totalW = mainW + (extraTag ? tagW + 18 : 0) + 42;
  const x = cx - totalW / 2;

  drawRoundedRect(ctx, x, y, totalW, h, h / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `700 ${fontSize}px ${FONT_MONO}`;
  ctx.fillStyle = '#f5f2eb';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(mainLabel, x + 21, y + h / 2 + 1);

  if (extraTag) {
    const pillX = x + 21 + mainW + 14;
    const pillH = Math.round(h * 0.64);
    const pillY = y + (h - pillH) / 2;
    drawRoundedRect(ctx, pillX, pillY, tagW, pillH, pillH / 2);
    ctx.fillStyle = step.isTurningPoint ? '#d89b28' : badge?.bg || '#3692e7';
    ctx.fill();

    ctx.font = `700 ${tagFontSize}px ${FONT_SANS}`;
    ctx.fillStyle = step.isTurningPoint ? '#161512' : badge?.fg || '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(extraTag, pillX + tagW / 2, pillY + pillH / 2 + 1);
  }
  ctx.restore();
}

function drawNoteCaption(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  maxH: number,
  text: string,
  fontSize: number,
) {
  if (!text) return;
  ctx.save();
  ctx.font = `500 ${fontSize}px ${FONT_SANS}`;
  const lineH = Math.round(fontSize * 1.35);
  const maxLines = Math.max(1, Math.min(3, Math.floor((maxH - 22) / lineH)));
  const lines = wrapTextLines(ctx, text, w - 36, maxLines);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }
  const boxH = Math.min(maxH, lines.length * lineH + 22);
  drawRoundedRect(ctx, x, y, w, boxH, 12);
  ctx.fillStyle = 'rgba(20, 19, 17, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#ece9e1';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let ty = y + 11;
  for (const ln of lines) {
    ctx.fillText(ln, x + w / 2, ty);
    ty += lineH;
  }
  ctx.restore();
}

export function renderShortFrame(
  ctx: CanvasRenderingContext2D,
  timeline: ShortTimeline,
  frame: ShortFrameState,
  pieces: PieceImageMap | null,
  config: ShortConfig,
) {
  const spec = ASPECT_SPECS[config.aspect];
  const theme = BOARD_THEMES[config.theme];
  const { width: W, height: H } = spec;

  ctx.save();
  drawBackground(ctx, W, H, theme);

  const topColor: 'white' | 'black' = config.orientation === 'white' ? 'black' : 'white';
  const bottomColor: 'white' | 'black' = config.orientation === 'white' ? 'white' : 'black';

  const makePlayerOpts = (color: 'white' | 'black') => ({
    color,
    name: color === 'white' ? timeline.whiteName : timeline.blackName,
    elo: color === 'white' ? timeline.whiteElo : timeline.blackElo,
    clockSec: color === 'white' ? frame.step.whiteClockSec : frame.step.blackClockSec,
    showClock: config.showClocks && timeline.hasAnyClock,
    isActiveTurn: (color === 'white') === frame.step.turnWhite && frame.outroProgress === 0,
    materialAdvantage:
      color === 'white' ? Math.max(0, frame.step.materialDiff) : Math.max(0, -frame.step.materialDiff),
    captured: color === 'white' ? frame.step.whiteCaptured : frame.step.blackCaptured,
    showMaterial: config.showMaterial,
    pieces,
    theme,
    outcome: config.showResultCard ? getPlayerOutcome(timeline.result, color) : null,
    resultProgress: config.showResultCard ? frame.outroProgress : 0,
  });

  const headlineText = config.customTitle.trim() || timeline.openingLabel;
  const subMetaParts = [
    config.customTitle.trim() ? timeline.openingLabel : '',
    timeline.metaLabel,
  ].filter(Boolean);
  const subMetaText = subMetaParts.join(' · ');

  const showEval = config.showEvalBar && timeline.hasAnyEval;
  const showSpark = config.showSparkline && timeline.hasAnyEval && timeline.steps.length > 2;

  if (config.aspect === 'vertical') {
    // ── 9:16 Vertical Short (1080 × 1920) ────────────────────────────────────
    const margin = 40;
    const contentW = W - margin * 2; // 1000px
    const boardSize = contentW; // 1000 × 1000
    const boardX = margin;

    const evalBlockH = showEval ? 58 : 0; // 34 bar + 24 gap
    const topPlayerH = 66;
    const topPlayerGap = 18;
    const aboveBoardH = evalBlockH + topPlayerH + topPlayerGap;
    const movePillBlockH = config.showMoveNotation ? 18 + 56 : 0;
    const belowBoardH =
      18 +
      66 +
      movePillBlockH +
      (showSpark ? 20 + 110 : 0) +
      (config.showNotes && timeline.hasAnyNote ? 14 + 118 : 0);

    let boardY = 468;
    if (config.showHeader) {
      // Header block (y: 120..285)
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `800 44px ${FONT_SANS}`;
      ctx.fillStyle = '#f5f2eb';
      const titleLines = wrapTextLines(ctx, headlineText, contentW - 20, 2);
      let headerY = titleLines.length === 1 ? 168 : 138;
      for (const ln of titleLines) {
        ctx.fillText(ln, W / 2, headerY);
        headerY += 54;
      }
      if (subMetaText) {
        ctx.font = `600 24px ${FONT_SANS}`;
        ctx.fillStyle = '#9e988e';
        ctx.fillText(truncateText(ctx, subMetaText, contentW - 20), W / 2, headerY + 8);
      }
      ctx.restore();
    } else {
      // Vertically center the stack cleanly when header is hidden
      const stackH = aboveBoardH + boardSize + belowBoardH;
      const stackTop = Math.max(96, Math.round((H - stackH) / 2));
      boardY = stackTop + aboveBoardH;
    }

    const topPlayerY = boardY - topPlayerGap - topPlayerH;
    const evalY = topPlayerY - 58;

    // Horizontal eval bar above top player
    if (showEval) {
      drawHorizontalEvalBar(ctx, boardX, evalY, boardSize, 34, frame.evalPct, frame.step.evalLabel, config.orientation);
    }

    // Top player bar
    drawPlayerBar(ctx, boardX, topPlayerY, boardSize, topPlayerH, makePlayerOpts(topColor));

    // Main Board
    drawBoard(ctx, boardX, boardY, boardSize, frame, pieces, theme, config);

    // Bottom player bar
    const bottomPlayerY = boardY + boardSize + 18;
    drawPlayerBar(ctx, boardX, bottomPlayerY, boardSize, 66, makePlayerOpts(bottomColor));

    let belowCursorY = bottomPlayerY + 66;

    // Optional Move Notation pill
    if (config.showMoveNotation) {
      drawMovePill(ctx, W / 2, belowCursorY + 18, 56, frame, config);
      belowCursorY += 18 + 56;
    }

    // Eval Sparkline
    if (showSpark) {
      drawSparkline(ctx, boardX, belowCursorY + 20, boardSize, 110, timeline, frame, theme);
      belowCursorY += 20 + 110;
    }

    // Optional Move Note Caption
    if (config.showNotes && frame.step.noteText) {
      drawNoteCaption(ctx, boardX, belowCursorY + 14, boardSize, 118, frame.step.noteText, 24);
    }

    // Subtle progress bar at very bottom
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, H - 6, W, 6);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, H - 6, W * frame.overallProgress, 6);
  } else if (config.aspect === 'square') {
    // ── 1:1 Square (1080 × 1080) ─────────────────────────────────────────────
    const hasBottomStrip = config.showMoveNotation || (config.showNotes && timeline.hasAnyNote);
    const boardSize = config.showHeader ? 804 : hasBottomStrip ? 840 : 860;
    const evalW = showEval ? 30 : 0;
    const evalGap = showEval ? 16 : 0;
    const totalGroupW = evalW + evalGap + boardSize;
    const groupX = Math.round((W - totalGroupW) / 2);
    const boardX = groupX + evalW + evalGap;
    const boardY = config.showHeader ? 148 : hasBottomStrip ? 104 : 106;

    if (config.showHeader) {
      // Compact header
      ctx.save();
      ctx.font = `700 28px ${FONT_SANS}`;
      ctx.fillStyle = '#f5f2eb';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, headlineText, 640), boardX, 46);
      if (subMetaText) {
        ctx.font = `500 18px ${FONT_SANS}`;
        ctx.fillStyle = '#98938a';
        ctx.textAlign = 'right';
        ctx.fillText(truncateText(ctx, subMetaText, 300), boardX + boardSize, 46);
      }
      ctx.restore();
    }

    if (showEval) {
      drawVerticalEvalBar(ctx, groupX, boardY, evalW, boardSize, frame.evalPct, frame.step.evalLabel, config.orientation);
    }

    drawPlayerBar(ctx, boardX, boardY - 66, boardSize, 54, makePlayerOpts(topColor));
    drawBoard(ctx, boardX, boardY, boardSize, frame, pieces, theme, config);
    drawPlayerBar(ctx, boardX, boardY + boardSize + 14, boardSize, 54, makePlayerOpts(bottomColor));

    // Bottom strip: Move note or optional Move notation pill
    if (config.showNotes && frame.step.noteText) {
      drawNoteCaption(ctx, boardX, boardY + boardSize + 74, boardSize, 50, frame.step.noteText, 18);
    } else if (config.showMoveNotation) {
      drawMovePill(ctx, boardX + boardSize / 2, boardY + boardSize + 74, 42, frame, config);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, H - 5, W, 5);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, H - 5, W * frame.overallProgress, 5);
  } else {
    // ── 16:9 Landscape (1920 × 1080) ─────────────────────────────────────────
    const boardSize = 896;
    const evalW = showEval ? 36 : 0;
    const evalGap = showEval ? 22 : 0;
    const hasRightPanel =
      config.showHeader ||
      config.showMoveNotation ||
      showSpark ||
      (config.showNotes && timeline.hasAnyNote);
    const totalBoardGroupW = evalW + evalGap + boardSize;
    const leftPad = hasRightPanel ? 68 : Math.round((W - totalBoardGroupW) / 2);
    const boardX = leftPad + evalW + evalGap;
    const boardY = 92;

    if (showEval) {
      drawVerticalEvalBar(ctx, leftPad, boardY, evalW, boardSize, frame.evalPct, frame.step.evalLabel, config.orientation);
    }

    drawPlayerBar(ctx, boardX, 24, boardSize, 56, makePlayerOpts(topColor));
    drawBoard(ctx, boardX, boardY, boardSize, frame, pieces, theme, config);
    drawPlayerBar(ctx, boardX, boardY + boardSize + 12, boardSize, 56, makePlayerOpts(bottomColor));

    if (hasRightPanel) {
      // Right editorial column
      const panelX = boardX + boardSize + 64;
      const panelW = W - panelX - 68;

      let cursorY: number;
      if (config.showHeader) {
        ctx.save();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `800 42px ${FONT_SANS}`;
        ctx.fillStyle = '#f5f2eb';
        const titleLines = wrapTextLines(ctx, headlineText, panelW, 2);
        let py = 110;
        for (const ln of titleLines) {
          ctx.fillText(ln, panelX, py);
          py += 52;
        }
        if (subMetaText) {
          ctx.font = `600 22px ${FONT_SANS}`;
          ctx.fillStyle = '#98938a';
          ctx.fillText(truncateText(ctx, subMetaText, panelW), panelX, py + 8);
          py += 46;
        }
        if (timeline.flowLabel) {
          py += 10;
          ctx.font = `700 20px ${FONT_SANS}`;
          const flowW = Math.min(panelW, ctx.measureText(timeline.flowLabel).width + 32);
          drawRoundedRect(ctx, panelX, py, flowW, 38, 19);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fill();
          ctx.fillStyle = '#d8d4cb';
          ctx.textBaseline = 'middle';
          ctx.fillText(truncateText(ctx, timeline.flowLabel, flowW - 24), panelX + 16, py + 20);
          py += 56;
        }
        ctx.restore();
        cursorY = Math.max(py + 28, 330);
      } else {
        const rightStackH =
          (config.showMoveNotation ? 64 : 0) +
          (showSpark ? (config.showMoveNotation ? 32 : 0) + 180 : 0) +
          (config.showNotes && timeline.hasAnyNote
            ? (config.showMoveNotation || showSpark ? 30 : 0) + 180
            : 0);
        cursorY = Math.round((H - rightStackH) / 2);
      }

      if (config.showMoveNotation) {
        drawMovePill(ctx, panelX + panelW / 2, cursorY, 64, frame, config);
        cursorY += 64 + 32;
      }

      if (showSpark) {
        drawSparkline(ctx, panelX, cursorY, panelW, 180, timeline, frame, theme);
        cursorY += 180 + 30;
      }

      if (config.showNotes && frame.step.noteText) {
        drawNoteCaption(ctx, panelX, cursorY, panelW, 180, frame.step.noteText, 24);
      }
    }

    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, H - 6, W, 6);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, H - 6, W * frame.overallProgress, 6);
  }

  ctx.restore();
}
