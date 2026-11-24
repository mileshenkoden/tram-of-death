import Phaser from 'phaser';
import { unlockAudio } from './audio/sfx';
import { MenuScene } from './scenes/Menu';
import { ResultScene } from './scenes/Result';
import { RideScene } from './scenes/Ride';
import { StopIntroScene } from './scenes/StopIntro';
import { COLOR, H, W, ZOOM } from './ui/theme';

async function waitForFonts(): Promise<void> {
  if (!document.fonts) return;
  const loads = ['400 20px Rubik', '700 20px Rubik', '900 20px Rubik', 'italic 700 20px Rubik'].map((f) => document.fonts.load(f));
  await Promise.race([Promise.allSettled(loads), new Promise((r) => setTimeout(r, 2500))]);
}

async function boot(): Promise<void> {
  await waitForFonts();
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'app',
    backgroundColor: COLOR.nightCss,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: W * ZOOM, height: H * ZOOM },
    render: { antialias: true },
    scene: [MenuScene, StopIntroScene, RideScene, ResultScene],
  });
  window.addEventListener('pointerdown', unlockAudio);

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  }
}

void boot();
