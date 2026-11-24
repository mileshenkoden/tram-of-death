import Phaser from 'phaser';
import { Run, TOTAL_DILEMMAS } from '../core/run';
import { clearRun, loadRun, saveRun } from '../core/save';
import { sfx, unlockAudio } from '../audio/sfx';
import { drawTram } from '../ui/figures';
import { buildRoute, drawRoute } from '../ui/rails';
import { button, COLOR, drawCity, setupCamera, text, W } from '../ui/theme';
import { game } from './state';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create(): void {
    setupCamera(this);
    drawCity(this, 3);
    const rails = this.add.graphics();
    drawRoute(rails, buildRoute(270), true);

    const tram = drawTram(this, 2).setPosition(270, 590);
    this.tweens.add({ targets: tram, y: 584, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const t1 = text(this, W / 2, 150, 'ТРАМВАЙ', { size: 66, weight: '900', color: COLOR.yellow }).setOrigin(0.5);
    const t2 = text(this, W / 2, 222, 'СМЕРТІ', { size: 66, weight: '900', color: COLOR.red }).setOrigin(0.5);
    t1.setStroke('#0d0a1f', 10);
    t2.setStroke('#0d0a1f', 10);
    text(this, W / 2, 290, 'Гальма відмовили. Совість — теж.', { size: 20, italic: true, color: COLOR.muted }).setOrigin(0.5);

    const saved = loadRun();
    const resumable = saved && saved.index > 0 && saved.index < TOTAL_DILEMMAS;
    if (saved && !resumable) clearRun();

    const startNew = () => {
      unlockAudio();
      sfx.bell();
      clearRun();
      game.run = Run.fresh();
      saveRun(game.run.state);
      this.scene.start('StopIntro');
    };

    if (resumable) {
      button(this, W / 2, 790, 300, 64, 'ПРОДОВЖИТИ РЕЙС', () => {
        unlockAudio();
        game.run = new Run(saved);
        this.scene.start(game.run.isStopStart() ? 'StopIntro' : 'Ride');
      });
      button(this, W / 2, 868, 300, 52, 'Новий рейс', startNew, { fill: COLOR.panel, textColor: COLOR.text, size: 18 });
    } else {
      button(this, W / 2, 810, 300, 70, 'РУШИТИ', startNew, { size: 28 });
    }

    text(this, W / 2, 930, 'Свайп вліво чи вправо — стрілка. Решта — на твоїй совісті.', { size: 14, color: COLOR.muted }).setOrigin(0.5);
  }
}
