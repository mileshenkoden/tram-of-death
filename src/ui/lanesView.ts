import Phaser from 'phaser';
import { expandGroups, instancesOf } from '../core/options';
import { groupLabels } from '../gen/labels';
import type { Dilemma, Person, TrackId } from '../core/types';
import { sfx } from '../audio/sfx';
import { FogLane } from './fogView';
import { crowdBody, personBody, personTitle } from './dossier';
import { popWord, drawPerson } from './figures';
import { LANE_X, TRACK_LETTER, type RideHost } from './rideConst';
import { COLOR, text } from './theme';

const HIT_WORDS = ['БАЦ!', 'ХРЯСЬ!', 'ДЗИНЬ!', 'ОЙ.', 'БУМ!'];
const ROW_X: Record<number, number[]> = { 1: [0], 2: [-26, 26], 3: [-48, 0, 48] };

interface PersonView {
  person: Person;
  lane: TrackId;
  view: Phaser.GameObjects.Container;
  zone: Phaser.GameObjects.Zone;
  hit: boolean;
}

/** Люди на коліях: фігури, плашки натовпу, підписи колій, збивання й радість тих, хто вижив. */
export class LanesView {
  private readonly people: PersonView[] = [];
  private fogLane?: FogLane;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly d: Dilemma,
    private readonly host: RideHost,
  ) {
    for (const lane of ['A', 'B'] as TrackId[]) {
      if (d.fog?.track === lane) this.fogLane = new FogLane(scene, d.fog, lane, host);
      else this.addPeople(lane, expandGroups(d.tracks[lane]));
      this.addCaption(lane);
    }
  }

  /** Розкриває туман (якщо він є): реальні люди з'являються лише тут. Невибрана колія — сірим. */
  revealFog(chosen: TrackId | null, onDone: () => void): void {
    const fog = this.d.fog;
    if (!fog || !this.fogLane) return onDone();
    this.fogLane.reveal(() => {
      const before = this.people.length;
      this.addPeople(fog.track, instancesOf(this.d)[fog.track]);
      this.people.slice(before).forEach((pv) => {
        pv.view.setAlpha(0);
        this.scene.tweens.add({ targets: pv.view, alpha: chosen === fog.track ? 1 : 0.45, duration: 400 });
      });
      this.scene.time.delayedCall(700, onDone);
    });
  }

  private tappable(zone: Phaser.GameObjects.Zone, onTap: () => void): void {
    zone.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (this.host.isSwipe(ptr) || this.host.isResolved()) return;
      onTap();
    });
  }

  private addPeople(lane: TrackId, all: Person[]): void {
    const scene = this.scene;
    const crowd = all.length > 6;
    const shown = crowd ? all.slice(0, 5) : all;
    const x0 = LANE_X[lane];
    shown.forEach((p, i) => {
      const row = Math.floor(i / 3);
      const inRow = Math.min(3, shown.length - row * 3);
      const y = shown.length <= 3 ? 375 : 340 + row * 76;
      const x = x0 + (ROW_X[inRow]?.[i % 3] ?? 0);
      const view = drawPerson(scene, x, y, p);
      scene.tweens.add({ targets: view, angle: { from: -4, to: 4 }, duration: 260 + Math.random() * 200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const zone = scene.add.zone(x, y - 6, 46, 76).setInteractive({ useHandCursor: true });
      this.tappable(zone, () => this.host.openCard(personTitle(p), personBody(p), p.role));
      this.people.push({ person: p, lane, view, zone, hit: false });
    });
    const last = all[shown.length];
    if (!crowd || !last) return;
    // натовп: плашка «+N», тап — склад натовпу
    const view = scene.add.container(x0, 470);
    const g = scene.add.graphics();
    g.fillStyle(COLOR.danger, 1).fillRoundedRect(-58, -20, 116, 40, 20);
    view.add([g, text(scene, 0, 0, `+${all.length - shown.length}`, { size: 22, weight: '900', color: COLOR.ink }).setOrigin(0.5)]);
    const zone = scene.add.zone(x0, 470, 116, 44).setInteractive({ useHandCursor: true });
    this.tappable(zone, () => this.host.openCard(groupLabels(this.d.tracks[lane]).join(', '), crowdBody(all)));
    this.people.push({ person: last, lane, view, zone, hit: false });
  }

  private addCaption(lane: TrackId): void {
    const x0 = LANE_X[lane];
    const badge = this.scene.add.graphics();
    badge.fillStyle(COLOR.tram, 1).fillCircle(x0, 248, 15);
    text(this.scene, x0, 248, TRACK_LETTER[lane], { size: 18, weight: '900', color: COLOR.ink }).setOrigin(0.5);
    const label = this.d.fog?.track === lane ? 'У ТУМАНІ' : groupLabels(this.d.tracks[lane]).join('\n');
    text(this.scene, x0, 270, label, { size: 14, weight: '700', color: COLOR.text, wrap: 236, lineSpacing: 2 })
      .setOrigin(0.5, 0)
      .setBackgroundColor('rgba(13,10,31,0.88)')
      .setPadding(8, 4, 8, 4);
  }

  /** Після розв'язки людей більше не можна торкатись. */
  disableTaps(): void {
    this.fogLane?.disableTaps();
    for (const p of this.people) p.zone.disableInteractive();
  }

  /** Збиває тих, до кого дістався трамвай на колії `lane`. */
  checkHits(tram: Phaser.GameObjects.Container, lane: TrackId): void {
    const scene = this.scene;
    for (const pv of this.people) {
      if (pv.hit || pv.lane !== lane) continue;
      if (tram.y - 70 > pv.view.y + 10) continue;
      pv.hit = true;
      scene.tweens.killTweensOf(pv.view);
      const dir = pv.view.x < tram.x ? -1 : 1;
      sfx.thud();
      scene.cameras.main.shake(120, 0.006);
      popWord(scene, pv.view.x, pv.view.y - 30, pv.person.dummy ? 'ТРІСЬ.' : Phaser.Utils.Array.GetRandom(HIT_WORDS));
      scene.tweens.add({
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

  /** Ті, хто вижив, радіють. `victims` — колія, якою їхав трамвай (null — зійшов з рейок). */
  cheerSurvivors(victims: TrackId | null): void {
    for (const pv of this.people) {
      if (pv.hit || pv.lane === victims) continue;
      this.scene.tweens.killTweensOf(pv.view);
      this.scene.tweens.add({ targets: pv.view, y: pv.view.y - 16, duration: 180, yoyo: true, repeat: 3, ease: 'Quad.easeOut' });
    }
  }
}
