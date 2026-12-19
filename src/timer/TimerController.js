import { DEFAULT_STUDY_TIME_MIN, DEFAULT_BREAK_TIME_MIN } from './timerConstants.js';
import { SoundPlayer } from '../audio/SoundPlayer.js';
import { Notifier } from '../notifications/Notifier.js';

const STORAGE_KEY = 'braila.timer.v1';
const DEFAULT_TITLE = 'Brai.la - Productivity Timer & Focus Sessions';

const PLAY_ICON =
  '<svg class="icon" data-icon="play" viewBox="0 0 16 16" width="20" height="20" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M4 2h2v2h2v2h2v1h2v2h-2v1H8v2H6v2H4z"/></svg>';
const PAUSE_ICON =
  '<svg class="icon" data-icon="pause" viewBox="0 0 16 16" width="20" height="20" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M3 2h4v12H3zm6 0h4v12H9z"/></svg>';
const SOUND_ON_ICON =
  '<svg class="icon" data-icon="sound-on" viewBox="0 0 16 16" width="20" height="20" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M2 6h3v4H2zm3-2h2v8H5zm2-2h2v12H7zm3 3h1v1h-1zm1 1h1v4h-1zm-1 4h1v1h-1zm3-7h1v1h-1zm1 1h1v8h-1zm-1 8h1v1h-1z"/></svg>';
const SOUND_OFF_ICON =
  '<svg class="icon" data-icon="sound-off" viewBox="0 0 16 16" width="20" height="20" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M2 6h3v4H2zm3-2h2v8H5zm2-2h2v12H7zm3 3h1v1h-1zm4 0h1v1h-1zm-3 1h1v1h-1zm2 0h1v1h-1zm-1 1h1v2h-1zm-1 2h1v1h-1zm2 0h1v1h-1zm-3 1h1v1h-1zm4 0h1v1h-1z"/></svg>';

