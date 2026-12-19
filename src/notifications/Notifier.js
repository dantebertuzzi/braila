export class Notifier {
  #enabled = false;

  constructor({ enabled = false } = {}) {
    this.#enabled = Boolean(enabled);
  }

  get isSupported() {
    return typeof globalThis.Notification === 'function';
  }

  get permission() {
    return this.isSupported ? globalThis.Notification.permission : 'denied';
  }

  get isEnabled() {
    return this.isSupported && this.#enabled && this.permission === 'granted';
  }

  setEnabled(enabled) {
    this.#enabled = Boolean(enabled);
  }

  async toggle() {
    if (!this.isSupported) return false;

    if (this.isEnabled) {
      this.#enabled = false;
      return false;
    }

    if (this.permission === 'granted') {
      this.#enabled = true;
      return true;
    }

    if (this.permission === 'denied') {
      this.#enabled = false;
      return false;
    }

    try {
      const result = await globalThis.Notification.requestPermission();
      this.#enabled = result === 'granted';
      return this.#enabled;
    } catch {
      this.#enabled = false;
      return false;
    }
  }

  notifyCycleComplete(isBreak, nextMinutes) {
    if (!this.isEnabled) return null;
    const title = isBreak ? 'Study session complete!' : 'Break is over!';
    const body = isBreak
      ? `Time for a ${nextMinutes} min break.`
      : `Back to a ${nextMinutes} min study session.`;

    try {
      return new globalThis.Notification(title, {
        body,
        tag: 'braila-cycle',
        icon: './favicon.png',
      });
    } catch {
      return null;
    }
  }
}
