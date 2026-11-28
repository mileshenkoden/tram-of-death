import type Phaser from 'phaser';
import { content } from '../core/content';
import { PER_STOP } from '../config/balance';
import type { Dilemma } from '../core/types';
import { sfx } from '../audio/sfx';
import { COLOR, panel, text, typeText, W } from './theme';

/** Фон: нічне небо з бруківкою. */
export function drawGround(scene: Phaser.Scene): void {
  const g = scene.add.graphics();
  g.fillGradientStyle(COLOR.nightDeep, COLOR.nightDeep, COLOR.night, COLOR.night, 1).fillRect(0, 0, W, 960);
  g.fillStyle(0xffffff, 0.025);
  for (let y = 250; y < 960; y += 24) for (let x = (y / 24) % 2 ? 0 : 18; x < W; x += 36) g.fillRoundedRect(x, y, 30, 18, 6);
}

/** Верхня смуга: зупинка, раунд, жертви, таймер і репліка Диспетчера. */
export class RideHud {
  private readonly timerG: Phaser.GameObjects.Graphics;
  private readonly timerText: Phaser.GameObjects.Text;
  private lastTickSec = -1;

  constructor(scene: Phaser.Scene, d: Dilemma, deaths: number) {
    const stopName = content.stops.find((s) => s.id === d.stop)?.name ?? '';
    // смуга під HUD, щоб рейки не лізли під текст
    const band = scene.add.graphics();
    band.fillStyle(COLOR.nightDeep, 1).fillRect(0, 0, W, 86);
    band.fillGradientStyle(COLOR.nightDeep, COLOR.nightDeep, COLOR.nightDeep, COLOR.nightDeep, 1, 1, 0, 0).fillRect(0, 86, W, 30);
    text(scene, 20, 16, `ЗУПИНКА ${d.stop} · ${stopName.toUpperCase()}`, { size: 16, weight: '700', color: COLOR.muted, align: 'left' });
    text(scene, W - 20, 16, `${d.round} / ${PER_STOP}`, { size: 16, weight: '700', color: COLOR.muted, align: 'right' }).setOrigin(1, 0);
    text(scene, W - 20, 40, `Жертв за рейс: ${deaths}`, { size: 15, weight: '700', color: COLOR.red, align: 'right' }).setOrigin(1, 0);
    this.timerG = scene.add.graphics();
    this.timerText = text(scene, 20, 40, '', { size: 15, weight: '700', color: COLOR.text, align: 'left' });

    if (d.dispatcher) {
      panel(scene.add.graphics(), 16, 92, W - 32, 128, 16);
      text(scene, 34, 104, 'ДИСПЕТЧЕР', { size: 13, weight: '700', color: COLOR.radio, align: 'left' });
      const t = text(scene, 34, 126, '', { size: 18, color: COLOR.text, align: 'left', wrap: W - 72, lineSpacing: 3 });
      typeText(scene, t, d.dispatcher.text, 18);
      sfx.radio();
    }
  }

  /** Смуга й підпис таймера; тік у останні 3 секунди. */
  updateTimer(rem: number, total: number): void {
    const frac = rem / total;
    const g = this.timerG;
    g.clear();
    g.fillStyle(0x0d0a1f, 1).fillRoundedRect(20, 66, W - 40, 14, 7);
    g.fillStyle(frac < 0.3 ? COLOR.danger : COLOR.tram, 1).fillRoundedRect(20, 66, Math.max(14, (W - 40) * frac), 14, 7);
    const sec = Math.ceil(rem / 1000);
    const label = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (this.timerText.text !== label) this.timerText.setText(label).setColor(frac < 0.3 ? COLOR.red : COLOR.text);
    if (sec <= 3 && sec !== this.lastTickSec && rem > 0) {
      this.lastTickSec = sec;
      sfx.tick();
    }
  }

  clearTimer(): void {
    this.timerG.clear();
  }
}
