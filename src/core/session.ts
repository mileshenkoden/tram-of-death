import type { ChoiceId, ChoiceRecord, Dilemma } from './types';

/** Одна дилема: що обрано, скільки вагався, коли вирішив. Час передається ззовні, тому клас легко тестувати. */
export class DilemmaSession {
  selected: ChoiceId;
  leverFlips = 0;
  cardsOpened = 0;
  private lastChangeMs: number | null = null;
  private lockedAtMs: number | null = null;

  constructor(
    readonly dilemma: Dilemma,
    private readonly startMs: number,
  ) {
    this.selected = dilemma.defaultTrack;
  }

  get locked(): boolean {
    return this.lockedAtMs !== null;
  }

  /** Повертає true, якщо вибір змінився. */
  select(choice: ChoiceId, nowMs: number): boolean {
    if (this.locked || this.expired(nowMs) || choice === this.selected) return false;
    if (choice === 'derail' && !this.dilemma.canDerail) return false;
    this.selected = choice;
    this.leverFlips++;
    this.lastChangeMs = nowMs;
    return true;
  }

  openCard(): void {
    this.cardsOpened++;
  }

  lock(nowMs: number): void {
    if (!this.locked) this.lockedAtMs = Math.min(nowMs, this.startMs + this.dilemma.timerMs);
  }

  remainingMs(nowMs: number): number {
    if (this.lockedAtMs !== null) return 0;
    return Math.max(0, this.dilemma.timerMs - (nowMs - this.startMs));
  }

  expired(nowMs: number): boolean {
    return this.remainingMs(nowMs) <= 0;
  }

  finish(): ChoiceRecord {
    const d = this.dilemma;
    const end = this.lockedAtMs ?? this.lastChangeMs ?? this.startMs + d.timerMs;
    const timeMs = Math.min(d.timerMs, Math.max(0, end - this.startMs));
    const hint = d.dispatcher?.hint;
    return {
      dilemmaId: d.id,
      chosen: this.selected,
      switchedAway: this.selected !== d.defaultTrack,
      timeMs,
      leverFlips: this.leverFlips,
      cardsOpened: this.cardsOpened,
      followedHint: hint ? this.selected === hint : null,
    };
  }
}
