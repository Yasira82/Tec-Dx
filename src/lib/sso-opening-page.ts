import { HUB_HOSTS } from '@/lib/pi-network';

/**
 * The first answer to a sign-in link: a page that asks for the same link again, from the tab itself.
 *
 * A link opens one session, once. Pi Browser asks for a link that opens a new tab twice (four apps' logs, 23 Dec 2026),
 * and the first request is not the tab: it spent the link, and the tab got `replayed`. The visitor arrived signed out,
 * saw the sign-in button press itself, and the first payment hung. Only a page that runs its script can ask again with
 * `go=1`, so a request that only fetches the address spends nothing.
 *
 * The page holds nothing from the address: no token, no return path. It writes down a visit that came straight from the
 * Hub (ADR-007) before it asks again, because asking again replaces the referrer that says so.
 */
export const openingPage = (): string => `<!doctype html>
<html><head><meta charset="utf-8"><title>TEC App</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;background:#050816">
<script>
try {
  if (document.referrer &&
      ${JSON.stringify(HUB_HOSTS)}.indexOf(new URL(document.referrer).hostname.toLowerCase()) !== -1) {
    sessionStorage.setItem('__tec_hub_entry', '1');
  }
} catch (e) {}
var to = new URL(location.href);
to.searchParams.set('go', '1');
location.replace(to.toString());
</script></body></html>`;
