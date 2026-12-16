import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''
const NOTIFY_EMAIL = 'kllakmanibv@gmail.com'

serve(async (req) => {
  const { name, email, phone, country, client_type, interest, message } = await req.json()

  const lines = [
    `<strong>Name:</strong> ${name || '—'}`,
    `<strong>Email:</strong> ${email || '—'}`,
    `<strong>Phone:</strong> ${phone || '—'}`,
    `<strong>Country:</strong> ${country || '—'}`,
    `<strong>Client type:</strong> ${client_type || '—'}`,
    `<strong>Interest:</strong> ${interest || '—'}`,
    message ? `<strong>Message:</strong> ${message}` : null,
  ].filter(Boolean).join('<br>')

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Brandville Vault <noreply@brandvillevault.com>',
      to: [NOTIFY_EMAIL],
      subject: `New access request — ${name || email}`,
      html: `<p>${lines}</p>`,
    }),
  })

  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
