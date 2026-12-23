/**
 * A hand-off link the Hub grid opened twice still marks the tab as a hand-off.
 *
 * Seen in the logs of four apps (2026-12-23): every app opened from the Hub grid logged
 * `auth.sso_callback_unusable reason=replayed` — Pi Browser asked for the one-time link twice, and the page on screen
 * was the second answer. That answer was a bare redirect, so the tab never got `__tec_handoff_entry`, and the first
 * payment tap JOINED the load-time warm-up again instead of starting its own Pi handshake (pi-session.ts, `fresh`).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SignJWT } from 'jose';
import { GET } from '../app/api/auth/sso-callback/route';
import { enteredByHandoff } from '../lib/pi-payment';
import { replayedPage } from '../lib/sso-replayed-page';

const SECRET = 'sso-secret-for-tests-at-least-32-chars!!';
const ORIGIN = 'https://dx.tecosystem.app';
const saved = { ...process.env };

const land = async (opts: { secret?: string; redirect?: string } = {}) => {
  const token = await new SignJWT({ accessToken: 'tec-at', user: { id: 'u1' } })
    .setProtectedHeader({ alg: 'HS256' }).setIssuer('tec.pi').setAudience(ORIGIN).setIssuedAt().setExpirationTime('5m')
    .setJti(crypto.randomUUID()).sign(new TextEncoder().encode(opts.secret ?? SECRET));
  const u = new URL('/api/auth/sso-callback', ORIGIN);
  u.searchParams.set('go', '1'); // the tab asking, after sso-opening-page.ts
  u.searchParams.set('token', token);
  if (opts.redirect) u.searchParams.set('redirect', opts.redirect);
  return GET(new NextRequest(u));
};

/** Run the page's own script, as the browser would. */
const run = (html: string): string[] => {
  const went: string[] = [];
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  new Function('sessionStorage', 'location', script)(window.sessionStorage, { replace: (to: string) => went.push(to) });
  return went;
};

beforeEach(() => {
  process.env.SSO_SECRET = SECRET;
  process.env.API_GATEWAY_URL = 'https://gw.example';
  window.sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ first: false }), { status: 200 })));
});
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); });

describe('a hand-off link that was already used', () => {
  it('marks the tab as a hand-off, so the payment tap starts its own handshake, and goes on to the page', async () => {
    const res = await land({ redirect: '/app?x=1' });
    expect(res.status).toBe(200);
    expect(enteredByHandoff()).toBe(false);
    expect(run(await res.text())).toEqual(['/app?x=1']);
    expect(enteredByHandoff()).toBe(true);
  });

  it('signs nobody in: no cookie, and the token is not in the page', async () => {
    const res = await land();
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).not.toContain('tec-at');
  });

  it('cannot break out of its script through the return path', () => {
    const html = replayedPage('/app?</script><script>alert(1)</script>', '/app');
    expect(html.match(/<script>/g)).toHaveLength(1);
    expect(run(html)).toEqual(['/app?</script><script>alert(1)</script>']);
  });

  it('a token this app did not verify marks nothing: the redirect as before', async () => {
    const res = await land({ secret: 'another-secret-that-is-at-least-32-chars' });
    expect(res.status).toBe(307);
  });
});