function clampInt(value, min, max, fallback) {
  const parsed = parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export class TimerController {
  constructor(root = document) {
    this.root = root;
    this.worker = new Worker(new URL('./timer.worker.js', import.meta.url), { type: 'module' });
    this.sounds = new SoundPlayer();
    this.notifier = new Notifier();

    this.studyTimeMin = DEFAULT_STUDY_TIME_MIN;
    this.breakTimeMin = DEFAULT_BREAK_TIME_MIN;
    this.cyclesCompleted = 0;
    this.isRunning = false;
    this.isPaused = false;
    this.isBreak = false;

    this.els = {
      start: root.getElementById('start'),
      stop: root.getElementById('stop'),
      reset: root.getElementById('reset'),
      mute: root.getElementById('mute'),
      notify: root.getElementById('notify'),
      display: root.querySelector('.time-display'),
      phase: root.getElementById('phase'),
      phaseLabel: root.querySelector('#phase .phase-label'),
      studyInput: root.getElementById('study-time'),
      breakInput: root.getElementById('break-time'),
      studyValue: root.getElementById('study-value'),
      breakValue: root.getElementById('break-value'),
      cycles: root.getElementById('cycles'),
    };

    const hasSavedState = this.#loadState();
    this.minutes = this.studyTimeMin;
    this.seconds = 0;
    this.els.stop.disabled = true;

    this.#onKeyDown = (e) => this.#handleKeyDown(e);
    this.#bindEvents();
    this.worker.onmessage = (e) => this.#handleWorkerMessage(e.data);
    if (hasSavedState) {
      this.worker.postMessage({
        command: 'updateSettings',
        studyTime: this.studyTimeMin,
        breakTime: this.breakTimeMin,
      });
    }
    this.#syncSettingsUI();
    this.#syncPhaseUI();
    this.#syncSoundUI();
    this.#syncNotifyUI();
    this.#render();
  }

  #onKeyDown;

  #bindEvents() {
    this.els.start.addEventListener('click', () => this.toggle());
    this.els.stop.addEventListener('click', () => this.stop());
    this.els.reset.addEventListener('click', () => this.reset());
    this.els.mute?.addEventListener('click', () => this.toggleMute());
    this.els.notify?.addEventListener('click', () => this.toggleNotifications());
    this.els.studyInput.addEventListener('input', () => this.#updateSettings());
    this.els.breakInput.addEventListener('input', () => this.#updateSettings());
    this.root.addEventListener('keydown', this.#onKeyDown);
  }

  #handleKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') {
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      this.toggle();
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      this.reset();
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      this.toggleMute();
    }
  }

  #handleWorkerMessage(data) {
    if (data.type === 'update') {
      this.minutes = data.minutes;
      this.seconds = data.seconds;
      this.#render();
    } else if (data.type === 'cycleComplete') {
      this.#onCycleComplete(data.isBreak);
    }
  }

  toggle() {
    this.isRunning ? this.pause() : this.start();
  }

  start() {
    const wasPaused = this.isPaused;
    this.sounds.unlock();
    const payload = { command: 'start', minutes: this.minutes, seconds: this.seconds };
    if (wasPaused) payload.resume = true;
    this.worker.postMessage(payload);
    this.isRunning = true;
    this.isPaused = false;
    this.#setStartButtonState(true);
    this.els.stop.disabled = false;
    document.body.classList.remove('paused-background');
    this.#syncPhaseUI();
    this.#updateDocumentTitle();
  }

  pause() {
    this.worker.postMessage({ command: 'pause' });
    this.isRunning = false;
    this.isPaused = true;
    this.#setStartButtonState(false);
    document.body.classList.add('paused-background');
    this.#syncPhaseUI();
    this.#updateDocumentTitle();
  }

  stop() {
    this.worker.postMessage({ command: 'stop', studyTime: this.studyTimeMin });
    this.isRunning = false;
    this.isPaused = false;
    this.minutes = this.studyTimeMin;
    this.seconds = 0;
    this.isBreak = false;
    document.body.classList.remove('paused-background', 'finished-background');
    this.#setStartButtonState(false);
    this.els.stop.disabled = true;
    this.#syncPhaseUI();
    this.#render();
  }

  reset() {
    this.stop();
    this.cyclesCompleted = 0;
    this.els.cycles.textContent = `Completed cycles: ${this.cyclesCompleted}`;
    this.#saveState();
  }

  toggleMute() {
    this.sounds.toggleMuted();
    this.#syncSoundUI();
    this.#saveState();
  }

  async toggleNotifications() {
    await this.notifier.toggle();
    this.#syncNotifyUI();
    this.#saveState();
  }

  destroy() {
    this.root.removeEventListener('keydown', this.#onKeyDown);
    this.worker.terminate?.();
  }

  #setStartButtonState(running) {
    this.els.start.innerHTML = running ? PAUSE_ICON : PLAY_ICON;
    this.els.start.setAttribute('aria-label', running ? 'Pause timer' : 'Start timer');
    this.els.start.setAttribute('title', running ? 'Pause (Space)' : 'Start (Space)');
  }

  #syncSoundUI() {
    if (!this.els.mute) return;
    const muted = this.sounds.isMuted;
    this.els.mute.innerHTML = muted ? SOUND_OFF_ICON : SOUND_ON_ICON;
    this.els.mute.classList.toggle('is-muted', muted);
    this.els.mute.setAttribute('aria-pressed', String(muted));
    this.els.mute.setAttribute('aria-label', muted ? 'Unmute sounds' : 'Mute sounds');
    this.els.mute.setAttribute('title', muted ? 'Unmute (M)' : 'Mute (M)');
  }

  #syncNotifyUI() {
    if (!this.els.notify) return;
    if (!this.notifier.isSupported) {
      this.els.notify.disabled = true;
      this.els.notify.setAttribute('title', 'Notifications not supported in this browser');
      return;
    }
    const enabled = this.notifier.isEnabled;
    const denied = this.notifier.permission === 'denied';
    this.els.notify.disabled = denied;
    this.els.notify.classList.toggle('is-active', enabled);
    this.els.notify.setAttribute('aria-pressed', String(enabled));
    this.els.notify.setAttribute(
      'aria-label',
      denied ? 'Notifications blocked by browser' : enabled ? 'Disable notifications' : 'Enable notifications',
    );
    this.els.notify.setAttribute(
      'title',
      denied ? 'Notifications blocked in browser settings' : enabled ? 'Disable desktop notifications' : 'Enable desktop notifications',
    );
  }

  #updateSettings() {
    this.studyTimeMin = clampInt(this.els.studyInput.value, 1, 60, DEFAULT_STUDY_TIME_MIN);
    this.breakTimeMin = clampInt(this.els.breakInput.value, 1, 30, DEFAULT_BREAK_TIME_MIN);
    this.#syncSettingsUI();
    this.#saveState();
    this.worker.postMessage({
      command: 'updateSettings',
      studyTime: this.studyTimeMin,
      breakTime: this.breakTimeMin,
    });
    if (!this.isRunning && !this.isPaused) {
      this.minutes = this.studyTimeMin;
      this.seconds = 0;
      this.#render();
    }
  }

  #syncSettingsUI() {
    this.els.studyInput.value = String(this.studyTimeMin);
    this.els.breakInput.value = String(this.breakTimeMin);
    this.els.studyValue.textContent = String(this.studyTimeMin);
    this.els.breakValue.textContent = String(this.breakTimeMin);
    this.els.cycles.textContent = `Completed cycles: ${this.cyclesCompleted}`;
  }

  #syncPhaseUI() {
    if (!this.els.phase) return;
    this.els.phase.classList.toggle('is-break', this.isBreak);
    this.els.phase.classList.toggle('is-paused', this.isPaused);
    if (this.els.phaseLabel) {
      if (this.isPaused) {
        this.els.phaseLabel.textContent = this.isBreak ? 'Break Paused' : 'Paused';
      } else {
        this.els.phaseLabel.textContent = this.isBreak ? 'Break Time' : 'Study Session';
      }
    }
  }

  #onCycleComplete(isBreakFromWorker) {
    this.isBreak = isBreakFromWorker;
    if (this.isBreak) {
      this.minutes = this.breakTimeMin;
      this.cyclesCompleted++;
      this.els.cycles.textContent = `Completed cycles: ${this.cyclesCompleted}`;
      this.#saveState();
      document.body.classList.add('finished-background');
      this.sounds.play('wolf');
    } else {
      this.minutes = this.studyTimeMin;
      document.body.classList.remove('finished-background');
      this.sounds.play('beep');
    }
    this.notifier.notifyCycleComplete(this.isBreak, this.minutes);
    this.seconds = 0;
    this.#render();
    this.start();
  }

  #formatTime() {
    const fmt = (t) => (t < 10 ? `0${t}` : `${t}`);
    return `${fmt(this.minutes)}:${fmt(this.seconds)}`;
  }

  #updateDocumentTitle() {
    if (!this.isRunning && !this.isPaused) {
      document.title = DEFAULT_TITLE;
      return;
    }
    const label = this.isPaused ? 'Paused' : this.isBreak ? 'Break' : 'Study';
    document.title = `${this.#formatTime()} • ${label} — Brai.la`;
  }

  #render() {
    this.els.display.textContent = this.#formatTime();
    this.#updateDocumentTitle();
  }

  #loadState() {
    try {
      const storage = globalThis.localStorage;
      if (typeof storage?.getItem !== 'function') return false;
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        this.studyTimeMin = clampInt(saved.studyTimeMin, 1, 60, DEFAULT_STUDY_TIME_MIN);
        this.breakTimeMin = clampInt(saved.breakTimeMin, 1, 30, DEFAULT_BREAK_TIME_MIN);
        this.cyclesCompleted = clampInt(saved.cyclesCompleted, 0, 9999, 0);
        if (typeof saved.muted === 'boolean') {
          this.sounds.setMuted(saved.muted);
        }
        if (typeof saved.notificationsEnabled === 'boolean') {
          this.notifier.setEnabled(saved.notificationsEnabled);
        }
        return true;
      }
    } catch {
      // Ignore storage errors (private mode / restricted sandbox)
    }
    return false;
  }

  #saveState() {
    try {
      const storage = globalThis.localStorage;
      if (typeof storage?.setItem !== 'function') return;
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          studyTimeMin: this.studyTimeMin,
          breakTimeMin: this.breakTimeMin,
          cyclesCompleted: this.cyclesCompleted,
          muted: this.sounds.isMuted,
          notificationsEnabled: this.notifier.isEnabled,
        }),
      );
    } catch {
      // Ignore storage errors
    }
  }
}
