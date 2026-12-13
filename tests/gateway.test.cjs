const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

test('gateway preserves method, body and URL across all route groups and reports outages', async t => {
    const routes = {
        USER: ['auth', 'users'], BOOK_AUTHORING: ['books', 'chapters'], AI_ORCHESTRATOR: ['ai'],
        SAFETY: ['safety'], PUBLISHING: ['publishing'], PAYMENT: ['payments'],
        NOTIFICATION: ['notifications'], ADMIN: ['admin'],
    };
    const servers = [];
    t.after(() => servers.forEach(server => {
        server.close();
        server.closeAllConnections?.();
    }));
    for (const name of Object.keys(routes)) {
        const server = http.createServer(async (req, res) => {
            let body = '';
            req.setEncoding('utf8');
            for await (const chunk of req) body += chunk;
            res.end(JSON.stringify({ name, method: req.method, url: req.url, body }));
        }).listen(0, 'localhost');
        servers.push(server);
        await once(server, 'listening');
        process.env[name + '_SERVICE_PORT'] = String(server.address().port);
    }
    const gateway = require('../services/api-gateway/dist/app').default.listen(0, '127.0.0.1');
    servers.push(gateway);
    await once(gateway, 'listening');
    const base = 'http://127.0.0.1:' + gateway.address().port;
    for (const [name, paths] of Object.entries(routes)) {
        for (const path of paths) {
            const url = '/api/' + path + '/item?value=%2F';
            const body = JSON.stringify({ title: '🌻'.repeat(500) });
            const response = await fetch(base + url, { method: 'POST', body });
            assert.deepEqual(await response.json(), { name, method: 'POST', url, body });
        }
    }
    assert.equal((await fetch(base + '/api/unknown')).status, 404);
    await new Promise(resolve => servers[0].close(resolve));
    const unavailable = await fetch(base + '/api/auth');
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error.code, 'SERVICE_UNAVAILABLE');
});
