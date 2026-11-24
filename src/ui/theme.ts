import Phaser from 'phaser';

/** Світ гри 540×960. Канвас удвічі більший, камера зумить ×2 — текст і графіка чіткі на телефоні. */
export const W = 540;
export const H = 960;
export const ZOOM = 2;

export const COLOR = {
  night: 0x17132f,
  nightCss: '#17132f',
  nightDeep: 0x0d0a1f,
  building: 0x221d45,
  windowLit: 0xffd36e,
  rail: 0xc9c4e6,
  railDim: 0x4a4570,
  sleeper: 0x3a3360,
  tram: 0xf4c430,
  tramStripe: 0xd6402f,
  glass: 0x2a2550,
  light: 0xfff4c2,
  panel: 0x241e4a,
  panelEdge: 0x5e5698,
  danger: 0xff5a4e,
  rope: 0xc49a5a,
  skin: 0xf2c7a0,
  inkHex: 0x1b1733,
  // CSS-кольори для тексту
  text: '#fdf6e3',
  muted: '#a7a2c9',
  ink: '#1b1733',
  yellow: '#f4c430',
  red: '#ff5a4e',
  radio: '#a6e36b',
};

export const FONT = 'Rubik, "Trebuchet MS", Arial, sans-serif';

export function setupCamera(scene: Phaser.Scene): void {
  scene.cameras.main.setZoom(ZOOM).centerOn(W / 2, H / 2).setBackgroundColor(COLOR.nightCss);
}

export interface TextOpts {
  size?: number;
  color?: string;
  weight?: '400' | '700' | '900';
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  wrap?: number;
  lineSpacing?: number;
}

export function text(scene: Phaser.Scene, x: number, y: number, str: string, o: TextOpts = {}): Phaser.GameObjects.Text {
  const style: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: FONT,
    fontSize: `${o.size ?? 22}px`,
    color: o.color ?? COLOR.text,
    fontStyle: `${o.italic ? 'italic ' : ''}${o.weight ?? '400'}`,
    align: o.align ?? 'center',
    resolution: ZOOM,
  };
  if (o.wrap) style.wordWrap = { width: o.wrap, useAdvancedWrap: true };
  const t = scene.add.text(x, y, str, style);
  if (o.lineSpacing) t.setLineSpacing(o.lineSpacing);
  return t;
}

export interface Button {
  zone: Phaser.GameObjects.Zone;
  label: Phaser.GameObjects.Text;
  gfx: Phaser.GameObjects.Graphics;
  setFill(fill: number, textColor?: string): void;
  setEnabled(on: boolean): void;
  destroy(): void;
}

export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  str: string,
  onTap: () => void,
  o: { fill?: number; textColor?: string; size?: number } = {},
): Button {
  const gfx = scene.add.graphics();
  const r = Math.min(h / 2, 22);
  const draw = (fill: number) => {
    gfx.clear();
    gfx.fillStyle(0x000000, 0.35).fillRoundedRect(x - w / 2, y - h / 2 + 5, w, h, r);
    gfx.fillStyle(fill, 1).fillRoundedRect(x - w / 2, y - h / 2, w, h, r);
  };
  draw(o.fill ?? COLOR.tram);
  const label = text(scene, x, y, str, { size: o.size ?? 22, weight: '900', color: o.textColor ?? COLOR.ink }).setOrigin(0.5);
  const zone = scene.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
  let pressed = false;
  zone.on('pointerdown', () => {
    pressed = true;
    label.y = y + 2;
  });
  zone.on('pointerout', () => {
    pressed = false;
    label.y = y;
  });
  zone.on('pointerup', () => {
    label.y = y;
    if (pressed) onTap();
    pressed = false;
  });
  return {
    zone,
    label,
    gfx,
    setFill(fill, textColor) {
      draw(fill);
      if (textColor) label.setColor(textColor);
    },
    setEnabled(on) {
      if (on) zone.setInteractive();
      else zone.disableInteractive();
      gfx.setAlpha(on ? 1 : 0.35);
      label.setAlpha(on ? 1 : 0.35);
    },
    destroy() {
      gfx.destroy();
      label.destroy();
      zone.destroy();
    },
  };
}

/** Панель з рамкою. */
export function panel(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r = 18): void {
  g.fillStyle(0x000000, 0.4).fillRoundedRect(x, y + 6, w, h, r);
  g.fillStyle(COLOR.panel, 0.97).fillRoundedRect(x, y, w, h, r);
  g.lineStyle(2, COLOR.panelEdge, 1).strokeRoundedRect(x, y, w, h, r);
}

/** Друкує текст по літері. Повертає функцію, що одразу допечатує все. */
export function typeText(scene: Phaser.Scene, t: Phaser.GameObjects.Text, full: string, msPerChar = 22, onDone?: () => void): () => void {
  let i = 0;
  t.setText('');
  const ev = scene.time.addEvent({
    delay: msPerChar,
    repeat: Math.max(0, full.length - 1),
    callback: () => {
      i++;
      t.setText(full.slice(0, i));
      if (i >= full.length) onDone?.();
    },
  });
  if (!full.length) onDone?.();
  return () => {
    if (i >= full.length) return;
    ev.remove(false);
    i = full.length;
    t.setText(full);
    onDone?.();
  };
}

/** Нічне місто по краях екрана. Детерміноване, щоб не мерехтіло між сценами. */
export function drawCity(scene: Phaser.Scene, seed = 7): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillGradientStyle(COLOR.nightDeep, COLOR.nightDeep, COLOR.night, COLOR.night, 1);
  g.fillRect(0, 0, W, H);
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (const side of [0, 1]) {
    let y = 0;
    while (y < H) {
      const bh = 90 + rnd() * 140;
      const bw = 50 + rnd() * 40;
      const x = side === 0 ? 0 : W - bw;
      g.fillStyle(COLOR.building, 1).fillRect(x, y, bw, bh - 8);
      for (let wy = y + 12; wy < y + bh - 24; wy += 22) {
        for (let wx = x + 8; wx < x + bw - 12; wx += 16) {
          if (rnd() < 0.35) g.fillStyle(COLOR.windowLit, 0.55 + rnd() * 0.35).fillRect(wx, wy, 7, 10);
        }
      }
      y += bh;
    }
  }
  return g;
}
