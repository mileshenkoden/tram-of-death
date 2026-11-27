import type { Tag, TrackId } from '../core/types';

/** Спільні координати сцени поїздки. */
export const LANE_X: Record<TrackId, number> = { A: 140, B: 400 };
export const TRAM_Y = 760;
export const TRACK_LETTER: Record<TrackId, string> = { A: 'А', B: 'Б' };
export const TAG_LABEL: Record<Tag, string> = { child: 'дитина', elderly: 'літня людина', pregnant: 'вагітна', kin: 'рідня', animal: 'тварина', self: 'це ти' };

/** Що компоненти поїздки беруть від сцени: чи був свайп, чи дилему вже розв'язано, як відкрити досьє. */
export interface RideHost {
  isSwipe(p: Phaser.Input.Pointer): boolean;
  isResolved(): boolean;
  openCard(title: string, body: string, subtitle?: string): void;
}
