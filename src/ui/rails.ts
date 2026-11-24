import Phaser from 'phaser';
import { COLOR } from './theme';

export interface Pt {
  x: number;
  y: number;
}

export interface Route {
  pts: Pt[];
  cum: number[];
  total: number;
}

export const TRUNK_X = 270;
export const FORK_Y = 620;
export const LANE_TOP_Y = 470;

/** Маршрут: стовбур знизу → S-подібна стрілка → пряма вгору за край екрана. */
export function buildRoute(laneX: number): Route {
  const pts: Pt[] = [];
  for (let y = 1000; y > FORK_Y; y -= 10) pts.push({ x: TRUNK_X, y });
  const p0 = { x: TRUNK_X, y: FORK_Y };
  const c1 = { x: TRUNK_X, y: 545 };
  const c2 = { x: laneX, y: 545 };
  const p3 = { x: laneX, y: LANE_TOP_Y };
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y,
    });
  }
  for (let y = LANE_TOP_Y - 10; y >= -400; y -= 10) pts.push({ x: laneX, y });
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, cum, total: cum[cum.length - 1] };
}

/** Точка на маршруті за пройденою відстанню; angle — поворот спрайта, що «дивиться вгору». */
export function pointAt(r: Route, dist: number): Pt & { angle: number } {
  const d = Phaser.Math.Clamp(dist, 0, r.total);
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i] < d) i++;
  const a = r.pts[i - 1];
  const b = r.pts[i];
  const seg = r.cum[i] - r.cum[i - 1] || 1;
  const t = (d - r.cum[i - 1]) / seg;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2 };
}

/** Відстань уздовж маршруту до точки на стовбурі з координатою y. */
export function distAtTrunkY(y: number): number {
  return 1000 - y;
}

function offset(pts: Pt[], off: number): Pt[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x + (-(b.y - a.y) / len) * off, y: p.y + ((b.x - a.x) / len) * off };
  });
}

export function drawRoute(g: Phaser.GameObjects.Graphics, r: Route, active: boolean): void {
  g.lineStyle(6, COLOR.sleeper, 1);
  for (let d = 0; d < r.total; d += 26) {
    const p = pointAt(r, d);
    const nx = Math.cos(p.angle) * 20;
    const ny = Math.sin(p.angle) * 20;
    g.lineBetween(p.x - nx, p.y - ny, p.x + nx, p.y + ny);
  }
  g.lineStyle(active ? 5 : 4, active ? COLOR.rail : COLOR.railDim, 1);
  g.strokePoints(offset(r.pts, -12));
  g.strokePoints(offset(r.pts, 12));
}
