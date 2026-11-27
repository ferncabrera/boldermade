export const prerender = false;

import type { APIRoute } from 'astro';

/**
 * Custom-piece requests. Field set mirrors Samantha's Squarespace form.
 *
 * Abuse controls today: a honeypot and hard length caps. There is no Turnstile
 * and no rate limit yet — see docs/REVIEW.md before this goes live, because an
 * unthrottled endpoint that sends email is a quota and spam liability.
 */
const MAX = {
  firstName: 80, lastName: 80, email: 200, size: 40, idea: 4000, heard: 60, message: 4000,
} as const;

const METALS = ['925 Sterling Silver', 'Gold', 'Gold plated', 'Silver plated'];
const SOURCES = ['Google Search', 'Instagram', 'TikTok', 'Someone wearing bolder', 'Other'];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export const POST: APIRoute = async ({ request, locals }) => {
  const env = (locals as any)?.runtime?.env ?? {};

  let data: Record<string, unknown>;
  try {
    data = await request.json();
  } catch {
    return json({ error: 'Malformed request.' }, 400);
  }

  // Honeypot — people never see this field. Answer as if it worked.
  if (typeof data.company === 'string' && data.company.trim()) return json({ ok: true });

  const text = (key: keyof typeof MAX) =>
    typeof data[key] === 'string' ? (data[key] as string).trim().slice(0, MAX[key]) : '';

  const firstName = text('firstName');
  const lastName = text('lastName');
  const email = text('email');
  const size = text('size');
  const idea = text('idea');
  const heard = text('heard');
  const message = text('message');
  const metals = Array.isArray(data.metals)
    ? data.metals.filter((m): m is string => typeof m === 'string' && METALS.includes(m))
    : [];

  if (!firstName || !email || !size || !idea || !heard || !metals.length) {
    return json({ error: 'Please fill in every required field.' }, 400);
  }
  if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) return json({ error: 'That email looks wrong.' }, 400);
  if (!SOURCES.includes(heard)) return json({ error: 'Please choose how you heard about bolder.' }, 400);

  const apiKey = env.RESEND_API_KEY ?? import.meta.env.RESEND_API_KEY;
  const to = env.ORDER_NOTIFY_EMAIL ?? import.meta.env.ORDER_NOTIFY_EMAIL;
  if (!apiKey || !to) {
    console.warn('custom request received but email is not configured');
    return json({ error: 'The form is not connected yet. Please email boldermade@gmail.com.' }, 503);
  }

  const name = [firstName, lastName].filter(Boolean).join(' ');
  const body = [
    'Custom request',
    '',
    `Name:        ${name}`,
    `Email:       ${email}`,
    `Ring size:   ${size}`,
    `Metal:       ${metals.join(', ')}`,
    `Heard via:   ${heard}`,
    '',
    'What are you looking for?',
    idea,
    ...(message ? ['', 'Message', message] : []),
  ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: 'bolder site <forms@boldermade.ca>',
      to: [to],
      reply_to: email,
      subject: `Custom request — ${name}`,
      text: body,
    }),
  });

  if (!res.ok) {
    console.error('resend failed', res.status, await res.text());
    return json({ error: 'Could not send right now. Please email boldermade@gmail.com.' }, 502);
  }
  return json({ ok: true });
};
