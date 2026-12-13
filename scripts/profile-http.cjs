// Local fixture only. No accounts, real books or external APIs are involved.
const express = require('express');
const { once } = require('node:events');
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');
const { safetyController } = require('../services/safety-service/dist/controllers/safetyController');

async function profile() {
    const fixture = express();
    fixture.use(express.json());
    fixture.post('/api/safety/check', safetyController.checkContentSafety.bind(safetyController));
    const upstream = fixture.listen(0, 'localhost');
    let gateway;
    try {
        await once(upstream, 'listening');
        process.env.SAFETY_SERVICE_PORT = String(upstream.address().port);
        gateway = require('../services/api-gateway/dist/app').default.listen(0, '127.0.0.1');
        await once(gateway, 'listening');
        const url = `http://127.0.0.1:${gateway.address().port}/api/safety/check`;
        const body = JSON.stringify({ text: 'The kitten naps. '.repeat(4000), ageGroup: 'TODDLER' });
        const samples = [];
        for (let i = 0; i < 90; i++) {
            const start = performance.now();
            const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
                body, signal: AbortSignal.timeout(5000) });
            assert.equal(response.status, 200);
            const result = await response.json();
            assert.equal(result.data.issues[0], 'Content may be too long for this age group');
            if (i >= 10) samples.push(performance.now() - start);
        }
        samples.sort((a, b) => a - b);
        const budget = Number(process.env.HTTP_P95_MS ?? 25);
        console.log(JSON.stringify({ samples: samples.length, p50_ms: samples[39], p95_ms: samples[75], budget_ms: budget }));
        assert.ok(samples[75] <= budget, 'Gateway to safety controller p95 exceeded budget');
    } finally {
        for (const server of [gateway, upstream]) {
            server?.close();
            server?.closeAllConnections?.();
        }
    }
}
profile().catch(error => { console.error(error); process.exitCode = 1; });
