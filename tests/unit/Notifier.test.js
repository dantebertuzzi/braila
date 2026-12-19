import { afterEach, describe, expect, it, vi } from 'vitest';
import { Notifier } from '../../src/notifications/Notifier.js';

describe('Notifier', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports unsupported cleanly when Notification API is unavailable', async () => {
    vi.stubGlobal('Notification', undefined);
    const notifier = new Notifier();

    expect(notifier.isSupported).toBe(false);
    expect(notifier.isEnabled).toBe(false);
    expect(await notifier.toggle()).toBe(false);
    expect(notifier.notifyCycleComplete(true, 10)).toBeNull();
  });

  it('requests permission on toggle and emits a notification on cycle complete', async () => {
    const instances = [];
    class MockNotification {
      static permission = 'default';
      static requestPermission = vi.fn(async () => {
        MockNotification.permission = 'granted';
        return 'granted';
      });
      constructor(title, options) {
        this.title = title;
        this.options = options;
        instances.push(this);
      }
    }
    vi.stubGlobal('Notification', MockNotification);

    const notifier = new Notifier();
    expect(await notifier.toggle()).toBe(true);
    expect(MockNotification.requestPermission).toHaveBeenCalledTimes(1);

    notifier.notifyCycleComplete(true, 10);
    expect(instances).toHaveLength(1);
    expect(instances[0].title).toBe('Study session complete!');
    expect(instances[0].options.body).toContain('10 min');

    expect(await notifier.toggle()).toBe(false);
    notifier.notifyCycleComplete(false, 30);
    expect(instances).toHaveLength(1);
  });
});
