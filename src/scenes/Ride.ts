import Phaser from 'phaser';
import { content } from '../core/content';
import { instancesOf, realVictims } from '../core/options';
import { PER_STOP } from '../gen/generator';
import { groupLabels } from '../gen/labels';
import { saveRun } from '../core/save';
import { DilemmaSession } from '../core/session';
import type { ChoiceId, ChoiceRecord, Dilemma, Person, Tag, TrackId } from '../core/types';
import { sfx } from '../audio/sfx';
import { drawPerson, drawTram, popWord } from '../ui/figures';
import { buildRoute, distAtTrunkY, drawRoute, pointAt, type Route } from '../ui/rails';
import { button, COLOR, panel, setupCamera, text, typeText, W, ZOOM, type Button } from '../ui/theme';
import { game } from './state';

const LANE_X: Record<TrackId, number> = { A: 140, B: 400 };
const TRAM_Y = 760;
const TRACK_LETTER: Record<TrackId, string> = { A: 'А', B: 'Б' };
const TAG_LABEL: Record<Tag, string> = { child: 'дитина', elderly: 'літня людина', pregnant: 'вагітна', kin: 'рідня', animal: 'тварина', self: 'це ти' };
const HIT_WORDS = ['БАЦ!', 'ХРЯСЬ!', 'ДЗИНЬ!', 'ОЙ.', 'БУМ!'];

interface PersonView {
  person: Person;
  lane: TrackId;
  view: Phaser.GameObjects.Container;
  zone: Phaser.GameObjects.Zone;
  hit: boolean;
}

export class RideScene extends Phaser.Scene {
  private d!: Dilemma;
  private s!: DilemmaSession;
  private resolved = false;
  private routes!: Record<TrackId, Route>;
  private railsG!: Phaser.GameObjects.Graphics;
  private tram!: Phaser.GameObjects.Container;
  private timerG!: Phaser.GameObjects.Graphics;
  private timerText!: Phaser.GameObjects.Text;
  private stick!: Phaser.GameObjects.Container;
  private derailBtn?: Button;
  private goBtn!: Button;
  private derailLabel!: Phaser.GameObjects.Text;
  private people: PersonView[] = [];
  private card?: Phaser.GameObjects.Container;
  private lastTrack: TrackId = 'A';
  private lastTickSec = -1;
  private down = { x: 0, y: 0 };
  private victimsLane: TrackId | null = null;

  constructor() {
    super('Ride');
  }

  /** Годинник ігрового циклу. Годинник сцени (time.now) у першому кадрі нової сцени застарілий. */
  private now(): number {
    return this.game.loop.time;
  }

  create(): void {
    setupCamera(this);
    const run = game.run;
    const d = run?.current();
    if (!run || !d) {
      this.scene.start('Menu');
      return;
    }
    this.d = d;
    saveRun(run.state); // дилема згенерована — зберігаємо, щоб після перезапуску була та сама
    this.s = new DilemmaSession(d, this.now());
    this.resolved = false;
    this.people = [];
    this.card = undefined;
    this.lastTrack = d.defaultTrack;
    this.lastTickSec = -1;
    this.victimsLane = null;
    this.leaving = false;

    this.drawGround();
    this.routes = { A: buildRoute(LANE_X.A), B: buildRoute(LANE_X.B) };
    this.railsG = this.add.graphics();
    this.drawRails();
    this.drawPeople();
    this.drawTramView();
    this.drawHud();
    this.drawControls();
    this.bindInput();
    this.refreshSelection(false);
    sfx.bell();
  }

  // ---------- малювання ----------

  private drawGround(): void {
    const g = this.add.graphics();
    g.fillGradientStyle(COLOR.nightDeep, COLOR.nightDeep, COLOR.night, COLOR.night, 1).fillRect(0, 0, W, 960);
    // бруківка
    g.fillStyle(0xffffff, 0.025);
    for (let y = 250; y < 960; y += 24) for (let x = (y / 24) % 2 ? 0 : 18; x < W; x += 36) g.fillRoundedRect(x, y, 30, 18, 6);
  }

  private drawRails(): void {
    const g = this.railsG;
    g.clear();
    const sel = this.s.selected;
    // неактивна колія під активною
    const order: TrackId[] = sel === 'A' ? ['B', 'A'] : ['A', 'B'];
    for (const t of order) drawRoute(g, this.routes[t], sel === t);
  }

