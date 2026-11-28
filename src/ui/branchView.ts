import type Phaser from 'phaser';
import type { Arrow, Dilemma, TrackId } from '../core/types';
import { LANE_X, type RideHost } from './rideConst';
import { COLOR, text, W } from './theme';

/** Одна стрілка як звичайна дилема: компоненти поїздки працюють без змін. rolled кладеться у view.tracks лише для revealFog після вибору; до розкриття FogLane його не читає. */
export function arrowView(d: Dilemma, a: Arrow): Dilemma {
  const tracks = { A: a.tracks.A.groups, B: a.tracks.B.groups };
  // у тумані колія береться зі сценарію, що випав (fog.outcomes), а не з tracks
  if (a.fog) tracks[a.fog.track] = a.fog.outcomes[a.fog.rolled]?.groups ?? [];
  const { branch: _b, passengers: _p, fog: _f, dispatcher: _d, ...rest } = d;
  return {
    ...rest,
    timerMs: a.timerMs,
    defaultTrack: a.defaultTrack,
    tracks,
    canDerail: false,
    outcomes: a.outcomes ?? {},
    ...(a.fog ? { fog: a.fog } : {}),
    ...(a.dispatcher ? { dispatcher: a.dispatcher } : {}),
    ...(a.predicted ? { predicted: a.predicted } : {}),
  };
}

/** Заголовок стрілки в HUD: «СТРІЛКА 2 / 3 · шлях A→». */
export function arrowHeader(scene: Phaser.Scene, a: Arrow, total: number, path: readonly TrackId[]): void {
  const trail = path.length ? ` · шлях ${path.join('→')}→` : '';
  text(scene, W / 2 + 10, 40, `СТРІЛКА ${a.index + 1} / ${total}${trail}`, { size: 14, weight: '900', color: COLOR.yellow }).setOrigin(0.5, 0);
}

/** Підписи на коліях: «ВИХІД» і силует наступної розвилки з «до N на колії». Склад не показується. */
export function drawBranchMarks(scene: Phaser.Scene, a: Arrow, host: RideHost): void {
  const peek = a.peek;
  if (!peek) return;
  for (const lane of ['A', 'B'] as TrackId[]) {
    const x = LANE_X[lane];
    const g = scene.add.graphics();
    if (a.tracks[lane].leadsTo === null) {
      text(scene, x, 526, 'ВИХІД\nтрамвай стане', { size: 14, weight: '700', color: COLOR.muted, lineSpacing: 2 })
        .setOrigin(0.5)
        .setBackgroundColor('rgba(13,10,31,0.88)')
        .setPadding(8, 4, 8, 4);
      continue;
    }
    g.fillStyle(COLOR.panel, 0.96).fillRoundedRect(x - 112, 494, 224, 64, 14);
    g.lineStyle(2, COLOR.tram, 1).strokeRoundedRect(x - 112, 494, 224, 64, 14);
    g.fillStyle(0x4a4366, 1);
    for (let k = 0; k < 3; k++) g.fillCircle(x - 92, 512 + k * 14, 5);
    const crowd = peek.crowd ? `\n${peek.crowd}` : '';
    text(scene, x + 10, 526, `ДАЛІ РОЗВИЛКА\nдо ${peek.maxCount} на колії${crowd}`, { size: 14, weight: '700', color: COLOR.text, lineSpacing: 1 }).setOrigin(0.5);
    const zone = scene.add.zone(x, 526, 224, 66).setInteractive({ useHandCursor: true });
    zone.on('pointerup', (ptr: Phaser.Input.Pointer) => {
      if (host.isSwipe(ptr) || host.isResolved()) return;
      const kind = peek.crowd ? `Схоже на: ${peek.crowd}.\n` : '';
      host.openCard('Далі розвилка', `До ${peek.maxCount} на колії.\n${kind}Хто саме там, видно лише на місці.\nПередумати на наступній стрілці не вийде.`);
    });
  }
}
