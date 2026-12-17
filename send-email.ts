import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Sends a plain-text email through Resend. ONLY the Hexabla admin account may use it:
// the caller must present a real logged-in session token, and that user must be the admin.
const ADMIN_UID = '8179f175-d49f-4fca-b1f1-1a919fd022f9'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    )
    const { data: { user }, error: userError } = await supabaseUser.auth.getUser()
    if (userError || !user || user.id !== ADMIN_UID) {
      return json({ error: 'Not allowed' }, 403)
    }

    const { to, subject, body } = await req.json()
    if (!to || !body) return json({ error: 'Missing to or body' }, 400)
    if (typeof to !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: 'Invalid recipient' }, 400)

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
    // Sender address: set the MAIL_FROM secret once your domain is verified in Resend,
    // e.g.  Hexabla <noreply@yourdomain.com>
    const from = Deno.env.get('MAIL_FROM')?.trim() || 'Hexabla <onboarding@resend.dev>'
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject: subject || 'Message from Hexabla',
        text: body,
      }),
    })
    // Remember how many emails Resend says are used (shown in the admin page's Ad letters folder).
    try {
      const day = res.headers.get('x-resend-daily-quota'), month = res.headers.get('x-resend-monthly-quota')
      if (day !== null || month !== null) {
        const num = (v: string | null) => (v !== null && /^\d+$/.test(v.trim()) ? Number(v) : null)
        const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
        await db.from('ad_settings').update({ mail_day_used: num(day), mail_month_used: num(month), mail_seen_at: new Date().toISOString() }).eq('id', 1)
      }
    } catch (_) { /* the counter must never stop a letter */ }
    const data = await res.json()
    return json(data, res.status)
  } catch (err) {
    return json({ error: err.message }, 500)
  }
})
