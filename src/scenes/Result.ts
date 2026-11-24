import Phaser from 'phaser';
import { content } from '../core/content';
import { Run } from '../core/run';
import { clearRun, saveRun } from '../core/save';
import { pickArchetype } from '../profile/archetype';
import { computeProfile, exchangeRates, predictability, SCALE_LABELS, SCALES, type Profile } from '../profile/scales';
import { sfx } from '../audio/sfx';
import { button, COLOR, drawCity, setupCamera, text, W } from '../ui/theme';
import { game } from './state';

const RADAR = { x: W / 2, y: 395, r: 96 };

const fmt = (x: number) => (x >= 10 ? String(Math.round(x)) : x.toFixed(1).replace('.', ','));
const rateText = (x: number) => (x < 0.1 ? 'майже нуль незнайомців' : `${fmt(x)} незнайомц${x >= 2 || x < 1 ? 'ів' : 'я'}`);

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(): void {
    setupCamera(this);
    const run = game.run;
    if (!run) {
      this.scene.start('Menu');
      return;
    }
    drawCity(this, 99);
    const shade = this.add.graphics();
    shade.fillStyle(COLOR.nightDeep, 0.72).fillRect(0, 0, W, 960);

    const st = run.state;
    const profile = computeProfile(st);
    const arch = pickArchetype(profile, content.archetypes);
    const stats = run.stats();
    const rates = exchangeRates(st.memory.seen, st.memory.auction, st.model);
    const pred = predictability(st.log);

    text(this, W / 2, 48, 'КІНЦЕВА. ТИ —', { size: 18, weight: '700', color: COLOR.muted }).setOrigin(0.5);
    const name = text(this, W / 2, 92, arch.name.toUpperCase(), { size: 40, weight: '900', color: COLOR.yellow, wrap: W - 40 }).setOrigin(0.5);
    name.setStroke('#0d0a1f', 8);
    const quote = text(this, W / 2, 128, `«${arch.quote}»`, { size: 21, italic: true, weight: '700', color: COLOR.text, wrap: W - 60 }).setOrigin(0.5, 0);
    text(this, W / 2, quote.y + quote.height + 8, arch.desc, { size: 15, color: COLOR.muted, wrap: W - 80 }).setOrigin(0.5, 0);

    this.drawRadar(profile);

    if (rates.length) {
      text(this, W / 2, 590, 'ТВІЙ КУРС ОБМІНУ', { size: 14, weight: '700', color: COLOR.muted }).setOrigin(0.5);
      const lines = rates.map((r) => {
        const who = r.person.role === r.person.name ? r.person.role : `${r.person.role} ${r.person.name}`;
        // аукціон — реальний факт, він важливіший за оцінку моделі
        return r.maxSavedAgainst ? `${who}: не віддав навіть за ${r.maxSavedAgainst}` : `${who} = ${rateText(r.price)}`;
      });
      text(this, W / 2, 608, lines.join('\n'), { size: 14, weight: '700', color: COLOR.yellow, wrap: W - 50, lineSpacing: 4 }).setOrigin(0.5, 0);
    }

    text(this, W / 2, 740, `Жертв: ${stats.deaths}   ·   Врятовано: ${stats.saved}   ·   Вагався: ${stats.hesitations}`, {
      size: 16,
      weight: '700',
      color: COLOR.text,
    }).setOrigin(0.5);
    if (pred !== null) {
      text(this, W / 2, 764, `Диспетчер вгадував твої рішення на ${pred}%`, { size: 14, color: COLOR.muted }).setOrigin(0.5);
    }

    button(this, W / 2, 836, 300, 58, 'ЩЕ ОДИН РЕЙС', () => {
      sfx.bell();
      clearRun();
      game.run = Run.fresh();
      saveRun(game.run.state);
      this.scene.start('StopIntro');
    });
    button(this, W / 2, 906, 300, 52, 'Зберегти картку', () => this.share(arch.name), { fill: COLOR.panel, textColor: COLOR.text, size: 18 });
  }

  private drawRadar(p: Profile): void {
    const g = this.add.graphics();
    const n = SCALES.length;
    const ang = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
    const at = (i: number, k: number) => ({ x: RADAR.x + Math.cos(ang(i)) * RADAR.r * k, y: RADAR.y + Math.sin(ang(i)) * RADAR.r * k });

    for (const k of [0.25, 0.5, 0.75, 1]) {
      g.lineStyle(1, COLOR.panelEdge, k === 1 ? 0.9 : 0.4);
      g.strokePoints(SCALES.map((_, i) => at(i, k)), true);
    }
    SCALES.forEach((s, i) => {
      const end = at(i, 1);
      g.lineStyle(1, COLOR.panelEdge, 0.5).lineBetween(RADAR.x, RADAR.y, end.x, end.y);
      const lp = at(i, 1.28);
      const v = p[s].value;
      const label = text(this, lp.x, lp.y, `${SCALE_LABELS[s]}\n${v === null ? '—' : v}`, {
        size: 14,
        weight: '700',
        color: v === null ? COLOR.muted : COLOR.text,
        lineSpacing: 0,
      }).setOrigin(0.5);
      if (v === null) label.setAlpha(0.6);
    });

    const shape = SCALES.map((s, i) => at(i, Math.max(0.04, (p[s].value ?? 0) / 100)));
    const poly = this.add.graphics();
    poly.fillStyle(COLOR.danger, 0.35).fillPoints(shape, true);
    poly.lineStyle(3, COLOR.danger, 1).strokePoints(shape, true, true);
    for (const pt of shape) poly.fillStyle(COLOR.tram, 1).fillCircle(pt.x, pt.y, 4);
    poly.setScale(0.01).setPosition(RADAR.x * 0.99, RADAR.y * 0.99);
    this.tweens.add({ targets: poly, scale: 1, x: 0, y: 0, duration: 700, ease: 'Back.easeOut', delay: 200 });
  }

  /** Знімок екрана як PNG: «Поділитися» на телефоні, інакше — завантаження файлу. */
  private share(name: string): void {
    this.game.renderer.snapshot((img) => {
      if (!(img instanceof HTMLImageElement)) return;
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      cv.getContext('2d')?.drawImage(img, 0, 0);
      cv.toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], 'tramvai-smerti.png', { type: 'image/png' });
        try {
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], title: 'Трамвай смерті', text: `Я — ${name}. А ти?` });
            return;
          }
        } catch {
          /* користувач скасував або share недоступний */
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, 'image/png');
    });
  }
}
