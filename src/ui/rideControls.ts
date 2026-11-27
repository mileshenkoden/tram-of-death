import type Phaser from 'phaser';
import type { ChoiceId, Dilemma } from '../core/types';
import { button, COLOR, text, type Button } from './theme';

export interface ControlsHandlers {
  isSwipe(p: Phaser.Input.Pointer): boolean;
  onLever(): void;
  onDerail(): void;
  onGo(): void;
}

/** Нижня панель: важіль стрілки, кнопка «зійти з рейок» (якщо можна) і «ПОЇХАЛИ!». */
export class RideControls {
  private readonly stick: Phaser.GameObjects.Container;
  private readonly derailBtn?: Button;
  private readonly goBtn: Button;

  constructor(
    private readonly scene: Phaser.Scene,
    d: Dilemma,
    h: ControlsHandlers,
  ) {
    const base = scene.add.graphics();
    base.fillStyle(0x0d0a1f, 1).fillRoundedRect(220, 900, 100, 26, 13);
    base.fillStyle(COLOR.panelEdge, 1).fillRoundedRect(232, 908, 76, 10, 5);
    text(scene, 205, 913, 'А', { size: 18, weight: '900', color: COLOR.text }).setOrigin(0.5);
    text(scene, 335, 913, 'Б', { size: 18, weight: '900', color: COLOR.text }).setOrigin(0.5);
    this.stick = scene.add.container(270, 913);
    const sg = scene.add.graphics();
    sg.lineStyle(9, 0xd8d3f0, 1).lineBetween(0, 0, 0, -58);
    sg.fillStyle(COLOR.danger, 1).fillCircle(0, -62, 14);
    sg.fillStyle(0xffffff, 0.35).fillCircle(-4, -66, 5);
    this.stick.add(sg);
    const lz = scene.add.zone(270, 880, 110, 100).setInteractive({ useHandCursor: true });
    lz.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (!h.isSwipe(ptr)) h.onLever();
    });
    if (d.canDerail) {
      this.derailBtn = button(scene, 90, 905, 150, 60, d.derailLabel ?? 'ЗІЙТИ\nЗ РЕЙОК', h.onDerail, { fill: COLOR.panel, textColor: COLOR.red, size: 15 });
    }
    this.goBtn = button(scene, 450, 905, 150, 60, 'ПОЇХАЛИ!', h.onGo, { size: 18 });
  }

  /** Повертає важіль і підсвічує кнопку сходу з рейок. */
  showSelection(sel: ChoiceId, animate: boolean): void {
    const angle = sel === 'A' ? -32 : sel === 'B' ? 32 : 0;
    if (animate) this.scene.tweens.add({ targets: this.stick, angle, duration: 120, ease: 'Back.easeOut' });
    else this.stick.setAngle(angle);
    this.derailBtn?.setFill(sel === 'derail' ? COLOR.danger : COLOR.panel, sel === 'derail' ? COLOR.ink : COLOR.red);
  }

  disable(): void {
    this.goBtn.setEnabled(false);
    this.derailBtn?.setEnabled(false);
  }
}
