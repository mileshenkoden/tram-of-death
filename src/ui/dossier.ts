import Phaser from 'phaser';
import type { Person, Tag } from '../core/types';
import { TAG_LABEL } from './rideConst';
import { COLOR, panel, text, W } from './theme';

/** Досьє: сім'я, факти, особливі позначки. Ваги фактів гравцю не показуються. */
export function personBody(p: Person): string {
  const parts: string[] = [];
  if (p.family) parts.push(`Сім'я: ${p.family}`);
  parts.push(p.facts.map((f) => `• ${f.text}`).join('\n'));
  const tags = p.tags.map((t) => TAG_LABEL[t]).join(' · ');
  if (tags) parts.push(tags.toUpperCase());
  return parts.join('\n\n');
}

/** Заголовок досьє: ім'я і вік. */
export function personTitle(p: Person): string {
  return p.age !== undefined ? `${p.name}, ${p.age}` : p.name;
}

/** Склад натовпу без прихованих оцінок: скільки дітей, літніх, і кілька фактів. */
export function crowdBody(all: Person[]): string {
  const real = all.filter((p) => !p.dummy);
  const cnt = (t: Tag) => real.filter((p) => p.tags.includes(t)).length;
  const lines = [`Усього: ${all.length}`];
  const comp = [
    cnt('child') && `дітей: ${cnt('child')}`,
    cnt('elderly') && `літніх: ${cnt('elderly')}`,
    cnt('pregnant') && `вагітних: ${cnt('pregnant')}`,
    cnt('animal') && `тварин: ${cnt('animal')}`,
  ].filter(Boolean);
  if (comp.length) lines.push(comp.join(' · '));
  const ages = real.map((p) => p.age).filter((a): a is number => a !== undefined);
  if (ages.length) lines.push(`Середній вік: ${Math.round(ages.reduce((a, b) => a + b, 0) / ages.length)}`);
  const notable = real.flatMap((p) => {
    const f = p.facts.find((x) => x.w);
    return f ? [`• ${personTitle(p)}: ${f.text.toLowerCase()}`] : [];
  });
  if (notable.length) lines.push('', 'Серед них:', ...notable.slice(0, 4));
  return lines.join('\n');
}

/** Спливна картка-досьє. Одна відкрита картка за раз. */
export class DossierCard {
  private card?: Phaser.GameObjects.Container;

  constructor(private readonly scene: Phaser.Scene) {}

  get isOpen(): boolean {
    return this.card !== undefined;
  }

  open(title: string, body: string, subtitle?: string): void {
    this.close();
    const scene = this.scene;
    const c = scene.add.container(0, 0).setDepth(50);
    const t1 = text(scene, 56, 0, title, { size: 22, weight: '900', color: COLOR.yellow, align: 'left', wrap: 428 });
    const t0 = text(scene, 56, 0, subtitle ?? '', { size: 15, weight: '700', color: COLOR.muted, align: 'left', wrap: 428 });
    const t2 = text(scene, 56, 0, body, { size: 17, color: COLOR.text, align: 'left', wrap: 428, lineSpacing: 4 });
    const gap = subtitle ? t0.height + 6 : 0;
    const h = t1.height + gap + t2.height + 60;
    const top = Math.max(100, 480 - h / 2);
    t1.setY(top + 20);
    t0.setY(top + 24 + t1.height);
    t2.setY(top + 34 + t1.height + gap);
    const g = scene.add.graphics();
    panel(g, 34, top, W - 68, h);
    c.add([g, t1, t0, t2]);
    c.setAlpha(0);
    scene.tweens.add({ targets: c, alpha: 1, duration: 120 });
    this.card = c;
  }

  close(): void {
    this.card?.destroy();
    this.card = undefined;
  }
}
