/* Hexabla notice card: "technical problem" or "closed". One small file shared by the home page, the intro and the dashboard.
   It reads one row (site_notice) from Supabase. Mode 'tech' or 'closed' covers the whole screen and nothing else can be used.
   Mode 'off' (or no row) means nothing shows. If Supabase cannot be reached twice in a row (while the device is online),
   the technical problem card shows by itself. */
(function(){
  if(window.__hexaNoticeLoaded) return; window.__hexaNoticeLoaded = true;
  var URL_ = 'https://nfxyxnmatuzmqctttqnk.supabase.co/rest/v1/site_notice?select=mode,message&id=eq.1';
  var KEY_ = 'sb_publishable_rct6Z-GWVCAgj3oOmLDU6Q_eYX8qUXw';
  var TXT = { tech:'Sorry, due to a technical problem, please come back later.', closed:'Hexabla is closed.' };
  var card = null, fails = 0, timer = null;
  var onDash = /dashboard/i.test(location.pathname);

  function show(mode, msg){
    var text = (msg && String(msg).trim()) || TXT[mode] || TXT.tech;
    if(!card){
      card = document.createElement('div');
      card.id = 'hexa-notice-card';
      card.setAttribute('role','alert');
      card.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;background:radial-gradient(ellipse at 50% 0%,#06182a 0%,#00060f 70%);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:28px;box-sizing:border-box;font-family:Barlow,Arial,sans-serif;';
      var logo = document.createElement('div');
      logo.textContent = 'HEXABLA';
      logo.style.cssText = 'font-family:"Bebas Neue",Arial,sans-serif;font-size:clamp(56px,14vw,110px);letter-spacing:.2em;padding-left:.2em;background:linear-gradient(90deg,#00ffee,#ff00aa,#00ff88);-webkit-background-clip:text;background-clip:text;color:transparent;';
      var p = document.createElement('p');
      p.id = 'hexa-notice-text';
      p.style.cssText = 'max-width:520px;font-size:clamp(20px,4.5vw,28px);line-height:1.5;margin:18px 0 0;color:rgba(255,255,255,.9);';
      card.appendChild(logo); card.appendChild(p);
      document.documentElement.appendChild(card);
      try{ document.documentElement.style.overflow = 'hidden'; }catch(e){}
    }
    document.getElementById('hexa-notice-text').textContent = text;
    schedule(45000);
  }
  function hide(){
    if(card && card.parentNode){ card.parentNode.removeChild(card); }
    card = null;
    try{ document.documentElement.style.overflow = ''; }catch(e){}
    schedule();
  }
  function schedule(ms){
    if(timer) clearTimeout(timer);
    var base = ms || (onDash ? 150000 : 60000);
    timer = setTimeout(check, base + Math.floor(Math.random()*30000));
  }
  function check(){
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var to = setTimeout(function(){ if(ctl) ctl.abort(); }, 8000);
    fetch(URL_, { headers:{ apikey:KEY_ }, cache:'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function(r){ if(!r.ok) throw new Error('http '+r.status); return r.json(); })
      .then(function(rows){
        clearTimeout(to); fails = 0;
        var row = (rows && rows[0]) || null;
        if(row && (row.mode === 'tech' || row.mode === 'closed')) show(row.mode, row.message); else if(card) hide(); else schedule();
      })
      .catch(function(){
        clearTimeout(to);
        if(navigator.onLine === false){ schedule(20000); return; }   // the device itself is offline: not Hexabla's problem
        if(Date.now() < (window.__hexaBusyUntil || 0)){ fails = 0; schedule(20000); return; }   // busy with a big WMA download: slow, not broken
        fails++;
        if(fails >= 2) show('tech', ''); else { if(timer) clearTimeout(timer); timer = setTimeout(check, 2500); }
      });
  }
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState === 'visible') check(); });
  window.addEventListener('online', function(){ check(); });
  check();
})();
