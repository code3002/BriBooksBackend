const { safetyService } = require('../services/safety-service/dist/services/safetyService');
const { performance } = require('node:perf_hooks');

(async () => {
    for (const text of ['The kitten naps. ', 'The kitten naps. '.repeat(4000), 'A scary monster! '.repeat(500)]) {
        const samples = [];
        const iterations = text.length < 100 ? 1000 : 10;
        for (let round = 0; round < 25; round++) {
            const start = performance.now();
            for (let i = 0; i < iterations; i++) await safetyService.checkContentSafety(text, 'TODDLER');
            if (round >= 5) samples.push((performance.now() - start) * 1000 / iterations);
        }
        samples.sort((a, b) => a - b);
        console.log({ chars: text.length, median_us: samples[9], p95_us: samples[18] });
    }
})();
