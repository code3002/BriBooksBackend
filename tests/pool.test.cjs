const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { on, once } = require('node:events');

test('pool replaces a crashed worker while a peer stays available', { timeout: 18000 }, async t => {
    const pool = fork('./scripts/pool.cjs', ['safety-service'], {
        env: { ...process.env, SAFETY_SERVICE_PORT: '0', WORKERS: '2' },
    });
    const exit = once(pool, 'exit');
    t.after(() => { if (pool.exitCode === null) pool.kill(); });
    const events = on(pool, 'message');
    const next = async () => (await events.next()).value[0];
    const first = await next();
    const second = await next();
    assert.equal(first.port, second.port);
    assert.notEqual(first.pid, second.pid);
    const ready = async () => {
        const res = await fetch(`http://127.0.0.1:${first.port}/ready`, { headers: { connection: 'close' } });
        assert.equal(res.status, 200);
    };
    process.kill(first.pid, 'SIGKILL');
    assert.deepEqual(await next(), { exited: first.pid });
    await ready();
    const replacement = await next();
    assert.equal(replacement.port, first.port);
    assert.ok(![first.pid, second.pid].includes(replacement.pid));
    await ready();
    pool.kill('SIGTERM');
    assert.deepEqual(await exit, [0, null]);
});
