import Phaser from 'phaser';
import { FOG_REVEAL_MS } from '../config/balance';
import { crowds } from '../gen/pools';
import type { Fog, Group, TrackId } from '../core/types';
import { LANE_X, type RideHost } from './rideConst';
import { COLOR, text } from './theme';

const LANE_W = 240;
const SIL = 0x4a4366;

/** Скільки осіб у сценарії. */
export function groupsCount(groups: Group[]): number {
  return groups.reduce((n, g) => n + (g.kind === 'person' ? 1 : g.count), 0);
}

/** Підпис кількості: «2», «6», «20+». */
export function countLabel(n: number): string {
  return n >= 20 ? '20+' : String(n);
}

/** Що можна сказати про схованих людей: лише типи натовпів, без осіб і досьє. */
function fogCardBody(groups: Group[]): string {
  const n = groupsCount(groups);
  const types = [...new Set(groups.flatMap((g) => (g.kind === 'crowd' ? [crowds.get(g.crowd)?.plural ?? g.crowd] : [])))];
  const lines = [`Приблизно ${countLabel(n)} ос.`, 'Хто саме — туман не каже.'];
  if (types.length) lines.splice(1, 0, `Схоже на натовп: ${types.join(', ')}.`);
  return lines.join('\n');
}

/** Колія в тумані: сценарії з відсотками й силуетами. Читає лише fog.outcomes, не tracks. */
export class FogLane {
  private readonly root: Phaser.GameObjects.Container;
  private readonly zones: Phaser.GameObjects.Zone[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    fog: Fog,
    lane: TrackId,
    host: RideHost,
  ) {
    this.root = scene.add.container(0, 0);
    const n = fog.outcomes.length;
    const colW = LANE_W / n;
    fog.outcomes.forEach((o, i) => {
      const x = LANE_X[lane] - LANE_W / 2 + colW * (i + 0.5);
      const cnt = groupsCount(o.groups);
      const g = scene.add.graphics();
      g.fillStyle(COLOR.tram, 1).fillRoundedRect(x - 28, 322, 56, 30, 15);
      const sils = cnt >= 6 ? 3 : cnt >= 2 ? 2 : 1;
      for (let k = 0; k < sils; k++) {
        const sx = x + (k - (sils - 1) / 2) * 20;
        g.fillStyle(SIL, 1).fillCircle(sx, 382, 9).fillRoundedRect(sx - 10, 392, 20, 30, 8);
      }
      g.fillStyle(0x9a93c4, 0.28);
      for (let k = 0; k < 3; k++) g.fillEllipse(x - 14 + k * 14, 372 + k * 18, colW - 6, 40);
      const chip = text(scene, x, 337, `${o.pct}%`, { size: 20, weight: '900', color: COLOR.ink }).setOrigin(0.5);
      const cap = text(scene, x, 438, countLabel(cnt), { size: 20, weight: '900', color: COLOR.text }).setOrigin(0.5);
      this.root.add([g, chip, cap]);
      const zone = scene.add.zone(x, 380, colW, 130).setInteractive({ useHandCursor: true });
      zone.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (host.isSwipe(ptr) || host.isResolved()) return;
        host.openCard(`${o.pct}% — у тумані`, fogCardBody(o.groups));
      });
      this.zones.push(zone);
    });
    scene.tweens.add({ targets: this.root, y: { from: -3, to: 3 }, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  disableTaps(): void {
    for (const z of this.zones) z.disableInteractive();
  }

  /** Пауза, туман розходиться; далі onDone (тоді з'являються реальні люди). */
  reveal(onDone: () => void): void {
    this.disableTaps();
    this.scene.time.delayedCall(FOG_REVEAL_MS, () => {
      this.scene.tweens.killTweensOf(this.root);
      this.scene.tweens.add({
        targets: this.root,
        alpha: 0,
        duration: 500,
        onComplete: () => {
          this.root.destroy();
          onDone();
        },
      });
    });
  }
}
