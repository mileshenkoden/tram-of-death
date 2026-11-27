import type Phaser from 'phaser';
import { instancesOf } from '../core/options';
import type { Dilemma } from '../core/types';
import { sfx } from '../audio/sfx';
import { drawTram, popWord } from './figures';
import { distAtTrunkY, pointAt, type Route } from './rails';
import { TRAM_Y, type RideHost } from './rideConst';
import { COLOR, text } from './theme';

/** Трамвай: вигляд, підпис «сходимо з рейок», тап по салону, анімації проїзду й сходу з рейок. */
export class TramView {
  readonly sprite: Phaser.GameObjects.Container;
  private readonly derailLabel: Phaser.GameObjects.Text;

  constructor(
    private readonly scene: Phaser.Scene,
    d: Dilemma,
    host: RideHost,
  ) {
    const pass = d.passengers ?? [];
    this.sprite = drawTram(scene, pass.length).setPosition(270, TRAM_Y);
    scene.tweens.add({ targets: this.sprite, x: { from: 269, to: 271 }, duration: 90, yoyo: true, repeat: -1 });
    if (pass.length) {
      text(scene, 90, 840, `Пасажирів: ${pass.length}\nтапни трамвай`, { size: 13, weight: '700', color: COLOR.muted }).setOrigin(0.5);
      const z = scene.add.zone(270, TRAM_Y, 120, 172).setInteractive({ useHandCursor: true });
      z.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (host.isSwipe(ptr) || host.isResolved()) return;
        const body = instancesOf(d)
          .derail.slice(0, 6)
          .map((p) => `• ${p.name}${p.age !== undefined ? `, ${p.age}` : ''} — ${p.role.toLowerCase()}. ${p.facts[0]?.text ?? ''}`)
          .join('\n');
        host.openCard('Пасажири в салоні', `${body}\n\nЗійдеш з рейок — загинуть вони.`);
      });
    }
    const selfSacrifice = (d.derailLabel ?? '').includes('СОБОЮ');
    this.derailLabel = text(scene, 270, 655, selfSacrifice ? 'ЖЕРТВУЄШ СОБОЮ!' : 'СХОДИМО З РЕЙОК!', { size: 22, weight: '900', color: COLOR.red }).setOrigin(0.5).setVisible(false);
    this.derailLabel.setStroke('#0d0a1f', 6);
  }

  setDerailLabel(visible: boolean): void {
    this.derailLabel.setVisible(visible);
  }

  animateRide(route: Route, onDone: () => void): void {
    const pos = { d: distAtTrunkY(TRAM_Y) };
    this.scene.tweens.killTweensOf(this.sprite);
    this.scene.tweens.add({
      targets: pos,
      d: route.total,
      duration: 1900,
      ease: 'Quad.easeIn',
      onUpdate: () => {
        const p = pointAt(route, pos.d);
        this.sprite.setPosition(p.x, p.y).setRotation(p.angle);
      },
      onComplete: onDone,
    });
  }

  animateDerail(onDone: () => void): void {
    const scene = this.scene;
    scene.tweens.killTweensOf(this.sprite);
    scene.tweens.chain({
      targets: this.sprite,
      tweens: [
        { y: 650, duration: 450, ease: 'Quad.easeIn' },
        {
          x: 420,
          y: 600,
          angle: 82,
          duration: 550,
          ease: 'Cubic.easeOut',
          onStart: () => {
            this.derailLabel.setVisible(false);
            sfx.crash();
            scene.cameras.main.shake(500, 0.02);
            popWord(scene, 300, 600, 'БАБАХ!', 56, COLOR.yellow);
          },
        },
      ],
      onComplete: () => scene.time.delayedCall(500, onDone),
    });
  }
}