  private drawPeople(): void {
    const inst = instancesOf(this.d);
    for (const lane of ['A', 'B'] as TrackId[]) {
      const all = inst[lane];
      const crowd = all.length > 6;
      const shown = crowd ? all.slice(0, 5) : all;
      const x0 = LANE_X[lane];
      const ROW_X: Record<number, number[]> = { 1: [0], 2: [-26, 26], 3: [-48, 0, 48] };
      shown.forEach((p, i) => {
        const row = Math.floor(i / 3);
        const inRow = Math.min(3, shown.length - row * 3);
        const y = shown.length <= 3 ? 375 : 340 + row * 76;
        const x = x0 + ROW_X[inRow][i % 3];
        const view = drawPerson(this, x, y, p);
        this.tweens.add({ targets: view, angle: { from: -4, to: 4 }, duration: 260 + Math.random() * 200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const zone = this.add.zone(x, y - 6, 46, 76).setInteractive({ useHandCursor: true });
        zone.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (this.isSwipe(ptr) || this.resolved) return;
          this.openCard(p.age !== undefined ? `${p.name}, ${p.age}` : p.name, this.cardBody(p), p.role);
        });
        this.people.push({ person: p, lane, view, zone, hit: false });
      });

      if (crowd) {
        // натовп: плашка «+N», тап — склад натовпу
        const rest = all.length - shown.length;
        const view = this.add.container(x0, 470);
        const g = this.add.graphics();
        g.fillStyle(COLOR.danger, 1).fillRoundedRect(-58, -20, 116, 40, 20);
        const t = text(this, 0, 0, `+${rest}`, { size: 22, weight: '900', color: COLOR.ink }).setOrigin(0.5);
        view.add([g, t]);
        const zone = this.add.zone(x0, 470, 116, 44).setInteractive({ useHandCursor: true });
        zone.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (this.isSwipe(ptr) || this.resolved) return;
          this.openCard(groupLabels(this.d.tracks[lane]).join(', '), this.crowdBody(all));
        });
        this.people.push({ person: all[shown.length], lane, view, zone, hit: false });
      }

