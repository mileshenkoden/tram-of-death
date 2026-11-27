import type Phaser from 'phaser';
import { ZOOM } from './theme';

/** Розрізняє тап і свайп: ≥ 40 px і переважно горизонтально. */
export class SwipeTracker {
  private down = { x: 0, y: 0 };

  press(p: Phaser.Input.Pointer): void {
    this.down = { x: p.x, y: p.y };
  }

  isSwipe(p: Phaser.Input.Pointer): boolean {
    const dx = (p.x - this.down.x) / ZOOM;
    const dy = (p.y - this.down.y) / ZOOM;
    return Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2;
  }

  /** Бік свайпу: ліворуч — колія А, праворуч — Б. */
  lane(p: Phaser.Input.Pointer): 'A' | 'B' {
    return p.x - this.down.x < 0 ? 'A' : 'B';
  }
}
