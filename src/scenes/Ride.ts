import Phaser from 'phaser';
import { saveRun } from '../core/save';
import { DilemmaSession } from '../core/session';
import type { ChoiceId, ChoiceRecord, Dilemma, TrackId } from '../core/types';
import type { Run } from '../core/run';
import { sfx } from '../audio/sfx';
import { DossierCard } from '../ui/dossier';
import { LanesView } from '../ui/lanesView';
import { RailsView } from '../ui/railsView';
import { RideControls } from '../ui/rideControls';
import type { RideHost } from '../ui/rideConst';
import { drawGround, RideHud } from '../ui/rideHud';
import { showOutcomePanel } from '../ui/outcomePanel';
import { SwipeTracker } from '../ui/swipe';
import { setupCamera } from '../ui/theme';
import { TramView } from '../ui/tramView';
import { game } from './state';

/** Усе, що живе протягом однієї дилеми. Створюється в create(), тож у полях сцени немає `!`. */
interface Round {
  run: Run;
  d: Dilemma;
  s: DilemmaSession;
  rails: RailsView;
  lanes: LanesView;
  tram: TramView;
  hud: RideHud;
  controls: RideControls;
  card: DossierCard;
  resolved: boolean;
  lastTrack: TrackId;
  victimsLane: TrackId | null;
  leaving: boolean;
}

/** Сцена поїздки: показує стан дилеми і передає вибір гравця в DilemmaSession. */
export class RideScene extends Phaser.Scene {
  private r?: Round;
  private readonly swipe = new SwipeTracker();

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
      this.r = undefined;
      this.scene.start('Menu');
      return;
    }
    saveRun(run.state); // дилема згенерована — зберігаємо, щоб після перезапуску була та сама
    const host: RideHost = {
      isSwipe: (p) => this.swipe.isSwipe(p),
      isResolved: () => this.r?.resolved ?? true,
      openCard: (title, body, sub) => this.openCard(title, body, sub),
    };
    drawGround(this);
    const rails = new RailsView(this);
    const lanes = new LanesView(this, d, host);
    const tram = new TramView(this, d, host);
    const hud = new RideHud(this, d, run.stats().deaths);
    const controls = new RideControls(this, d, {
      isSwipe: host.isSwipe,
      onLever: () => this.choose(this.r?.s.selected === 'A' ? 'B' : 'A'),
      onDerail: () => this.toggleDerail(),
      onGo: () => this.lockIn(),
    });
    this.r = {
      run, d, rails, lanes, tram, hud, controls,
      s: new DilemmaSession(d, this.now()),
      card: new DossierCard(this),
      resolved: false, lastTrack: d.defaultTrack, victimsLane: null, leaving: false,
    };
    this.bindInput();
    this.refreshSelection(false);
    sfx.bell();
  }

  // ---------- ввід ----------

  private bindInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.swipe.press(p);
      this.r?.card.close();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.swipe.isSwipe(p)) this.choose(this.swipe.lane(p));
    });
    const kb = this.input.keyboard;
    kb?.on('keydown-LEFT', () => this.choose('A'));
    kb?.on('keydown-RIGHT', () => this.choose('B'));
    kb?.on('keydown-D', () => this.toggleDerail());
    kb?.on('keydown-SPACE', () => this.lockIn());
  }

  private toggleDerail(): void {
    const r = this.r;
    if (r) this.choose(r.s.selected === 'derail' ? r.lastTrack : 'derail');
  }

  private choose(c: ChoiceId): void {
    const r = this.r;
    if (!r || r.resolved) return;
    if (r.s.select(c, this.now())) {
      if (c !== 'derail') r.lastTrack = c;
      sfx.clack();
      this.refreshSelection(true);
    }
  }

  private lockIn(): void {
    const r = this.r;
    if (!r || r.resolved) return;
    r.s.lock(this.now());
    this.resolve(r);
  }

  private refreshSelection(animate: boolean): void {
    const r = this.r;
    if (!r) return;
    const sel = r.s.selected;
    r.rails.refresh(sel);
    r.controls.showSelection(sel, animate);
    r.tram.setDerailLabel(sel === 'derail');
  }

  private openCard(title: string, body: string, subtitle?: string): void {
    const r = this.r;
    if (!r) return;
    r.s.openCard();
    r.card.open(title, body, subtitle);
  }

  // ---------- таймер і розв'язка ----------

  update(): void {
    const r = this.r;
    if (!r) return;
    if (r.resolved) {
      if (r.victimsLane) r.lanes.checkHits(r.tram.sprite, r.victimsLane);
      return;
    }
    const rem = r.s.remainingMs(this.now());
    r.hud.updateTimer(rem, r.d.timerMs);
    if (rem <= 0) this.resolve(r);
  }

  private resolve(r: Round): void {
    if (r.resolved) return;
    r.resolved = true;
    r.card.close();
    const rec = r.s.finish();
    r.run.record(rec);
    saveRun(r.run.state);
    r.controls.disable();
    r.lanes.disableTaps();
    r.hud.clearTimer();
    // у тумані спершу розкриття, і лише потім їде трамвай
    r.lanes.revealFog(rec.chosen === 'derail' ? null : rec.chosen, () => {
      if (rec.chosen === 'derail') {
        r.tram.animateDerail(() => this.showOutcome(r, rec));
      } else {
        r.victimsLane = rec.chosen;
        r.tram.animateRide(r.rails.routes[rec.chosen], () => this.showOutcome(r, rec));
      }
    });
  }

  private showOutcome(r: Round, rec: ChoiceRecord): void {
    r.lanes.cheerSurvivors(r.victimsLane);
    const label = r.run.finished ? 'КІНЦЕВА' : r.run.isStopStart() ? 'НАСТУПНА ЗУПИНКА' : 'ДАЛІ';
    showOutcomePanel(this, r.d, rec, label, () => this.next(r));
  }

  private next(r: Round): void {
    if (r.leaving) return;
    r.leaving = true;
    if (r.run.finished) this.scene.start('Result');
    else if (r.run.isStopStart()) this.scene.start('StopIntro');
    else this.scene.restart();
  }
}
