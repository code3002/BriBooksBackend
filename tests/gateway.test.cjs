const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

test('gateway preserves routes and bodies, reuses connections and handles failures without replay', async t => {
    const routes = {
        USER: ['auth', 'users'], BOOK_AUTHORING: ['books', 'chapters'], AI_ORCHESTRATOR: ['ai'],
        SAFETY: ['safety'], PUBLISHING: ['publishing'], PAYMENT: ['payments'],
        NOTIFICATION: ['notifications'], ADMIN: ['admin'],
    };
    const servers = [];
    let userConnections = 0;
    let mutations = 0;
    let userSocket;
    t.after(() => servers.forEach(server => {
        server.close();
        server.closeAllConnections?.();
    }));
    for (const name of Object.keys(routes)) {
        const server = http.createServer(async (req, res) => {
            let body = '';
            req.setEncoding('utf8');
            for await (const chunk of req) body += chunk;
            if (name === 'USER') userSocket = req.socket;
            if (req.url === '/api/users/drop') {
                mutations++;
                req.socket.destroy();
                return;
            }
            if (req.url === '/api/users/slow') {
                res.write('first');
                setTimeout(() => res.end('last'), 500);
                return;
            }
            res.end(JSON.stringify({ name, method: req.method, url: req.url, body }));
        }).listen(0, 'localhost');
        if (name === 'USER') server.on('connection', () => userConnections++);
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
    assert.equal(userConnections, 1);
    const slow = await fetch(base + '/api/users/slow');
    assert.equal(await slow.text(), 'firstlast');
    const closed = once(userSocket, 'close');
    userSocket.destroy();
    await closed;
    // The peer close may race the next request before the agent observes it.
    let recovered = await fetch(base + '/api/users');
    if (recovered.status === 503) {
        assert.equal((await recovered.json()).error.code, 'SERVICE_UNAVAILABLE');
        recovered = await fetch(base + '/api/users');
    }
    assert.equal((await recovered.json()).name, 'USER');
    assert.equal(userConnections, 2);

    const dropped = await fetch(base + '/api/users/drop', { method: 'POST', body: 'once' });
    assert.equal(dropped.status, 503);
    assert.equal((await dropped.json()).error.code, 'SERVICE_UNAVAILABLE');
    assert.equal((await (await fetch(base + '/api/users')).json()).name, 'USER');
    assert.equal(mutations, 1);
    await new Promise(resolve => servers[0].close(resolve));
    const unavailable = await fetch(base + '/api/auth');
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error.code, 'SERVICE_UNAVAILABLE');
});
