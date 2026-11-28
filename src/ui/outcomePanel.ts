import type Phaser from 'phaser';
import { instancesOf, realVictims } from '../core/options';
import type { ChoiceRecord, Dilemma } from '../core/types';
import { countLabel, groupsCount } from './fogView';
import { button, COLOR, panel, text, W } from './theme';

/** Підсумкові рядки під описом наслідку. */
export function outcomeLines(d: Dilemma, rec: ChoiceRecord): string[] {
  const killed = realVictims(d, rec.chosen).length;
  const dummies = instancesOf(d)[rec.chosen].length - killed;
  const lines: string[] = [killed === 0 ? 'Жертв немає.' : `Жертв: ${killed}${dummies ? ` (і ${dummies} манекени)` : ''}`];
  if (!rec.switchedAway) lines.push('Ти нічого не робив. Трамвай поїхав сам.');
  if (d.dispatcher?.truthful === false) lines.push(rec.followedHint ? 'Диспетчер збрехав. А ти повірив.' : 'Диспетчер збрехав. Ти не повівся.');
  if (rec.predictedP !== undefined) {
    const pct = Math.round(rec.predictedP * 100);
    lines.push(pct >= 50 ? `Диспетчер ставив ${pct}%, що ти так зробиш.` : `Диспетчер ставив лише ${pct}%, що ти так зробиш. Ти його здивував.`);
  }
  lines.push(...fogLines(d, rec));
  return lines;
}

/** Рядки про туман: що випало, і що було б на невибраній колії. */
function fogLines(d: Dilemma, rec: ChoiceRecord): string[] {
  const fog = d.fog;
  if (!fog) return [];
  const rolled = fog.outcomes[fog.rolled];
  if (!rolled) return [];
  const n = groupsCount(rolled.groups);
  if (rec.chosen !== fog.track) return [`Якби ти поїхав у туман: було б ${countLabel(n)} (випало ${rolled.pct}%). Але ти ж не знав.`];
  const best = Math.min(...fog.outcomes.map((o) => groupsCount(o.groups)));
  return [
    n > best
      ? `Туман розійшовся. Це було те саме ${rolled.pct}%. Диспетчер просить не називати це невезінням: це статистика.`
      : `Туман розійшовся. Їх було ${countLabel(n)}. Решти ти не побачиш ніколи, і так навіть краще.`,
  ];
}

/** Панель наслідку, що виїжджає знизу, і за 700 мс кнопка переходу далі. */
export function showOutcomePanel(scene: Phaser.Scene, d: Dilemma, rec: ChoiceRecord, nextLabel: string, onNext: () => void): void {
  const c = scene.add.container(0, 360).setDepth(60);
  const g = scene.add.graphics();
  panel(g, 16, 560, W - 32, 384, 22);
  const t1 = text(scene, 44, 590, d.outcomes[rec.chosen] ?? 'Що сталося, те сталося.', { size: 23, weight: '900', color: COLOR.text, align: 'left', wrap: W - 88, lineSpacing: 4 });
  const t2 = text(scene, 44, 600 + t1.height + 18, outcomeLines(d, rec).join('\n'), { size: 18, weight: '700', color: COLOR.red, align: 'left', wrap: W - 88, lineSpacing: 6 });
  c.add([g, t1, t2]);
  scene.tweens.add({ targets: c, y: 0, duration: 380, ease: 'Back.easeOut' });

  scene.time.delayedCall(700, () => {
    const b = button(scene, W / 2, 880, 300, 62, nextLabel, onNext);
    for (const o of [b.gfx, b.label]) o.setDepth(61);
    b.zone.setDepth(61);
    scene.input.keyboard?.once('keydown-SPACE', onNext);
  });
}
