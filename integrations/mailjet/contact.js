// Retained for when Hotel Contempo enables transactional email again.
const submissionError = 'Your message could not be confirmed. Please try again or contact us by phone.';
const recipients = ['info@contempohb.com', 'j.picado@contempohb.com'];

function reply(request, status, message) {
    const headers = { 'Cache-Control': 'no-store' };
    if (request.headers.get('Accept')?.includes('application/json')) {
        return Response.json({ message }, { status, headers });
    }

    headers['Content-Type'] = 'text/html; charset=utf-8';
    headers['Content-Security-Policy'] = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'";
    const title = status === 200 ? 'Message submitted' : 'Contact Hotel Contempo';
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><main><h1>${title}</h1><p>${message}</p><p><a href="/contact">Return to contact page</a></p></main></html>`, { status, headers });
}

export async function onRequest({ request, env }) {
    if (request.method !== 'POST') {
        return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }
    const siteOrigin = new URL(request.url).origin;
    if (request.headers.get('Origin') !== siteOrigin) {
        return reply(request, 403, 'Please submit the form from the Hotel Contempo contact page.');
    }
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return reply(request, 415, 'Please submit the contact form.');
    }

    // Bound the payload even when Content-Length is unavailable.
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let formBody = '';
    let bodySize = 0;
    if (!reader) return reply(request, 400, 'Please submit the contact form.');
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bodySize += value.length;
        if (bodySize > 64 * 1024) {
            await reader.cancel();
            return reply(request, 413, 'Your message is too long.');
        }
        formBody += decoder.decode(value, { stream: true });
    }

    const fields = new URLSearchParams(formBody + decoder.decode());
    const name = fields.get('name')?.trim() ?? '';
    const email = fields.get('email')?.trim() ?? '';
    const website = fields.get('website')?.trim() ?? '';
    const comments = fields.get('comments')?.trim() ?? '';
    if (fields.get('fax') || !name || name.length > 100 || /[\r\n]/.test(name) ||
        email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        website.length > 500 || !comments || comments.length > 5000) {
        return reply(request, 400, 'Please enter your full name, a valid email address and your message.');
    }

    if (!env.MAILJET_API_KEY || !env.MAILJET_API_SECRET) {
        console.error('Mailjet credentials are missing.');
        return reply(request, 503, submissionError);
    }

    const text = [`Name: ${name}`, `Email: ${email}`];
    if (website) text.push(`Website: ${website}`);
    text.push('', comments);
    const liveOrigin = env.CONTACT_LIVE_ORIGIN ?? 'https://hotel-contempo.pages.dev';
    const sandbox = siteOrigin !== liveOrigin || env.MAILJET_SANDBOX === 'true';

    try {
        const response = await fetch('https://api.mailjet.com/v3.1/send', {
            method: 'POST',
            headers: {
                Authorization: `Basic ${btoa(`${env.MAILJET_API_KEY}:${env.MAILJET_API_SECRET}`)}`,
                'Content-Type': 'application/json',
            },
            signal: AbortSignal.timeout(10000),
            body: JSON.stringify({
                SandboxMode: sandbox,
                Messages: [{
                    From: { Email: 'notificaciones@nearbybooking.com', Name: 'Hotel Contempo' },
                    To: recipients.map((Email) => ({ Email })),
                    ReplyTo: { Email: email, Name: name },
                    Subject: `Hotel Contempo inquiry from ${name}`,
                    TextPart: text.join('\n'),
                }],
            }),
        });
        const result = await response.json();
        const message = result.Messages?.[0];
        const accepted = message?.To?.map((recipient) => recipient.Email.toLowerCase()) ?? [];
        if (response.ok && message?.Status === 'success' && recipients.every((email) => accepted.includes(email))) {
            const confirmation = sandbox
                ? 'Test submission accepted in sandbox mode.'
                : 'Thank you. Your message has been submitted.';
            return reply(request, 200, confirmation);
        }
        console.error('Mailjet did not accept the submission for both recipients.', response.status);
    } catch {
        console.error('Mailjet request failed.');
    }
    return reply(request, 502, submissionError);
}
