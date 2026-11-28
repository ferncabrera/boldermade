import site from '../src/generated/site.json' with { type: 'json' };
import { METALS, SOURCES } from '../src/lib/contact.ts';
import { SHIPPING } from '../src/lib/shipping.ts';
import type { Env } from './env.ts';
import { json } from './http.ts';

/**
 * Receives both forms: the custom-piece request (`kind: "custom"`) and the
 * short "reach me?" message (`kind: "message"`), and forwards each as an email.
 *
 * Abuse controls, in the order they run:
 *   - a hard cap on request size
 *   - a per-IP rate limit, when the CONTACT_LIMITER binding exists
 *   - a honeypot field
 *   - Cloudflare Turnstile, when TURNSTILE_SECRET_KEY is set
 *   - length caps on every field; attachments must be small JPEGs
 */
const MAX_BODY_BYTES = 3_500_000;
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_B64 = 1_100_000; // ~800 kB of JPEG — the browser resizes to well under this
const LIMITS = { firstName: 80, lastName: 80, email: 200, size: 40, country: 60, idea: 4000, heard: 60, message: 4000 } as const;

async function turnstileOk(secret: string, token: unknown, ip: string | null): Promise<boolean> {
  if (typeof token !== 'string' || !token) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  return res.ok && ((await res.json()) as { success?: boolean }).success === true;
}

export async function contact(request: Request, env: Env): Promise<Response> {
  const ip = request.headers.get('cf-connecting-ip');

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return json({ error: 'Those pictures are too large. Try fewer, or smaller ones.' }, 413);
  }

  if (env.CONTACT_LIMITER) {
    const { success } = await env.CONTACT_LIMITER.limit({ key: ip ?? 'unknown' });
    if (!success) return json({ error: 'Too many messages just now. Please try again in a minute.' }, 429);
  }

  let data: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: 'Those pictures are too large.' }, 413);
    data = JSON.parse(raw);
  } catch {
    return json({ error: 'Malformed request.' }, 400);
  }

  // Honeypot — people never see this field. Answer as though it worked.
  if (typeof data.company === 'string' && data.company.trim()) return json({ ok: true });

  const turnstileSecret = env.TURNSTILE_SECRET_KEY;
  if (turnstileSecret && !(await turnstileOk(turnstileSecret, data['cf-turnstile-response'], ip))) {
    return json({ error: 'Please complete the “I’m human” check and try again.' }, 400);
  }

  const text = (key: keyof typeof LIMITS) =>
    typeof data[key] === 'string' ? (data[key] as string).trim().slice(0, LIMITS[key]) : '';

  const kind = data.kind === 'custom' ? 'custom' : 'message';
  const email = text('email');
  const message = text('message');
  if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) return json({ error: 'That email address looks wrong.' }, 400);

  let subject: string;
  let lines: string[];
  let attachments: { filename: string; content: string }[] = [];

  if (kind === 'custom') {
    const firstName = text('firstName');
    const lastName = text('lastName');
    const size = text('size');
    const idea = text('idea');
    const heard = text('heard');
    const country = text('country');
    const metals = Array.isArray(data.metals)
      ? data.metals.filter((m): m is string => typeof m === 'string' && (METALS as readonly string[]).includes(m))
      : [];

    if (!firstName || !size || !idea || !heard || !metals.length) {
      return json({ error: 'Please fill in every required field.' }, 400);
    }
    if (!(SOURCES as readonly string[]).includes(heard)) {
      return json({ error: 'Please choose how you heard about bolder.' }, 400);
    }

    // Somewhere she ships by quote only: the customer must have accepted that,
    // so Samantha does not have to ask before deciding whether to take it on.
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    const byQuote = SHIPPING.byQuote.some((q) => q.countries.some((code) => names.of(code) === country));
    const accepted = data.shippingOk === 'yes';
    if (byQuote && !accepted) {
      return json({ error: 'Please tick the box to say you’re happy with quoted shipping.' }, 400);
    }

    if (Array.isArray(data.attachments)) {
      if (data.attachments.length > MAX_ATTACHMENTS) return json({ error: `Up to ${MAX_ATTACHMENTS} pictures, please.` }, 400);
      for (const [i, a] of (data.attachments as { filename?: unknown; content?: unknown }[]).entries()) {
        const content = typeof a?.content === 'string' ? a.content : '';
        // "/9j/" is how every base64-encoded JPEG begins.
        if (!content.startsWith('/9j/') || content.length > MAX_ATTACHMENT_B64 || !/^[A-Za-z0-9+/=]+$/.test(content)) {
          return json({ error: 'One of those pictures could not be read. Please try a different one.' }, 400);
        }
        const name = typeof a.filename === 'string' ? a.filename.replace(/[^\w.-]+/g, '-').slice(0, 60) : '';
        attachments.push({ filename: name.endsWith('.jpg') ? name : `inspiration-${i + 1}.jpg`, content });
      }
    }

    const name = [firstName, lastName].filter(Boolean).join(' ');
    subject = `Custom request — ${name}`;
    lines = [
      'Custom request',
      '',
      `Name:        ${name}`,
      `Email:       ${email}`,
      `Ring size:   ${size}`,
      `Ships to:    ${country || 'not given'}${byQuote ? ' — BY QUOTE; has agreed to pay quoted shipping' : ''}`,
      `Metal:       ${metals.join(', ')}`,
      `Heard via:   ${heard}`,
      `Pictures:    ${attachments.length ? `${attachments.length} attached` : 'none'}`,
      '',
      'What are you looking for?',
      idea,
      ...(message ? ['', 'Message', message] : []),
    ];
  } else {
    if (!message) return json({ error: 'Please write a message.' }, 400);
    subject = `Message from ${email}`;
    lines = ['Message from the website', '', `From: ${email}`, '', message];
  }

  const apiKey = env.RESEND_API_KEY;
  const to = env.ORDER_NOTIFY_EMAIL;
  if (!apiKey || !to) {
    console.warn('form received but email is not configured');
    return json({ error: `The form is not connected yet. Please email ${site.contactEmail}.` }, 503);
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM ?? 'bolder site <forms@boldermade.ca>',
      to: [to],
      reply_to: email,
      subject,
      text: lines.join('\n'),
      ...(attachments.length ? { attachments } : {}),
    }),
  });

  if (!res.ok) {
    console.error('resend failed', res.status, await res.text());
    return json({ error: `Could not send right now. Please email ${site.contactEmail}.` }, 502);
  }
  return json({ ok: true });
}
