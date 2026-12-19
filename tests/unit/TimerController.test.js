import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { TimerController } from '../../src/timer/TimerController.js';

class MockWorker {
  constructor() {
    this.postMessage = vi.fn();
    this.terminate = vi.fn();
    this.onmessage = null;
  }
}

function buildFixture() {
  document.body.className = '';
  document.body.innerHTML = `
    <div id="phase"><span class="phase-label">Study Session</span></div>
    <button id="start" type="button" aria-label="Start timer"><svg data-icon="play"></svg></button>
    <button id="stop" type="button" aria-label="Stop timer" disabled></button>
    <button id="reset" type="button" aria-label="Reset timer"></button>
    <button id="mute" type="button" aria-label="Mute sounds" aria-pressed="false"></button>
    <button id="notify" type="button" aria-label="Enable notifications" aria-pressed="false"></button>
    <div class="time-display"></div>
    <input type="range" id="study-time" min="1" max="60" value="30">
    <input type="range" id="break-time" min="1" max="30" value="10">
    <span id="study-value">30</span>
    <span id="break-value">10</span>
    <div id="cycles">Completed cycles: 0</div>
  `;
}

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
}

describe('TimerController', () => {
  let controller;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('Worker', MockWorker);
    vi.stubGlobal('Audio', class {
      play() { return Promise.resolve(); }
    });
    buildFixture();
    controller = new TimerController(document);
  });

  afterEach(() => {
    controller?.destroy();
    vi.unstubAllGlobals();
  });

  it('renders the default study time on load with stop disabled', () => {
    expect(document.querySelector('.time-display').textContent).toBe('30:00');
    expect(document.getElementById('stop').disabled).toBe(true);
    expect(document.title).toBe('Brai.la - Productivity Timer & Focus Sessions');
  });

  it('start() posts a start command, switches the icon to pause, and updates document.title', () => {
    controller.start();

    expect(controller.worker.postMessage).toHaveBeenCalledWith({
      command: 'start',
      minutes: 30,
      seconds: 0,
    });
    expect(controller.isRunning).toBe(true);
    expect(document.getElementById('start').innerHTML).toContain('data-icon="pause"');
    expect(document.getElementById('start').getAttribute('aria-label')).toBe('Pause timer');
    expect(document.getElementById('stop').disabled).toBe(false);
    expect(document.title).toBe('30:00 • Study — Brai.la');
  });

  it('pause() posts a pause command, switches back to play, and updates phase/body', () => {
    controller.start();
    controller.pause();

    expect(controller.worker.postMessage).toHaveBeenLastCalledWith({ command: 'pause' });
    expect(controller.isRunning).toBe(false);
    expect(document.getElementById('start').innerHTML).toContain('data-icon="play"');
    expect(document.body.classList.contains('paused-background')).toBe(true);
    expect(document.querySelector('#phase .phase-label').textContent).toBe('Paused');
    expect(document.title).toBe('30:00 • Paused — Brai.la');
  });

  it('stop() resets the display to configured study time, clears background states, and disables stop', () => {
    document.getElementById('study-time').value = '45';
    document.getElementById('study-time').dispatchEvent(new Event('input'));

    controller.start();
    controller.pause();
    controller.stop();

    expect(controller.worker.postMessage).toHaveBeenLastCalledWith({
      command: 'stop',
      studyTime: 45,
    });
    expect(document.querySelector('.time-display').textContent).toBe('45:00');
    expect(document.getElementById('stop').disabled).toBe(true);
    expect(document.body.classList.contains('paused-background')).toBe(false);
    expect(document.body.classList.contains('finished-background')).toBe(false);
    expect(document.title).toBe('Brai.la - Productivity Timer & Focus Sessions');
  });

  it('falls back to the default study/break time when the slider value is invalid', () => {
    const studyInput = document.getElementById('study-time');
    studyInput.value = '';
    studyInput.dispatchEvent(new Event('input'));

    expect(controller.studyTimeMin).toBe(30);
    expect(document.getElementById('study-value').textContent).toBe('30');
  });

  it('updates the display and tab title when the worker reports a tick', () => {
    controller.start();
    controller.worker.onmessage({ data: { type: 'update', minutes: 29, seconds: 59 } });

    expect(document.querySelector('.time-display').textContent).toBe('29:59');
    expect(document.title).toBe('29:59 • Study — Brai.la');
  });

  it('on cycleComplete(isBreak: true) switches to break time and counts the cycle', () => {
    controller.worker.onmessage({ data: { type: 'cycleComplete', isBreak: true } });

    expect(document.getElementById('cycles').textContent).toBe('Completed cycles: 1');
    expect(document.body.classList.contains('finished-background')).toBe(true);
    expect(document.querySelector('#phase .phase-label').textContent).toBe('Break Time');
    expect(document.querySelector('.time-display').textContent).toBe('10:00');
    expect(document.title).toBe('10:00 • Break — Brai.la');
    expect(controller.worker.postMessage).toHaveBeenLastCalledWith({
      command: 'start',
      minutes: 10,
      seconds: 0,
    });
  });

  it('on cycleComplete(isBreak: false) returns to study time and clears finished-background', () => {
    document.body.classList.add('finished-background');
    controller.worker.onmessage({ data: { type: 'cycleComplete', isBreak: false } });

    expect(document.body.classList.contains('finished-background')).toBe(false);
    expect(document.querySelector('#phase .phase-label').textContent).toBe('Study Session');
    expect(document.querySelector('.time-display').textContent).toBe('30:00');
  });

  it('reset() zeroes the completed cycles and clears finished-background', () => {
    controller.worker.onmessage({ data: { type: 'cycleComplete', isBreak: true } });
    controller.reset();

    expect(document.getElementById('cycles').textContent).toBe('Completed cycles: 0');
    expect(document.body.classList.contains('finished-background')).toBe(false);
  });

  it('clicking the start button wires through to toggle()', () => {
    document.getElementById('start').dispatchEvent(new MouseEvent('click'));

    expect(controller.isRunning).toBe(true);
    expect(controller.worker.postMessage).toHaveBeenCalledWith({
      command: 'start',
      minutes: 30,
      seconds: 0,
    });
  });

  it('supports Space (toggle), R (reset), and M (mute) keyboard shortcuts outside form inputs', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    expect(controller.isRunning).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
    expect(controller.sounds.isMuted).toBe(true);
    expect(document.getElementById('mute').getAttribute('aria-pressed')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    expect(controller.isRunning).toBe(false);
    expect(document.getElementById('cycles').textContent).toBe('Completed cycles: 0');
  });

  it('persists and restores study/break settings, mute state, and completed cycles via localStorage', () => {
    document.getElementById('study-time').value = '50';
    document.getElementById('study-time').dispatchEvent(new Event('input'));
    document.getElementById('break-time').value = '15';
    document.getElementById('break-time').dispatchEvent(new Event('input'));
    controller.toggleMute();
    controller.worker.onmessage({ data: { type: 'cycleComplete', isBreak: true } });

    controller.destroy();
    buildFixture();
    controller = new TimerController(document);

    expect(controller.studyTimeMin).toBe(50);
    expect(controller.breakTimeMin).toBe(15);
    expect(controller.cyclesCompleted).toBe(1);
    expect(controller.sounds.isMuted).toBe(true);
    expect(document.querySelector('.time-display').textContent).toBe('50:00');
    expect(document.getElementById('cycles').textContent).toBe('Completed cycles: 1');
  });
});
