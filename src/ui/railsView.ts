import type Phaser from 'phaser';
import type { TrackId } from '../core/types';
import { buildRoute, drawRoute, type Route } from './rails';
import { LANE_X } from './rideConst';

/** Колії поїздки: маршрути й підсвітка активної. Для S3 тут додаватимуться стрілки розгалужень. */
export class RailsView {
  readonly routes: Record<TrackId, Route> = { A: buildRoute(LANE_X.A), B: buildRoute(LANE_X.B) };
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics();
  }

  /** Неактивна колія малюється під активною. */
  refresh(selected: string): void {
    this.g.clear();
    const order: TrackId[] = selected === 'A' ? ['B', 'A'] : ['A', 'B'];
    for (const t of order) drawRoute(this.g, this.routes[t], selected === t);
  }
}
