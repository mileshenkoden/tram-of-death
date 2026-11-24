import Phaser from 'phaser';
import { content } from '../core/content';
import { sfx } from '../audio/sfx';
import { drawTram } from '../ui/figures';
import { COLOR, drawCity, panel, setupCamera, text, W } from '../ui/theme';
import { game } from './state';

export class StopIntroScene extends Phaser.Scene {
  constructor() {
    super('StopIntro');
  }

  create(): void {
    setupCamera(this);
    const run = game.run;
    const d = run?.current();
    if (!run || !d) {
      this.scene.start('Menu');
      return;
    }
    const stop = content.stops.find((s) => s.id === d.stop)!;
    drawCity(this, d.stop * 11);

    text(this, W / 2, 120, `ЗУПИНКА ${stop.id} з ${content.stops.length}`, { size: 20, weight: '700', color: COLOR.muted }).setOrigin(0.5);
    const name = text(this, W / 2, 180, stop.name.toUpperCase(), { size: 54, weight: '900', color: COLOR.yellow }).setOrigin(0.5);
    name.setStroke('#0d0a1f', 10);

    const g = this.add.graphics();
    panel(g, 30, 250, W - 60, 380);
    text(this, 54, 272, 'РАЦІЯ · ДИСПЕТЧЕР', { size: 15, weight: '700', color: COLOR.radio, align: 'left' });
    const body = text(this, 54, 304, '', { size: 21, color: COLOR.text, align: 'left', wrap: W - 108, lineSpacing: 6 });

    const tram = drawTram(this, d.passengers?.length ?? 0).setPosition(W / 2, 770);
    this.tweens.add({ targets: tram, angle: { from: -1.5, to: 1.5 }, duration: 160, yoyo: true, repeat: -1 });

    const hint = text(this, W / 2, 900, 'Тапни, щоб рушити', { size: 20, weight: '700', color: COLOR.text }).setOrigin(0.5).setAlpha(0);

    // Друкуємо репліки по літері, з паузою між ними.
    const full = stop.intro.join('\n\n');
    let i = 0;
    let pause = 0;
    let done = false;
    const finish = () => {
      done = true;
      typing.remove(false);
      body.setText(full);
      this.tweens.add({ targets: hint, alpha: { from: 0.3, to: 1 }, duration: 600, yoyo: true, repeat: -1 });
    };
    const typing = this.time.addEvent({
      delay: 22,
      loop: true,
      callback: () => {
        if (pause > 0) {
          pause--;
          return;
        }
        i++;
        body.setText(full.slice(0, i));
        if (full[i - 1] === '\n') pause = 10;
        if (i >= full.length) finish();
      },
    });
    sfx.radio();

    this.input.on('pointerdown', () => {
      if (done) this.scene.start('Ride');
      else finish();
    });
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (done) this.scene.start('Ride');
      else finish();
    });
  }
}
