import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Hexabla ad requests.
// Public part (no login): only works with the private one-day link token.
// Admin part (letters): only the Hexabla admin account.
const ADMIN_UID = '8179f175-d49f-4fca-b1f1-1a919fd022f9'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } })

const LETTERS = {
  form: (link: string) => ({
    subject: 'Hexabla — your ad request',
    text: 'Hello,\n\nThank you for your interest in advertising on Hexabla. Please fill in the form through the link below. The link is open for one day.\n\nThe picture must be JPG, wide (3:1, ideally 1200 × 400 pixels) and no bigger than 3 MB. Keep the top right corner empty.\n\n' + link + '\n\nSending the form does not mean the ad is accepted.\n\nKind regards,\nHEXABLA Team',
  }),
}

async function sendMail(to: string, letter: { subject: string; text: string }) {
  const from = Deno.env.get('MAIL_FROM')?.trim() || 'Hexabla <onboarding@resend.dev>'
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: letter.subject, text: letter.text }),
  })
  // Resend tells how many emails the account has used; remember it for the admin page.
  const day = res.headers.get('x-resend-daily-quota'), month = res.headers.get('x-resend-monthly-quota')
  if (day !== null || month !== null) {
    const num = (v: string | null) => (v !== null && /^\d+$/.test(v.trim()) ? Number(v) : null)
    await db.from('ad_settings').update({ mail_day_used: num(day), mail_month_used: num(month), mail_seen_at: new Date().toISOString() }).eq('id', 1)
  }
  if (!res.ok) throw new Error('Email not sent (' + res.status + '): ' + (await res.text()).slice(0, 150))
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
}
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) => x.toString(16).padStart(2, '0')).join('')

async function openRequest(token: unknown) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null
  const hash = await sha256(token)
  const { data, error } = await db.from('ad_requests').select('id,stage,token_used,token_expires').eq('token_hash', hash).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data || data.stage !== 'sent' || data.token_used || new Date(data.token_expires).getTime() <= Date.now()) return null
  return { ...data, hash }
}

// Look at the first bytes, not at the file name, to know what the file really is.
function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const s = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (s(0, 6) === 'GIF87a' || s(0, 6) === 'GIF89a') return { mime: 'image/gif', ext: 'gif' }
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' }
  if (s(4, 8) === 'ftyp') return { mime: 'video/mp4', ext: 'mp4' }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: 'video/webm', ext: 'webm' }
  return null
}

async function publicSubmit(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > 3.5 * 1024 * 1024) return json({ error: 'The file is bigger than 3 MB.' }, 413)
  const form = await req.formData()
  const open = await openRequest(form.get('token'))
  if (!open) return json({ error: 'link' })
  let data: Record<string, unknown>
  try { data = JSON.parse(String(form.get('data') ?? '')) } catch { return json({ error: 'Bad form data.' }, 400) }
  if (!data || typeof data !== 'object') return json({ error: 'Bad form data.' }, 400)

  let path: string | null = null
  const file = form.get('file')
  if (data.kind !== 'text') {
    if (!(file instanceof File) || !file.size) return json({ error: 'Choose the file.' })
    if (file.size > 3 * 1024 * 1024) return json({ error: 'The file is bigger than 3 MB.' })
    const bytes = new Uint8Array(await file.arrayBuffer())
    const t = sniff(bytes)
    if (data.kind === 'image' && t?.mime !== 'image/jpeg') return json({ error: 'The picture must be a JPG file.' })
    if (data.kind === 'animation' && (!t || t.mime === 'image/jpeg')) return json({ error: 'The animation must be GIF, WEBP, MP4 or WEBM.' })
    if (!t) return json({ error: 'This file type is not allowed.' })
    path = `${open.id}/${newToken().slice(0, 24)}.${t.ext}`
    const up = await db.storage.from('ad-requests').upload(path, bytes, { contentType: t.mime })
    if (up.error) throw new Error(up.error.message)
  }
  const { data: result, error } = await db.rpc('ad_request_submit', { p_token_hash: open.hash, p: data, p_file_path: path })
  if (path && (error || !result?.ok)) await db.storage.from('ad-requests').remove([path])
  if (error) throw new Error(error.message)
  return json(result)
}

// Send form link: the ticked requests in Ad form get Letter A and move to Ad sent.
// Move first (so a double tap cannot send twice), move back if the email fails.
async function sendForms(ids: string[]) {
  const { data: settings, error: se } = await db.from('ad_settings').select('form_url').eq('id', 1).single()
  if (se) throw new Error(se.message)
  let sent = 0
  const failed: string[] = []
  for (const id of ids) {
    const token = newToken()
    const { data: row, error } = await db.from('ad_requests').update({
      stage: 'sent', token_hash: await sha256(token), token_expires: new Date(Date.now() + 86400000).toISOString(), token_used: null,
      updated_at: new Date().toISOString() }).eq('id', id).eq('stage', 'form').select('id,email,username').maybeSingle()
    if (error) { failed.push(error.message); continue }
    if (!row) continue
    try {
      if (!row.email) throw new Error('No email address')
      await sendMail(row.email, LETTERS.form(settings.form_url + '#t=' + token))
      sent++
    } catch (e) {
      await db.from('ad_requests').update({ stage: 'form', token_hash: null, token_expires: null }).eq('id', id)
      failed.push(row.username + ': ' + (e as Error).message)
    }
    await new Promise((r) => setTimeout(r, 600))
  }
  return json({ sent, failed })
}

