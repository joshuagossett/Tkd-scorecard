import { describe, expect, it } from 'vitest';
import { lockScroll } from '../scrollLock';

const page = () => ({ style: { overflow: '' } });

describe('holding the page still behind a pop-up', () => {
  it('locks while a pop-up is open and unlocks when it closes', () => {
    const body = page();
    const close = lockScroll(body);
    expect(body.style.overflow).toBe('hidden');
    close();
    expect(body.style.overflow).toBe('');
  });

  // "Delete ring" closes the settings panel and the "Are you sure?" box together, the panel first.
  it('unlocks when the pop-up underneath closes before the one on top', () => {
    const body = page();
    const closeSettings = lockScroll(body);
    const closeConfirm = lockScroll(body);
    closeSettings();
    closeConfirm();
    expect(body.style.overflow).toBe('');
  });

  it('stays locked while any pop-up is still open', () => {
    const body = page();
    const closeSettings = lockScroll(body);
    const closeConfirm = lockScroll(body);
    closeConfirm();
    expect(body.style.overflow).toBe('hidden');
    closeSettings();
    expect(body.style.overflow).toBe('');
  });
});
