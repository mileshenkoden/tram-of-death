import Phaser from 'phaser';
import type { Person } from '../core/types';
import { COLOR, text } from './theme';

const hex = (css: string) => Phaser.Display.Color.HexStringToColor(css).color;

/** Людина, прив'язана до рейок. Центр контейнера — центр тулуба. */
export function drawPerson(scene: Phaser.Scene, x: number, y: number, p: Person): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const body = hex(p.color);
  if (p.look === 'animal') {
    // пес/кіт: тулуб, голова, вуха, хвіст, мотузка
    g.fillStyle(0x000000, 0.3).fillEllipse(0, 22, 44, 10);
    g.fillStyle(body, 1).fillEllipse(0, 8, 40, 24);
    g.fillCircle(-18, -6, 11);
    g.fillTriangle(-26, -12, -22, -24, -16, -14).fillTriangle(-14, -14, -10, -24, -8, -12);
    g.lineStyle(4, body, 1).lineBetween(18, 4, 28, -8);
    g.fillStyle(COLOR.inkHex, 1).fillCircle(-21, -7, 2).fillCircle(-15, -7, 2).fillCircle(-27, -3, 2.5);
    g.fillRect(-10, 16, 5, 10).fillRect(8, 16, 5, 10);
    g.lineStyle(3, COLOR.rope, 1).lineBetween(-12, 2, 14, 12);
    c.add(g);
    return c;
  }
  if (p.look === 'baby') {
    // коляска з немовлям
    g.fillStyle(0x000000, 0.3).fillEllipse(0, 26, 46, 10);
    g.fillStyle(body, 1).fillRoundedRect(-20, -6, 40, 26, 10);
    g.fillStyle(0x6b5fa8, 1).slice(-6, -4, 22, Math.PI, Math.PI * 1.5, false).fillPath();
    g.fillStyle(COLOR.skin, 1).fillCircle(4, -2, 8);
    g.fillStyle(COLOR.inkHex, 1).fillCircle(-12, 22, 5).fillCircle(12, 22, 5);
    g.lineStyle(3, COLOR.rope, 1).lineBetween(-22, 8, 22, 12);
    c.add(g);
    return c;
  }
  const s = p.tags.includes('child') ? 0.72 : 1;
  const mannequin = p.look === 'mannequin';
  const skin = mannequin ? body : COLOR.skin;

  g.fillStyle(0x000000, 0.3).fillEllipse(0, 28 * s, 42 * s, 10 * s);
  g.fillStyle(body, 1).fillRoundedRect(-14 * s, -8 * s, 28 * s, 36 * s, 10 * s);
  if (p.tags.includes('pregnant')) g.fillStyle(body, 1).fillCircle(9 * s, 10 * s, 11 * s);
  g.fillStyle(skin, 1).fillCircle(0, -20 * s, 12 * s);
  if (p.tags.includes('elderly')) g.fillStyle(0xe6e6ee, 1).fillEllipse(0, -30 * s, 24 * s, 9 * s);
  if (!mannequin) {
    g.fillStyle(COLOR.inkHex, 1).fillCircle(-4 * s, -21 * s, 2 * s).fillCircle(4 * s, -21 * s, 2 * s);
    // нервова посмішка
    g.lineStyle(2 * s, COLOR.inkHex, 1).beginPath();
    g.arc(0, -17 * s, 4 * s, 0.2, Math.PI - 0.2, false).strokePath();
  }
  g.lineStyle(3, COLOR.rope, 1);
  g.lineBetween(-17 * s, 4 * s, 17 * s, 10 * s);
  g.lineBetween(-17 * s, 16 * s, 17 * s, 9 * s);
  c.add(g);
  return c;
}

/** Трамвай «сімка», вид згори-спереду, дивиться вгору. Центр — середина корпусу. */
export function drawTram(scene: Phaser.Scene, passengers: number): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const cone = scene.add.graphics();
  cone.fillStyle(COLOR.light, 0.12).fillPoints(
    [
      { x: -44, y: -86 },
      { x: 44, y: -86 },
      { x: 120, y: -330 },
      { x: -120, y: -330 },
    ],
    true,
  );
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.35).fillRoundedRect(-56, -78, 120, 172, 24);
  g.fillStyle(COLOR.tram, 1).fillRoundedRect(-60, -86, 120, 172, 24);
  g.fillStyle(COLOR.tramStripe, 1).fillRect(-60, 8, 120, 16);
  g.fillStyle(COLOR.glass, 1).fillRoundedRect(-46, -74, 92, 40, 12);
  g.fillStyle(0xffffff, 0.18).fillRoundedRect(-40, -70, 30, 8, 4);
  g.fillStyle(COLOR.light, 1).fillCircle(-40, -80, 6).fillCircle(40, -80, 6);
  // пантограф
  g.lineStyle(3, 0x3b3560, 1).lineBetween(-22, -20, 0, -46).lineBetween(22, -20, 0, -46);
  // бокові вікна з пасажирами
  const slots = [
    [-42, 36],
    [42, 36],
    [-42, 62],
    [42, 62],
  ];
  slots.forEach(([wx, wy], i) => {
    g.fillStyle(COLOR.glass, 1).fillRoundedRect(wx - 12, wy - 10, 24, 20, 5);
    if (i < passengers) g.fillStyle(COLOR.skin, 1).fillCircle(wx, wy + 2, 6);
  });
  const num = text(scene, 0, -6, '7', { size: 22, weight: '900', color: COLOR.ink }).setOrigin(0.5);
  c.add([cone, g, num]);
  return c;
}

export function popWord(scene: Phaser.Scene, x: number, y: number, word: string, size = 30, color: string = COLOR.red): void {
  const t = text(scene, x, y, word, { size, weight: '900', color }).setOrigin(0.5).setAngle(Phaser.Math.Between(-15, 15));
  t.setStroke('#1b1733', 6);
  scene.tweens.add({ targets: t, scale: { from: 0.4, to: 1.25 }, y: y - 40, alpha: { from: 1, to: 0 }, duration: 900, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
}
