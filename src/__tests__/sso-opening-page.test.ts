/**
 * A request that only fetches a sign-in link does not spend it (sso-opening-page.ts).
 *
 * Pi Browser asks for a link that opens a new tab twice. The first request spent the one-time token, so the tab itself
 * was told `replayed` and arrived signed out.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SignJWT } from 'jose';
import { GET } from '../app/api/auth/sso-callback/route';

const SECRET = 'sso-secret-for-tests-at-least-32-chars!!';
const ORIGIN = 'https://dx.tecosystem.app';
const saved = { ...process.env };
let consumed: string[];

const link = async (redirect = '/app?q=1') => {
  const token = await new SignJWT({ accessToken: 'tec-at', user: { id: 'u1' } })
    .setProtectedHeader({ alg: 'HS256' }).setIssuer('tec.pi').setAudience(ORIGIN).setIssuedAt().setExpirationTime('5m')
    .setJti(crypto.randomUUID()).sign(new TextEncoder().encode(SECRET));
  const u = new URL('/api/auth/sso-callback', ORIGIN);
  u.searchParams.set('token', token);
  u.searchParams.set('redirect', redirect);
  return u.toString();
};
const get = (url: string) => GET(new NextRequest(url));

/** Run the page's own script, as the tab would; returns where it went. */
const run = (html: string, href: string, referrer = ''): string => {
  let went = '';
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
  new Function('sessionStorage', 'location', 'document', script)(
    window.sessionStorage, { href, replace: (to: string) => { went = to; } }, { referrer });
  return went;
};

beforeEach(() => {
  process.env.SSO_SECRET = SECRET;
  process.env.API_GATEWAY_URL = 'https://gw.example';
  window.sessionStorage.clear();
  consumed = [];
  // auth-service: the first use of a jti is 'first', any later one is not.
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const { jti } = JSON.parse(init.body as string) as { jti: string };
    const first = !consumed.includes(jti);
    consumed.push(jti);
    return new Response(JSON.stringify({ first }), { status: 200 });
  }));
});
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); });

describe('a sign-in link opened by Pi Browser', () => {
  it('asked for twice, the tab still signs in', async () => {
    const url = await link();
    await get(url);                                       // the request that is not the tab
    const tab = await get(url);                           // the tab
    const landing = await get(run(await tab.text(), url));
    expect(landing.status).toBe(200);
    expect(landing.headers.get('set-cookie')).toContain('tec_access_token=');
    expect(consumed).toHaveLength(1);
  });

  it('the first answer signs nobody in, is not stored, and holds neither the token nor the return path', async () => {
    const url = await link('/app?secret=path');
    const res = await get(url);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(html).not.toContain(new URL(url).searchParams.get('token'));
    expect(html).not.toContain('secret=path');
    expect(consumed).toHaveLength(0);
  });

  it('is still used once: a second landing signs nobody in', async () => {
    const url = await link();
    const go = run(await (await get(url)).text(), url);
    await get(go);
    expect((await get(go)).headers.get('set-cookie')).toBeNull();
  });

  it('keeps the Hub mark (ADR-007) for a visit that came straight from the Hub, and only for that one', async () => {
    const url = await link();
    const html = await (await get(url)).text();
    run(html, url, 'https://hub.tecosystem.app.evil.example/hub');
    expect(sessionStorage.getItem('__tec_hub_entry')).toBeNull();
    run(html, url, 'https://hub.tecosystem.app/hub');
    expect(sessionStorage.getItem('__tec_hub_entry')).toBe('1');
  });
});
