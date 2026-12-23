/**
 * What a visitor sees when a hand-off link was signed for this app but its one use is spent.
 *
 * A link tapped twice on the Hub, for one. The visitor still came from the Hub, and the payment tap has to know it
 * (enteredByHandoff, pi-payment.ts): without the mark it joins the load-time Pi handshake. A redirect cannot write
 * sessionStorage, so this page marks the tab and goes on. It signs nobody in: no cookie, no token.
 *
 * `to` is a path from safePath(): on this origin, with `<` already percent-encoded. It is escaped here again, so the
 * page does not depend on that.
 */
export const replayedPage = (to: string, withoutScripts: string): string => `<!doctype html>
<html><head><meta charset="utf-8"><title>TEC App</title>
<noscript><meta http-equiv="refresh" content="0;url=${withoutScripts}"></noscript>
</head>
<body style="margin:0;background:#050816">
<script>
try { sessionStorage.setItem('__tec_handoff_entry', '1'); } catch (e) {}
location.replace(${JSON.stringify(to).replace(/</g, '\\u003c')});
</script></body></html>`;