// Called right after the admin published the ad. No email is sent any more.
async function published(id: string, adId: number | null) {
  const change: Record<string, unknown> = { stage: 'published', updated_at: new Date().toISOString() }
  if (adId) change.ad_id = adId
  const { data: row, error } = await db.from('ad_requests').update(change)
    .eq('id', id).in('stage', ['ads', 'published']).select('id,file_path').maybeSingle()
  if (error) throw new Error(error.message)
  if (!row) return json({ error: 'This request is not waiting to be published.' }, 409)
  if (row.file_path) await db.storage.from('ad-requests').remove([row.file_path])
  await db.from('ad_requests').delete().eq('id', id)
  return json({ sent: 1 })
}

// A short email from the admin to one Hexabla member (about an ad). Answers go through Hexabla Support.
async function mailMember(username: string, subject: string, message: string) {
  const { data: u, error } = await db.from('registered_users').select('email').eq('username', username).is('deleted_at', null).maybeSingle()
  if (error) throw new Error(error.message)
  if (!u?.email) return json({ error: 'No member with this username, or no email address.' }, 404)
  await sendMail(u.email, {
    subject: subject || 'Hexabla — your ad',
    text: message + '\n\nPlease do not reply to this email. If you want to answer or ask something, send a message through Hexabla Support (choose Dispute or About Hexabla).\n\nKind regards,\nHEXABLA Team',
  })
  return json({ sent: 1 })
}

// Removes sent files that no folder needs any more.
async function sweep() {
  const { data: folders, error } = await db.storage.from('ad-requests').list('', { limit: 1000 })
  if (error) throw new Error(error.message)
  const { data: rows, error: re } = await db.from('ad_requests').select('id,stage')
  if (re) throw new Error(re.message)
  const keep = new Set(rows.filter((r) => ['letters', 'form', 'sent', 'ads', 'published', 'end'].includes(r.stage)).map((r) => r.id))
  let removed = 0
  for (const f of folders) {
    if (keep.has(f.name)) continue
    const { data: files } = await db.storage.from('ad-requests').list(f.name)
    if (!files?.length) continue
    await db.storage.from('ad-requests').remove(files.map((x) => `${f.name}/${x.name}`))
    removed += files.length
  }
  return json({ removed })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405)
  try {
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) return await publicSubmit(req)
    if (Number(req.headers.get('content-length') ?? 0) > 100000) return json({ error: 'Too large' }, 413)
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400)

    if (body.action === 'info' || body.action === 'check') {
      const open = await openRequest(body.token)
      if (!open) return json({ error: 'link' })
      if (body.action === 'check') {
        const { data, error } = await db.rpc('ad_request_check', { p: body.data ?? {} })
        if (error) throw new Error(error.message)
        return json(data)
      }
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tallinn' }).format(new Date())
      const early = await db.rpc('ad_earliest_start', { today })
      const s = await db.from('ad_settings').select('allow_week,allow_month,allow_year,allow_always').eq('id', 1).single()
      if (early.error || s.error) throw new Error(early.error?.message || s.error?.message)
      return json({ ok: true, earliest: early.data, expires: open.token_expires, ...s.data })
    }

    // Everything below is for the admin only.
    const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const { data: { user } } = await asUser.auth.getUser()
    if (!user || user.id !== ADMIN_UID) return json({ error: 'Not allowed' }, 403)

    const uuid = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)
    if (body.action === 'send') {
      const ids = Array.isArray(body.ids) ? body.ids.filter(uuid).slice(0, 50) : []
      return await sendForms(ids)
    }
    if (body.action === 'published' && uuid(body.id)) return await published(body.id, Number(body.ad_id) || null)
    if (body.action === 'mail') {
      const un = typeof body.username === 'string' ? body.username.trim().slice(0, 60) : ''
      const sub = typeof body.subject === 'string' ? body.subject.trim().slice(0, 100) : ''
      const msg = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : ''
      if (!un || !msg) return json({ error: 'Write the username and the message.' }, 400)
      return await mailMember(un, sub, msg)
    }
    if (body.action === 'sweep') return await sweep()
    return json({ error: 'Unknown action' }, 400)
  } catch (err) {
    console.error(err)
    return json({ error: (err as Error).message }, 500)
  }
})
