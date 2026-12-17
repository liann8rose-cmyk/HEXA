// Hexabla guard for hexabla.com (Cloudflare Worker).
// It passes every visit through to your GitHub site as usual. Only if GitHub does not answer (server error, GitHub's own 404 while publishing,
// timeout, broken connection) while someone opens a PAGE, it shows the Hexabla technical problem card instead of an error.
const CARD = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>HEXABLA</title>
<style>html,body{margin:0;height:100%;background:radial-gradient(ellipse at 50% 0%,#06182a 0%,#00060f 70%);color:#fff;font-family:Arial,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:28px;box-sizing:border-box}
h1{font-weight:400;font-size:clamp(56px,14vw,110px);letter-spacing:.2em;padding-left:.2em;margin:0;background:linear-gradient(90deg,#00ffee,#ff00aa,#00ff88);-webkit-background-clip:text;background-clip:text;color:transparent}
p{max-width:520px;font-size:clamp(20px,4.5vw,28px);line-height:1.5;margin:18px 0 0;color:rgba(255,255,255,.9)}</style></head>
<body><h1>HEXABLA</h1><p>Sorry, due to a technical problem, please come back later.</p>
<script>setTimeout(function(){location.reload()},30000)</script></body></html>`;

function card(){
  return new Response(CARD, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '30' } });
}

export default {
  async fetch(request) {
    const isPage = request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html');
    try {
      const res = await fetch(request);
      // GitHub has a problem, or is in the middle of publishing (then it can answer with its own plain 404): show the card
      if (isPage && (res.status >= 500 || res.status === 404)) return card();
      return res;
    } catch (e) {
      return isPage ? card() : new Response('Service unavailable', { status: 503 });
    }
  }
};
