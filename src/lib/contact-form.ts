/**
 * Browser-side behaviour shared by the custom-request form and the short
 * "reach me?" form. Both post JSON to /api/contact.
 *
 * Inspiration photos are shrunk in the browser before upload. A phone photo is
 * several megabytes; resized to 1600px it is a few hundred kilobytes, which
 * uploads quickly on mobile and keeps the Worker well inside its CPU budget.
 * They travel as email attachments — nothing is stored on our side.
 */

import { track } from './analytics.ts';

export const MAX_PHOTOS = 3;
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.82;

export interface Attachment { filename: string; content: string }

async function shrink(file: File): Promise<Attachment> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').slice(0, 40) || 'photo';
  return { filename: `${base}.jpg`, content: dataUrl.slice(dataUrl.indexOf(',') + 1) };
}

export function wireContactForm(form: HTMLFormElement): void {
  const status = form.querySelector<HTMLElement>('[data-form-status]');
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const fileInput = form.querySelector<HTMLInputElement>('input[type=file]');
  const label = submit.textContent ?? 'Submit';

  const say = (text: string, tone: 'ok' | 'err') => {
    if (!status) return;
    status.textContent = text;
    status.dataset.tone = tone;
    status.hidden = false;
  };

  fileInput?.addEventListener('change', () => {
    if ((fileInput.files?.length ?? 0) > MAX_PHOTOS) {
      say(`Please choose up to ${MAX_PHOTOS} pictures.`, 'err');
      fileInput.value = '';
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const data = new FormData(form);
    const payload: Record<string, unknown> = { kind: form.dataset.kind ?? 'message' };
    for (const [key, value] of data.entries()) {
      if (typeof value === 'string' && key !== 'metals') payload[key] = value;
    }

    const requiredGroup = form.querySelector<HTMLElement>('[data-required-group]');
    if (requiredGroup) {
      const metals = data.getAll('metals').map(String);
      if (!metals.length) {
        say('Please choose at least one metal.', 'err');
        requiredGroup.querySelector<HTMLInputElement>('input')?.focus();
        return;
      }
      payload.metals = metals;
    }

    submit.disabled = true;
    submit.textContent = 'Sending…';

    try {
      const files = [...(fileInput?.files ?? [])].slice(0, MAX_PHOTOS);
      if (files.length) payload.attachments = await Promise.all(files.map(shrink));

      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error || 'Could not send that.');

      // "quote" when the form was opened from the cart's ask-for-a-quote button.
      const quote = new URLSearchParams(location.search).has('quote');
      track('generate_lead', { form_name: quote ? 'shipping quote' : payload.kind === 'custom' ? 'custom request' : 'message' });

      form.reset();
      (window as any).turnstile?.reset?.();
      say('Thank you — that’s on its way. I’ll be in touch by email.', 'ok');
    } catch (err) {
      say(err instanceof Error ? err.message : 'Something went wrong.', 'err');
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });
}
