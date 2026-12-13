const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const test = require('node:test');

// Run real signal handling in isolation so a deadline cannot kill the test runner.
const service = `
    const { installLifecycle } = require('./packages/shared/dist/utils/lifecycle');
    const app = require('express')();
    const listen = installLifecycle(app, 500, 1000);
    app.get('/work', (req, res) => {
        res.set('Content-Length', '12');
        res.write('started');
        if (req.query.stall) return;
        // Only finish after the listener stops accepting new connections.
        const finish = () => server.listening ? setTimeout(finish, 10) : res.end(' done');
        finish();
    });
    const server = listen(0, () => process.send(server.address().port));
`;

for (const signal of ['SIGTERM', 'SIGINT']) {
    test(`${signal} drains existing requests and removes readiness`, { timeout: 6000 }, async (t) => {
        const child = spawn(process.execPath, ['-e', service], {
            stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        });
        t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
        const exit = once(child, 'exit');
        const [port] = await once(child, 'message');
        const request = (path) => fetch(`http://127.0.0.1:${port}${path}`, {
            headers: { connection: 'close' },
        });
        assert.equal((await request('/ready')).status, 200);
        const stall = signal === 'SIGINT';
        const work = await request(stall ? '/work?stall=1' : '/work');
        child.kill(signal);
        let ready;
        do {
            ready = await request('/ready');
        } while (ready.status === 200);
        assert.equal(ready.status, 503);
        assert.deepEqual(await ready.json(), { status: 'draining' });
        child.kill(signal);
        if (stall) {
            await assert.rejects(work.text());
            assert.deepEqual(await exit, [1, null]);
        } else {
            assert.equal(await work.text(), 'started done');
            assert.deepEqual(await exit, [0, null]);
        }
    });
}
