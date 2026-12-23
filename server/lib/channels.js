import nodemailer from 'nodemailer';
import twilio from 'twilio';

const env = (k) => (process.env[k] || '').trim();

let transporter = null;
function mailer() {
  if (transporter) return transporter;
  if (!env('SMTP_HOST') || !env('SMTP_USER') || !env('SMTP_PASS')) return null;
  const port = Number(env('SMTP_PORT') || 587);
  transporter = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: env('SMTP_SECURE') ? env('SMTP_SECURE') === 'true' : port === 465,
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
  });
  return transporter;
}

let twilioClient = null;
function tw() {
  if (twilioClient) return twilioClient;
  if (!env('TWILIO_ACCOUNT_SID') || !env('TWILIO_AUTH_TOKEN')) return null;
  twilioClient = twilio(env('TWILIO_ACCOUNT_SID'), env('TWILIO_AUTH_TOKEN'));
  return twilioClient;
}

export function channelStatus() {
  const hasTwilio = Boolean(env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN'));
  return {
    email: Boolean(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS')),
    sms: hasTwilio && Boolean(env('TWILIO_SMS_FROM')),
    whatsapp: hasTwilio && Boolean(env('TWILIO_WHATSAPP_FROM')),
  };
}

const e164 = (p) => {
  const s = String(p || '').replace(/[^\d+]/g, '');
  return s.startsWith('+') ? s : `+${s}`;
};

/** Server-configured recipients always win, so a reachable server can only message its owner. */
export function resolveRecipients(to = {}) {
  return {
    email: env('NOTIFY_EMAIL') || to.email || '',
    sms: env('NOTIFY_PHONE') || to.phone || '',
    whatsapp: env('NOTIFY_WHATSAPP') || to.whatsapp || to.phone || '',
  };
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function htmlEmail(subject, message) {
  return `<!doctype html><html><body style="margin:0;background:#f8f3ec;font-family:-apple-system,'Segoe UI',Roboto,sans-serif">
<div style="max-width:560px;margin:24px auto;background:#fffdf9;border-radius:20px;overflow:hidden;border:1px solid #efe6da">
  <div style="padding:22px 26px;background:linear-gradient(135deg,#ee7c36,#e8506c);color:#fff">
    <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:.85">Whisk &amp; Wander</div>
    <div style="font-size:22px;font-weight:700;margin-top:4px">${escapeHtml(subject)}</div>
  </div>
  <pre style="margin:0;padding:24px 26px;font:15px/1.6 -apple-system,'Segoe UI',Roboto,sans-serif;white-space:pre-wrap;color:#292524">${escapeHtml(message)}</pre>
  <div style="padding:14px 26px;font-size:12px;color:#a8a29e;border-top:1px solid #f1e7da">Sent from your creator studio 🍳✈️</div>
</div></body></html>`;
}

export async function sendEmail(to, subject, message) {
  const t = mailer();
  if (!t) throw new Error('Email is not configured on the server (SMTP_* in server/.env)');
  if (!to) throw new Error('No email address to send to');
  const info = await t.sendMail({ from: env('MAIL_FROM') || env('SMTP_USER'), to, subject, text: message, html: htmlEmail(subject, message) });
  return info.messageId;
}

export async function sendSms(to, message) {
  const c = tw();
  if (!c || !env('TWILIO_SMS_FROM')) throw new Error('SMS is not configured (TWILIO_* in server/.env)');
  if (!to) throw new Error('No phone number to send to');
  const msg = await c.messages.create({ from: env('TWILIO_SMS_FROM'), to: e164(to), body: message.slice(0, 1500) });
  return msg.sid;
}

export async function sendWhatsApp(to, message) {
  const c = tw();
  const sender = env('TWILIO_WHATSAPP_FROM');
  if (!c || !sender) throw new Error('WhatsApp is not configured (TWILIO_WHATSAPP_FROM in server/.env)');
  if (!to) throw new Error('No WhatsApp number to send to');
  const from = sender.startsWith('whatsapp:') ? sender : `whatsapp:${sender}`;
  const msg = await c.messages.create({ from, to: `whatsapp:${e164(to)}`, body: message.slice(0, 1500) });
  return msg.sid;
}

const SENDERS = {
  email: (r, subject, message) => sendEmail(r.email, subject, message),
  sms: (r, _subject, message) => sendSms(r.sms, message),
  whatsapp: (r, _subject, message) => sendWhatsApp(r.whatsapp, message),
};

/** Send one message on several channels; never throws — returns a result per channel. */
export async function sendAll(channels, to, subject, message) {
  const recipients = resolveRecipients(to);
  return Promise.all(
    channels
      .filter((c) => SENDERS[c])
      .map(async (channel) => {
        try {
          const id = await SENDERS[channel](recipients, subject, message);
          return { channel, ok: true, id };
        } catch (err) {
          return { channel, ok: false, error: err?.message || String(err) };
        }
      }),
  );
}
