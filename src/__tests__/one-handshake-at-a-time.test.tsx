/**
 * In a tab opened from the Hub, Pi is asked ONCE at a time, and not before the visitor touches the page.
 *
 * On the first Hub visit of a day the page asked Pi to sign in on load, and the payment tap asked again while the
 * first was still unanswered. Pi Browser answers neither of two questions at once, so the payment hung; the second
 * visit asked nothing on load, and paid (owner's phone, 23 and 24 Dec 2026).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { createElement } from 'react';

/** Pi as Pi Browser behaves: with a question open, a second one leaves BOTH unanswered. */
const pi = vi.hoisted(() => ({ asked: 0, open: 0, answer: [] as (() => void)[], payments: 0 }));
vi.mock('../lib/pi/PiRuntime', () => ({
  PiRuntime: {
    isAvailable: () => true,
    authenticate: () => new Promise((resolve) => {
      pi.asked++; pi.open++;
      if (pi.open > 1) { pi.answer = []; return; }
      pi.answer.push(() => { pi.open--; resolve({ accessToken: 'pi-at', user: { username: 'pioneer' } }); });
    }),
    createPayment: () => { pi.payments++; },
  },
}));

const answer = () => act(async () => { for (const a of pi.answer.splice(0)) a(); });
const signedIn = (yes: boolean) => vi.fn(async () => new Response(
  JSON.stringify(yes ? { authenticated: true, user: { username: 'pioneer' } } : { authenticated: false }), { status: yes ? 200 : 401 }));

const open = async (opts: { fromHub: boolean; session?: boolean }) => {
  if (opts.fromHub) sessionStorage.setItem('__tec_handoff_entry', '1');
  vi.stubGlobal('fetch', signedIn(opts.session ?? true));
  const { PiWarmup } = await import('../components/pi/PiWarmup');
  await act(async () => { render(createElement(PiWarmup)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};
const touch = () => act(async () => { document.body.click(); });
const pay = async () => {
  const { createU2APayment } = await import('../lib/pi-payment');
  void createU2APayment(1, 'memo', {}, 'internal-1');
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear(); localStorage.clear();
  Object.assign(pi, { asked: 0, open: 0, answer: [], payments: 0 });
  (window as unknown as { __TEC_PI_READY?: boolean }).__TEC_PI_READY = true;
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; wv) PiBrowser/2.4.1');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('a signed-in visitor who came from the Hub, first visit of the day', () => {
  it('asks Pi nothing on load; the first touch asks, and the payment joins that one', async () => {
    await open({ fromHub: true });
    expect(pi.asked).toBe(0);
    await touch();
    expect(pi.asked).toBe(1);
    await pay();
    expect(pi.asked).toBe(1);
    await answer();
    expect(pi.payments).toBe(1);
  });

  it('more touches ask nothing more, and the visit counts once Pi answers', async () => {
    await open({ fromHub: true });
    const { piSession } = await import('../lib/pi/pi-session');
    await touch(); await touch();
    expect(pi.asked).toBe(1);
    expect(piSession.signedInHere).toBe(false);
    await answer();
    expect(piSession.signedInHere).toBe(true);
  });

  it('a payment tapped twice asks Pi once', async () => {
    await open({ fromHub: true });
    await pay(); await pay();
    expect(pi.asked).toBe(1);
  });
});

describe('every other visit is as before', () => {
  it('opened by itself: asks on load, and the payment joins', async () => {
    await open({ fromHub: false });
    expect(pi.asked).toBe(1);
    await pay();
    expect(pi.asked).toBe(1);
    await answer();
    expect(pi.payments).toBe(1);
  });

  it('from the Hub but signed out: asks on load, because that is what signs the visitor in', async () => {
    await open({ fromHub: true, session: false });
    expect(pi.asked).toBe(1);
  });
});
