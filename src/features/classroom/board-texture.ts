import { highlightLevel, writeProgress, type BoardItem, type BoardState, type Shape } from "@/lib/animation";

// Draws the board state on a 2D canvas used as the board's texture. Text is
// revealed as it is "written"; shapes are traced progressively.

export const BOARD_PX = { width: 1280, height: 720 } as const;

const CHALK = "#f3f1e7";
const HIGHLIGHT = "rgba(250, 204, 21, 0.85)";
const SLATE = "#22392f";
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number, w: number, h: number, k: number) {
  ctx.save();
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = CHALK;
  const path = new Path2D();
  const s = Math.min(w, h);
  const cx = x + w / 2;
  const cy = y + h / 2;
  switch (shape) {
    case "triangle":
      path.moveTo(cx - s / 2, y + h);
      path.lineTo(cx, y);
      path.lineTo(cx + s / 2, y + h);
      path.closePath();
      break;
    case "right_triangle":
      path.moveTo(cx - s / 2, y);
      path.lineTo(cx - s / 2, y + h);
      path.lineTo(cx + s / 2, y + h);
      path.closePath();
      path.rect(cx - s / 2, y + h - 22, 22, 22);
      break;
    case "circle":
      path.arc(cx, cy, s / 2, -Math.PI / 2, Math.PI * 1.5);
      break;
    case "square":
      path.rect(cx - s / 2, cy - s / 2, s, s);
      break;
    case "rectangle":
      path.rect(x, y + h * 0.15, w, h * 0.7);
      break;
    case "arrow":
      path.moveTo(x, cy);
      path.lineTo(x + w, cy);
      path.moveTo(x + w - 28, cy - 18);
      path.lineTo(x + w, cy);
      path.lineTo(x + w - 28, cy + 18);
      break;
    case "axes":
      path.moveTo(x, y + h);
      path.lineTo(x + w, y + h);
      path.moveTo(x, y + h);
      path.lineTo(x, y);
      path.moveTo(x + 6, y + h - 10);
      path.bezierCurveTo(x + w * 0.35, y + h * 0.1, x + w * 0.6, y + h * 0.9, x + w * 0.95, y + h * 0.15);
      break;
    case "line":
      path.moveTo(x, y + h);
      path.lineTo(x + w, y);
      break;
  }
  // Trace progressively with a dash as long as the share already drawn.
  const total = 4 * (w + h);
  ctx.setLineDash([total * k, total]);
  ctx.stroke(path);
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function itemHeight(ctx: CanvasRenderingContext2D, item: BoardItem, width: number): number {
  if (item.kind === "shape") return 190;
  ctx.font = item.kind === "formula" ? `500 54px ${FONT}` : `400 44px ${FONT}`;
  return wrap(ctx, item.text, width).length * (item.kind === "formula" ? 66 : 56) + 18;
}

/** Draws the board; returns true while something is still being written or fading. */
export function drawBoard(ctx: CanvasRenderingContext2D, board: BoardState, t: number, title: string): boolean {
  const { width, height } = BOARD_PX;
  ctx.fillStyle = SLATE;
  ctx.fillRect(0, 0, width, height);
  // Faint chalk dust.
  const dust = ctx.createRadialGradient(width * 0.45, height * 0.4, 50, width / 2, height / 2, width * 0.7);
  dust.addColorStop(0, "rgba(255,255,255,0.05)");
  dust.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, width, height);

  const margin = 64;
  const inner = width - margin * 2;
  let animating = false;

  if (!board.items.length) {
    ctx.fillStyle = "rgba(243,241,231,0.35)";
    ctx.font = `400 40px ${FONT}`;
    ctx.fillText(title, margin, margin + 40);
    return false;
  }

  // Newest items at the bottom; older ones scroll off the top.
  const heights = board.items.map((i) => itemHeight(ctx, i, inner));
  let start = 0;
  let total = heights.reduce((a, b) => a + b, 0);
  while (total > height - margin * 2 && start < board.items.length - 1) total -= heights[start++];

  let y = margin;
  for (let i = start; i < board.items.length; i++) {
    const item = board.items[i];
    const k = writeProgress(item, t);
    const glow = highlightLevel(item, t);
    if (k < 1 || (glow > 0 && glow < 1) || (item.highlightAt !== null && t - item.highlightAt < 3400)) animating = true;
    if (k <= 0) continue;

    if (glow > 0) {
      ctx.fillStyle = `rgba(250, 204, 21, ${0.16 * glow})`;
      ctx.fillRect(margin - 16, y - 8, inner + 32, heights[i] - 4);
    }
    if (item.kind === "shape" && item.shape) {
      drawShape(ctx, item.shape, margin + 20, y + 10, 260, 160, k);
      if (item.text) {
        ctx.fillStyle = CHALK;
        ctx.font = `400 36px ${FONT}`;
        const shown = item.text.slice(0, Math.ceil(item.text.length * k));
        ctx.fillText(shown, margin + 320, y + 100);
      }
    } else {
      const formula = item.kind === "formula";
      ctx.font = formula ? `500 54px ${FONT}` : `400 44px ${FONT}`;
      ctx.fillStyle = CHALK;
      const lines = wrap(ctx, item.text, inner);
      let budget = Math.ceil([...item.text].length * k);
      let ly = y + (formula ? 54 : 44);
      for (const line of lines) {
        if (budget <= 0) break;
        const chars = [...line];
        ctx.fillText(chars.slice(0, budget).join(""), formula ? margin + 24 : margin, ly);
        budget -= chars.length + 1;
        ly += formula ? 66 : 56;
      }
      if (glow > 0) {
        ctx.strokeStyle = HIGHLIGHT;
        ctx.globalAlpha = glow;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(margin, y + heights[i] - 12);
        ctx.lineTo(margin + Math.min(inner, ctx.measureText(lines[0] ?? "").width + 40), y + heights[i] - 12);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    y += heights[i];
  }
  return animating;
}
