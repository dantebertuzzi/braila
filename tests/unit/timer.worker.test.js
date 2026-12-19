import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('timer.worker', () => {
  let mockSelf;

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    mockSelf = { postMessage: vi.fn(), onmessage: null };
    vi.stubGlobal('self', mockSelf);
    await import('../../src/timer/timer.worker.js');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function send(command) {
    mockSelf.onmessage({ data: command });
  }

  it('ticks down every second and posts updates without emitting duplicates', () => {
    send({ command: 'start', minutes: 0, seconds: 3 });

    vi.advanceTimersByTime(1000);
    expect(mockSelf.postMessage).toHaveBeenCalledWith({ type: 'update', minutes: 0, seconds: 2 });

    vi.advanceTimersByTime(1000);
    expect(mockSelf.postMessage).toHaveBeenLastCalledWith({ type: 'update', minutes: 0, seconds: 1 });
    expect(mockSelf.postMessage).toHaveBeenCalledTimes(2);
  });

  it('emits 0:00 and cycleComplete accurately when the countdown reaches zero', () => {
    send({ command: 'start', minutes: 0, seconds: 2 });

    vi.advanceTimersByTime(2000);

    expect(mockSelf.postMessage).toHaveBeenCalledWith({ type: 'update', minutes: 0, seconds: 0 });
    expect(mockSelf.postMessage).toHaveBeenLastCalledWith({ type: 'cycleComplete', isBreak: true });
  });

  it('stays drift-free when wall-clock time jumps forward (tab throttle or sleep)', () => {
    send({ command: 'start', minutes: 10, seconds: 0 });

    // Simulate 5 minutes passing while the tab was suspended, then a single timer tick fires
    vi.setSystemTime(Date.now() + 5 * 60 * 1000);
    vi.advanceTimersByTime(250);

    expect(mockSelf.postMessage).toHaveBeenLastCalledWith({ type: 'update', minutes: 5, seconds: 0 });
  });

  it('preserves sub-second remaining time across pause and resume', () => {
    send({ command: 'start', minutes: 0, seconds: 3 });

    vi.advanceTimersByTime(1500); // 1.5s remaining -> displays 0:02
    send({ command: 'pause' });
    mockSelf.postMessage.mockClear();

    vi.advanceTimersByTime(5000);
    expect(mockSelf.postMessage).not.toHaveBeenCalled();

    send({ command: 'start', minutes: 0, seconds: 2, resume: true });
    vi.advanceTimersByTime(1500);
    expect(mockSelf.postMessage).toHaveBeenLastCalledWith({ type: 'cycleComplete', isBreak: true });
  });

  it('stop uses the studyTime sent from the main thread, not a stale internal default', () => {
    send({ command: 'stop', studyTime: 45 });

    expect(mockSelf.postMessage).toHaveBeenLastCalledWith({ type: 'update', minutes: 45, seconds: 0 });
  });

  it('updateSettings applies the new study time immediately when not on break', () => {
    send({ command: 'updateSettings', studyTime: 50, breakTime: 15 });
    send({ command: 'start', minutes: 50, seconds: 0 });

    vi.advanceTimersByTime(1000);

    expect(mockSelf.postMessage).toHaveBeenLastCalledWith({ type: 'update', minutes: 49, seconds: 59 });
  });
});
