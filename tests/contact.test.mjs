import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onRequest } from '../integrations/mailjet/contact.js';

const origin = 'https://hotel-contempo.pages.dev';
const credentials = { MAILJET_API_KEY: 'mock-key', MAILJET_API_SECRET: 'mock-secret' };
const recipients = ['info@contempohb.com', 'j.picado@contempohb.com'];

function submit({ fields, headers, env = credentials, site = origin } = {}) {
    return onRequest({
        request: new Request(site + '/api/contact', {
            method: 'POST',
            headers: { Origin: site, Accept: 'application/json', ...headers },
            body: new URLSearchParams({
                name: 'Ana Jiménez', email: 'ana@example.test', comments: '¿Hay habitaciones disponibles?',
                ...fields,
            }),
        }),
        env,
    });
}

test('sends both recipients and sets Reply-To in sandbox mode', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
        assert.equal(url, 'https://api.mailjet.com/v3.1/send');
        const payload = JSON.parse(options.body);
        assert.equal(payload.SandboxMode, true);
        const [message] = payload.Messages;
        assert.deepEqual(message.To.map(({ Email }) => Email), recipients);
        assert.deepEqual(message.ReplyTo, { Email: 'ana@example.test', Name: 'Ana Jiménez' });
        assert.match(message.TextPart, /¿Hay habitaciones disponibles\?/);
        return Response.json({ Messages: [{ Status: 'success', To: message.To }] });
    });
    const response = await submit({ site: 'https://verify.hotel-contempo.pages.dev' });
    assert.equal(response.status, 200);
    assert.match((await response.json()).message, /sandbox mode/);
    assert.equal(fetch.mock.callCount(), 1);
});

test('returns an HTML confirmation for a regular form POST', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => Response.json({
        Messages: [{ Status: 'success', To: recipients.map((Email) => ({ Email })) }],
    }));
    const response = await submit({ headers: { Accept: 'text/html' } });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Thank you\. Your message has been submitted\./);
});

test('rejects invalid forms, other origins and requests without mail credentials', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected mail request'));
    assert.equal((await submit({ fields: { email: 'invalid' } })).status, 400);
    assert.equal((await submit({ fields: { comments: ' ' } })).status, 400);
    assert.equal((await submit({ fields: { fax: 'filled' } })).status, 400);
    assert.equal((await submit({ headers: { Origin: 'https://example.test' } })).status, 403);
    assert.equal((await submit({ fields: { comments: 'a'.repeat(65536) } })).status, 413);
    assert.equal((await submit({ env: {} })).status, 503);
    assert.equal(fetch.mock.callCount(), 0);
});

test('reports partial acceptance and timeouts without retrying', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
        Messages: [{ Status: 'success', To: [{ Email: recipients[0] }] }],
    }));
    assert.equal((await submit()).status, 502);
    fetch.mock.mockImplementation(async () => { throw new Error('Network timeout'); });
    assert.equal((await submit()).status, 502);
    assert.equal(fetch.mock.callCount(), 2);
});