      const badge = this.add.graphics();
      badge.fillStyle(COLOR.tram, 1).fillCircle(x0, 248, 15);
      text(this, x0, 248, TRACK_LETTER[lane], { size: 18, weight: '900', color: COLOR.ink }).setOrigin(0.5);
      text(this, x0, 270, groupLabels(this.d.tracks[lane]).join('\n'), { size: 14, weight: '700', color: COLOR.text, wrap: 236, lineSpacing: 2 })
        .setOrigin(0.5, 0)
        .setBackgroundColor('rgba(13,10,31,0.88)')
        .setPadding(8, 4, 8, 4);
    }
  }

  /** Склад натовпу без прихованих оцінок: скільки дітей, літніх, і кілька фактів. */
  private crowdBody(all: Person[]): string {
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
    const notable = real.filter((p) => p.facts.some((f) => f.w)).slice(0, 4);
    if (notable.length) {
      lines.push('', 'Серед них:');
      for (const p of notable) lines.push(`• ${p.name}${p.age !== undefined ? `, ${p.age}` : ''}: ${p.facts.find((f) => f.w)!.text.toLowerCase()}`);
    }
    return lines.join('\n');
  }

  private drawTramView(): void {
    const pass = this.d.passengers ?? [];
    this.tram = drawTram(this, pass.length).setPosition(270, TRAM_Y);
    this.tweens.add({ targets: this.tram, x: { from: 269, to: 271 }, duration: 90, yoyo: true, repeat: -1 });
    if (pass.length) {
      text(this, 90, 840, `Пасажирів: ${pass.length}\nтапни трамвай`, { size: 13, weight: '700', color: COLOR.muted }).setOrigin(0.5);
      const z = this.add.zone(270, TRAM_Y, 120, 172).setInteractive({ useHandCursor: true });
      z.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (this.isSwipe(ptr) || this.resolved) return;
        const body = instancesOf(this.d)
          .derail.slice(0, 6)
          .map((p) => `• ${p.name}${p.age !== undefined ? `, ${p.age}` : ''} — ${p.role.toLowerCase()}. ${p.facts[0].text}`)
          .join('\n');
        this.openCard('Пасажири в салоні', `${body}\n\nЗійдеш з рейок — загинуть вони.`);
      });
    }
    const selfSacrifice = (this.d.derailLabel ?? '').includes('СОБОЮ');
    this.derailLabel = text(this, 270, 655, selfSacrifice ? 'ЖЕРТВУЄШ СОБОЮ!' : 'СХОДИМО З РЕЙОК!', { size: 22, weight: '900', color: COLOR.red }).setOrigin(0.5).setVisible(false);
    this.derailLabel.setStroke('#0d0a1f', 6);
  }

  private drawHud(): void {
    const run = game.run!;
    const stop = content.stops.find((s) => s.id === this.d.stop)!;
    // смуга під HUD, щоб рейки не лізли під текст
    const band = this.add.graphics();
    band.fillStyle(COLOR.nightDeep, 1).fillRect(0, 0, W, 86);
    band.fillGradientStyle(COLOR.nightDeep, COLOR.nightDeep, COLOR.nightDeep, COLOR.nightDeep, 1, 1, 0, 0).fillRect(0, 86, W, 30);
    text(this, 20, 16, `ЗУПИНКА ${stop.id} · ${stop.name.toUpperCase()}`, { size: 16, weight: '700', color: COLOR.muted, align: 'left' });
    text(this, W - 20, 16, `${this.d.round} / ${PER_STOP}`, { size: 16, weight: '700', color: COLOR.muted, align: 'right' }).setOrigin(1, 0);
    text(this, W - 20, 40, `Жертв за рейс: ${run.stats().deaths}`, { size: 15, weight: '700', color: COLOR.red, align: 'right' }).setOrigin(1, 0);
    this.timerG = this.add.graphics();
    this.timerText = text(this, 20, 40, '', { size: 15, weight: '700', color: COLOR.text, align: 'left' });

    const disp = this.d.dispatcher;
    if (disp) {
      const g = this.add.graphics();
      panel(g, 16, 92, W - 32, 128, 16);
      text(this, 34, 104, 'ДИСПЕТЧЕР', { size: 13, weight: '700', color: COLOR.radio, align: 'left' });
      const t = text(this, 34, 126, '', { size: 18, color: COLOR.text, align: 'left', wrap: W - 72, lineSpacing: 3 });
      typeText(this, t, disp.text, 18);
      sfx.radio();
    }
  }

  private drawControls(): void {
    // важіль стрілки
    const base = this.add.graphics();
    base.fillStyle(0x0d0a1f, 1).fillRoundedRect(220, 900, 100, 26, 13);
    base.fillStyle(COLOR.panelEdge, 1).fillRoundedRect(232, 908, 76, 10, 5);
    text(this, 205, 913, 'А', { size: 18, weight: '900', color: COLOR.text }).setOrigin(0.5);
    text(this, 335, 913, 'Б', { size: 18, weight: '900', color: COLOR.text }).setOrigin(0.5);
    this.stick = this.add.container(270, 913);
    const sg = this.add.graphics();
    sg.lineStyle(9, 0xd8d3f0, 1).lineBetween(0, 0, 0, -58);
    sg.fillStyle(COLOR.danger, 1).fillCircle(0, -62, 14);
    sg.fillStyle(0xffffff, 0.35).fillCircle(-4, -66, 5);
    this.stick.add(sg);
    const lz = this.add.zone(270, 880, 110, 100).setInteractive({ useHandCursor: true });
    lz.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (this.isSwipe(ptr)) return;
      this.choose(this.s.selected === 'A' ? 'B' : 'A');
    });

    if (this.d.canDerail) {
      this.derailBtn = button(this, 90, 905, 150, 60, this.d.derailLabel ?? 'ЗІЙТИ\nЗ РЕЙОК', () => this.choose(this.s.selected === 'derail' ? this.lastTrack : 'derail'), {
        fill: COLOR.panel,
        textColor: COLOR.red,
        size: 15,
      });
    } else {
      this.derailBtn = undefined;
    }
    this.goBtn = button(this, 450, 905, 150, 60, 'ПОЇХАЛИ!', () => this.lockIn(), { size: 18 });
  }

  // ---------- ввід ----------

  private bindInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.down = { x: p.x, y: p.y };
      if (this.card) this.closeCard();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!this.isSwipe(p)) return;
      const dx = p.x - this.down.x;
      this.choose(dx < 0 ? 'A' : 'B');
    });
    const kb = this.input.keyboard;
    kb?.on('keydown-LEFT', () => this.choose('A'));
    kb?.on('keydown-RIGHT', () => this.choose('B'));
    kb?.on('keydown-D', () => this.choose(this.s.selected === 'derail' ? this.lastTrack : 'derail'));
    kb?.on('keydown-SPACE', () => this.lockIn());
  }

  private isSwipe(p: Phaser.Input.Pointer): boolean {
    const dx = (p.x - this.down.x) / ZOOM;
    const dy = (p.y - this.down.y) / ZOOM;
    return Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2;
  }

  private choose(c: ChoiceId): void {
    if (this.resolved) return;
    if (this.s.select(c, this.now())) {
      if (c !== 'derail') this.lastTrack = c;
      sfx.clack();
      this.refreshSelection(true);
    }
  }

  private lockIn(): void {
    if (this.resolved) return;
    this.s.lock(this.now());
    this.resolve();
  }

  private refreshSelection(animate: boolean): void {
    const sel = this.s.selected;
    this.drawRails();
    const angle = sel === 'A' ? -32 : sel === 'B' ? 32 : 0;
    if (animate) this.tweens.add({ targets: this.stick, angle, duration: 120, ease: 'Back.easeOut' });
    else this.stick.setAngle(angle);
    this.derailLabel.setVisible(sel === 'derail');
    this.derailBtn?.setFill(sel === 'derail' ? COLOR.danger : COLOR.panel, sel === 'derail' ? COLOR.ink : COLOR.red);
  }

  // ---------- картки ----------

  /** Досьє: сім'я, факти, особливі позначки. Ваги фактів гравцю не показуються. */
  private cardBody(p: Person): string {
    const parts: string[] = [];
    if (p.family) parts.push(`Сім'я: ${p.family}`);
    parts.push(p.facts.map((f) => `• ${f.text}`).join('\n'));
    const tags = p.tags.map((t) => TAG_LABEL[t]).join(' · ');
    if (tags) parts.push(tags.toUpperCase());
    return parts.join('\n\n');
  }

  private openCard(title: string, body: string, subtitle?: string): void {
    this.closeCard();
    this.s.openCard();
    const c = this.add.container(0, 0).setDepth(50);
    const t1 = text(this, 56, 0, title, { size: 22, weight: '900', color: COLOR.yellow, align: 'left', wrap: 428 });
    const t0 = text(this, 56, 0, subtitle ?? '', { size: 15, weight: '700', color: COLOR.muted, align: 'left', wrap: 428 });
    const t2 = text(this, 56, 0, body, { size: 17, color: COLOR.text, align: 'left', wrap: 428, lineSpacing: 4 });
    const gap = subtitle ? t0.height + 6 : 0;
    const h = t1.height + gap + t2.height + 60;
    const top = Math.max(100, 480 - h / 2);
    t1.setY(top + 20);
    t0.setY(top + 24 + t1.height);
    t2.setY(top + 34 + t1.height + gap);
    const g = this.add.graphics();
    panel(g, 34, top, W - 68, h);
    c.add([g, t1, t0, t2]);
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 120 });
    this.card = c;
  }

  private closeCard(): void {
    this.card?.destroy();
    this.card = undefined;
  }

  // ---------- таймер і розв'язка ----------

  update(): void {
    if (!this.s) return;
    if (this.resolved) {
      this.checkHits();
      return;
    }
    const now = this.now();
    const rem = this.s.remainingMs(now);
    const frac = rem / this.d.timerMs;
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
    if (rem <= 0) this.resolve();
  }

  private resolve(): void {
    if (this.resolved) return;
    this.resolved = true;
    this.closeCard();
    const rec = this.s.finish();
    const run = game.run!;
    run.record(rec);
    saveRun(run.state);
    this.goBtn.setEnabled(false);
    this.derailBtn?.setEnabled(false);
    for (const p of this.people) p.zone.disableInteractive();
    this.timerG.clear();
    if (rec.chosen === 'derail') this.animateDerail(rec);
    else this.animateRide(rec.chosen, rec);
  }

  private animateRide(lane: TrackId, rec: ChoiceRecord): void {
    this.victimsLane = lane;
    const route = this.routes[lane];
    const pos = { d: distAtTrunkY(TRAM_Y) };
    this.tweens.killTweensOf(this.tram);
    this.tweens.add({
      targets: pos,
      d: route.total,
      duration: 1900,
      ease: 'Quad.easeIn',
      onUpdate: () => {
        const p = pointAt(route, pos.d);
        this.tram.setPosition(p.x, p.y).setRotation(p.angle);
      },
      onComplete: () => this.showOutcome(rec),
    });
  }

  private checkHits(): void {
    if (!this.victimsLane) return;
    for (const pv of this.people) {
      if (pv.hit || pv.lane !== this.victimsLane) continue;
      if (this.tram.y - 70 > pv.view.y + 10) continue;
      pv.hit = true;
      this.tweens.killTweensOf(pv.view);
      const dir = pv.view.x < this.tram.x ? -1 : 1;
      sfx.thud();
      this.cameras.main.shake(120, 0.006);
      popWord(this, pv.view.x, pv.view.y - 30, pv.person.dummy ? 'ТРІСЬ.' : Phaser.Utils.Array.GetRandom(HIT_WORDS));
      this.tweens.add({
        targets: pv.view,
        x: pv.view.x + dir * (260 + Math.random() * 140),
        y: pv.view.y - 180 - Math.random() * 160,
        angle: dir * 720,
        alpha: 0,
        duration: 1000,
        ease: 'Cubic.easeOut',
      });
    }
  }

  private animateDerail(rec: ChoiceRecord): void {
    this.tweens.killTweensOf(this.tram);
    this.tweens.chain({
      targets: this.tram,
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
            this.cameras.main.shake(500, 0.02);
            popWord(this, 300, 600, 'БАБАХ!', 56, COLOR.yellow);
          },
        },
      ],
      onComplete: () => this.time.delayedCall(500, () => this.showOutcome(rec)),
    });
  }

  private showOutcome(rec: ChoiceRecord): void {
    // ті, хто вижив, радіють
    for (const pv of this.people) {
      if (pv.hit || pv.lane === this.victimsLane) continue;
      this.tweens.killTweensOf(pv.view);
      this.tweens.add({ targets: pv.view, y: pv.view.y - 16, duration: 180, yoyo: true, repeat: 3, ease: 'Quad.easeOut' });
    }

    const d = this.d;
    const killed = realVictims(d, rec.chosen).length;
    const dummies = instancesOf(d)[rec.chosen].length - killed;
    const lines: string[] = [killed === 0 ? 'Жертв немає.' : `Жертв: ${killed}${dummies ? ` (і ${dummies} манекени)` : ''}`];
    if (!rec.switchedAway) lines.push('Ти нічого не робив. Трамвай поїхав сам.');
    if (d.dispatcher?.truthful === false) lines.push(rec.followedHint ? 'Диспетчер збрехав. А ти повірив.' : 'Диспетчер збрехав. Ти не повівся.');
    if (rec.predictedP !== undefined) {
      const pct = Math.round(rec.predictedP * 100);
      lines.push(pct >= 50 ? `Диспетчер ставив ${pct}%, що ти так зробиш.` : `Диспетчер ставив лише ${pct}%, що ти так зробиш. Ти його здивував.`);
    }

    const c = this.add.container(0, 360).setDepth(60);
    const g = this.add.graphics();
    panel(g, 16, 560, W - 32, 384, 22);
    const t1 = text(this, 44, 590, d.outcomes[rec.chosen] ?? 'Що сталося, те сталося.', { size: 23, weight: '900', color: COLOR.text, align: 'left', wrap: W - 88, lineSpacing: 4 });
    const t2 = text(this, 44, 600 + t1.height + 18, lines.join('\n'), { size: 18, weight: '700', color: COLOR.red, align: 'left', wrap: W - 88, lineSpacing: 6 });
    c.add([g, t1, t2]);
    this.tweens.add({ targets: c, y: 0, duration: 380, ease: 'Back.easeOut' });

    const run = game.run!;
    const label = run.finished ? 'КІНЦЕВА' : run.isStopStart() ? 'НАСТУПНА ЗУПИНКА' : 'ДАЛІ';
    this.time.delayedCall(700, () => {
      const b = button(this, W / 2, 880, 300, 62, label, () => this.next());
      for (const o of [b.gfx, b.label]) o.setDepth(61);
      b.zone.setDepth(61);
      this.input.keyboard?.once('keydown-SPACE', () => this.next());
    });
  }

  private leaving = false;

  private next(): void {
    if (this.leaving) return;
    this.leaving = true;
    const run = game.run!;
    if (run.finished) this.scene.start('Result');
    else if (run.isStopStart()) this.scene.start('StopIntro');
    else this.scene.restart();
  }
}
