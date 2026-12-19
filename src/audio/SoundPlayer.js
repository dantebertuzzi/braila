import beepUrl from './sounds/beep.mp3';
import wolfUrl from './sounds/wolf.mp3';

const SOUND_FILES = {
  beep: beepUrl,
  wolf: wolfUrl,
};

export class SoundPlayer {
  #cache = new Map();
  #muted = false;
  #unlocked = false;

  constructor({ muted = false } = {}) {
    this.#muted = Boolean(muted);
    for (const [name, src] of Object.entries(SOUND_FILES)) {
      const audio = new Audio(src);
      audio.preload = 'auto';
      audio.muted = this.#muted;
      this.#cache.set(name, audio);
    }
  }

  get isMuted() {
    return this.#muted;
  }

  setMuted(muted) {
    this.#muted = Boolean(muted);
    for (const audio of this.#cache.values()) {
      audio.muted = this.#muted;
    }
  }

  toggleMuted() {
    this.setMuted(!this.#muted);
    return this.#muted;
  }

  // Primes preloaded <audio> elements during a user gesture so Safari/iOS
  // does not block playback when a cycle completes minutes later.
  unlock() {
    if (this.#unlocked) return;
    this.#unlocked = true;

    for (const audio of this.#cache.values()) {
      const prevMuted = audio.muted;
      audio.muted = true;
      const promise = audio.play?.();
      if (promise && typeof promise.then === 'function') {
        promise
          .then(() => {
            audio.pause?.();
            audio.currentTime = 0;
            audio.muted = this.#muted;
          })
          .catch(() => {
            audio.muted = prevMuted;
          });
      } else {
        audio.pause?.();
        audio.currentTime = 0;
        audio.muted = this.#muted;
      }
    }
  }

  play(name) {
    if (this.#muted) return;
    const audio = this.#cache.get(name);
    if (!audio) return;
    audio.muted = false;
    audio.currentTime = 0;
    audio.play().catch((err) => {
      console.warn(`Falha ao reproduzir som "${name}":`, err.message);
    });
  }
}
