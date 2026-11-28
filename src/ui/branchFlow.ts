import type Phaser from 'phaser';
import { saveRun } from '../core/save';
import { BranchSession, type Run } from '../core/run';
import type { Dilemma, TrackId } from '../core/types';
import { sfx } from '../audio/sfx';
import { arrowHeader, arrowView, drawBranchMarks } from './branchView';
import { DossierCard } from './dossier';
import { LanesView } from './lanesView';
import { showOutcomePanel } from './outcomePanel';
import { RailsView } from './railsView';
import type { RideHost } from './rideConst';
import { RideControls } from './rideControls';
import { drawGround, RideHud } from './rideHud';
import { SwipeTracker } from './swipe';
import { TramView } from './tramView';

export interface BranchEnv {
  now(): number;
  /** Перехід після панелі наслідку (далі / зупинка / кінець). */
  next(): void;
}

/**
 * Екран однієї стрілки Розгалуження. Таймер і шлях веде BranchSession (ядро), тут лише показ і ввід.
 * Після вибору «далі» сцена перезапускається з тією самою сесією: наступна стрілка з повним таймером.
 */
export class BranchFlow {
  private readonly step: number;
  private readonly swipe = new SwipeTracker();
  private readonly card: DossierCard;
  private ui?: { rails: RailsView; lanes: LanesView; tram: TramView; hud: RideHud; controls: RideControls };
  private resolved = false;
  private hitTrack?: TrackId;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly run: Run,
    private readonly d: Dilemma,
    private readonly s: BranchSession,
    private readonly env: BranchEnv,
  ) {
    this.step = s.path.length;
    this.card = new DossierCard(scene);
    drawGround(scene);
    const a = s.arrow;
    if (!a) {
      this.resolved = true;
      this.finish();
      return;
    }
    const host: RideHost = {
      isSwipe: (p) => this.swipe.isSwipe(p),
      isResolved: () => this.resolved,
      openCard: (title, body, sub) => {
        s.cardsOpened++;
        this.card.open(title, body, sub);
      },
    };
    const view = arrowView(d, a);
    const rails = new RailsView(scene);
    const lanes = new LanesView(scene, view, host);
    drawBranchMarks(scene, a, host);
    const tram = new TramView(scene, view, host);
    const hud = new RideHud(scene, view, run.stats().deaths);
    arrowHeader(scene, a, d.branch?.arrows.length ?? 1, s.path);
    const controls = new RideControls(scene, view, {
      isSwipe: host.isSwipe,
      onLever: () => this.choose(s.selected === 'A' ? 'B' : 'A'),
      onDerail: () => undefined,
      onGo: () => this.lockIn(),
    });
    this.ui = { rails, lanes, tram, hud, controls };
    this.bindInput();
    this.refresh(false);
    sfx.bell();
  }

  private bindInput(): void {
    const sc = this.scene;
    sc.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.swipe.press(p);
      this.card.close();
    });
    sc.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.swipe.isSwipe(p)) this.choose(this.swipe.lane(p));
    });
    const kb = sc.input.keyboard;
    kb?.on('keydown-LEFT', () => this.choose('A'));
    kb?.on('keydown-RIGHT', () => this.choose('B'));
    kb?.on('keydown-SPACE', () => this.lockIn());
  }

  private choose(t: TrackId): void {
    if (this.resolved || !this.s.select(t, this.env.now())) return;
    sfx.clack();
    this.refresh(true);
  }

  private lockIn(): void {
    if (this.resolved) return;
    this.s.lock(this.env.now());
    this.commitIfReady();
  }

  private refresh(animate: boolean): void {
    this.ui?.rails.refresh(this.s.selected);
    this.ui?.controls.showSelection(this.s.selected, animate);
  }

  update(): void {
    const ui = this.ui;
    if (ui && this.hitTrack) ui.lanes.checkHits(ui.tram.sprite, this.hitTrack);
    if (!ui || this.resolved) return;
    const rem = this.s.remainingMs(this.env.now());
    ui.hud.updateTimer(rem, this.s.arrow?.timerMs ?? this.d.timerMs);
    this.commitIfReady();
  }

  /** Стрілку зафіксовано (кнопкою чи таймером) — їдемо обраною колією. */
  private commitIfReady(): void {
    const track = this.s.path[this.step];
    const ui = this.ui;
    if (!track || !ui || this.resolved) return;
    this.resolved = true;
    this.card.close();
    ui.controls.disable();
    ui.lanes.disableTaps();
    ui.hud.clearTimer();
    ui.lanes.revealFog(track, () =>
      ui.tram.animateRide(ui.rails.routes[track], () => this.scene.time.delayedCall(450, () => this.afterRide())),
    );
    this.hitTrack = track;
  }

  private afterRide(): void {
    if (this.s.done) this.finish();
    else this.scene.scene.restart({ branch: this.s });
  }

  private finish(): void {
    const rec = this.s.finish();
    this.run.record(rec);
    saveRun(this.run.state);
    const label = this.run.finished ? 'КІНЦЕВА' : this.run.isStopStart() ? 'НАСТУПНА ЗУПИНКА' : 'ДАЛІ';
    showOutcomePanel(this.scene, this.d, rec, label, () => this.env.next());
  }
}
