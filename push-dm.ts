import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" };

Deno.serve(async (req: Request) => {
  try {
    const cfgRes = await fetch(URL_ + "/rest/v1/push_config?id=eq.1&select=*", { headers: H });
    const cfg = (await cfgRes.json())[0];
    if (!cfg || req.headers.get("x-push-token") !== cfg.trigger_token) return new Response("no", { status: 401 });
    const { from_user, to_user } = await req.json();
    if (!to_user) return new Response("ok");
    const subsRes = await fetch(URL_ + "/rest/v1/push_subscriptions?username=eq." + encodeURIComponent(to_user) + "&select=*", { headers: H });
    const subs = await subsRes.json();
    if (!Array.isArray(subs) || !subs.length) return new Response("none");
    webpush.setVapidDetails("mailto:hexa@hexabla.com", cfg.public_key, cfg.private_key);
    const payload = JSON.stringify({ title: "Hexabla", body: "New message from " + (from_user || "someone"), from: from_user || "" });
    await Promise.all(subs.map(async (s: any) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
      } catch (e: any) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) {
          await fetch(URL_ + "/rest/v1/push_subscriptions?id=eq." + s.id, { method: "DELETE", headers: H });
        }
      }
    }));
    return new Response("sent");
  } catch (e) {
    return new Response("err", { status: 500 });
  }
});
