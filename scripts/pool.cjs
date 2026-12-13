// Run one compiled service per pool. Node distributes connections on its shared port.
const cluster = require('node:cluster');
const path = require('node:path');
const { existsSync } = require('node:fs');
const service = process.argv[2];
const size = Number(process.env.WORKERS ?? (service === 'api-gateway' ? 1 : 2));
const entry = path.resolve(__dirname, '../services', service || '', 'dist/index.js');
if (!/^(api-gateway|[a-z-]+-service)$/.test(service) || !existsSync(entry)) {
    throw Error('Specify a built service directory, e.g. npm run pool -- safety-service');
}
// The gateway rate limiter has process-local counters.
if (!Number.isInteger(size) || size < 1 || size > (service === 'api-gateway' ? 1 : 32)) {
    throw Error('WORKERS must be 1–32 (gateway requires 1)');
}

cluster.setupPrimary({ exec: entry });
let stopping = false;
const pending = new Set();
function start(failures = 0) {
    const worker = cluster.fork();
    const started = Date.now();
    worker.on('listening', ({ port }) => {
        console.log(`${service} worker ${worker.process.pid} listening on ${port}`);
        process.send?.({ pid: worker.process.pid, port });
    });
    worker.once('exit', (code, signal) => {
        if (stopping) return;
        process.send?.({ exited: worker.process.pid });
        if (Date.now() - started >= 60000) failures = 0;
        const delay = Math.min(30000, 250 * 2 ** failures);
        console.error(`${service} exited (${signal ?? code}), restarting in ${delay} ms`);
        const timer = setTimeout(() => {
            pending.delete(timer);
            start(failures + 1);
        }, delay);
        pending.add(timer);
    });
}
function stop() {
    if (stopping) return;
    stopping = true;
    for (const timer of pending) clearTimeout(timer);
    for (const worker of Object.values(cluster.workers)) worker.process.kill('SIGTERM');
    setTimeout(() => {
        for (const worker of Object.values(cluster.workers)) worker.process.kill('SIGKILL');
    }, 40000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
for (let i = 0; i < size; i++) start();
