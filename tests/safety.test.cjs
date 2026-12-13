const test = require('node:test');
const assert = require('node:assert/strict');
const { safetyService } = require('../services/safety-service/dist/services/safetyService');
const { AgeGroup } = require('@bribooks/shared');
const words = ['damn', 'hell', 'crap', 'stupid', 'idiot', 'dumb', 'shut up', 'hate', 'kill', 'die', 'death'];
const topics = 'violence blood weapon gun knife scary nightmare monster alcohol drug cigarette smoke'.split(' ');

test('generated safety checks preserve dictionary order, offsets, thresholds and scores', async () => {
    const tokens = [...words, ...topics, 'afraid', 'hello', 'shell', 'beautifully', 'İ', '🌿', '_', '1', ' ', '\n', '!'];
    let seed = 37;
    const pick = () => tokens[(seed = seed * 16807 % 2147483647) % tokens.length];
    const inputs = [' '.repeat(199), ' '.repeat(200), 'beautifully '.repeat(5), 'beautifully '.repeat(6), 'a'.repeat(90000)];
    for (let i = 0; i < 250; i++) {
        inputs.push(Array.from({ length: i % 65 + 1 }, pick).join(i % 2 ? ' ' : '').toUpperCase());
    }
    for (const text of inputs) {
        const lower = text.toLowerCase();
        const matches = word => [...lower.matchAll(new RegExp(`\\b${word}\\b`, 'gi'))];
        const detectedWords = words.filter(w => matches(w).length);
        const positions = detectedWords.flatMap(word => matches(word).map(m => ({ word, index: m.index })));
        const sensitive = topics.filter(w => matches(w).length);
        const complex = (lower.match(/\b[a-z]+\b/g) || []).filter(w => w.length > 8 && w.match(/[aeiouy]+/g)?.length > 3);
        for (const age of Object.values(AgeGroup)) {
            const result = await safetyService.checkContentSafety(text, age);
            assert.deepEqual(result.profanityCheck, { detectedWords, positions, hasProfanity: !!positions.length });
            const young = ['TODDLER', 'PRESCHOOL'].includes(age);
            const ageFlags = [young && /scary|afraid/.test(lower), young && text.split(' ').length > 200,
                age === 'TODDLER' && complex.length > 5].filter(Boolean).length;
            const severity = .7 * Math.min(1, detectedWords.length / 5) + .3 * Math.min(1, sensitive.length / 3);
            assert.equal(result.score, (1 - severity) * (ageFlags ? .8 : 1));
            assert.equal(result.issues.length, ageFlags + Number(!!positions.length) + Number(!!sensitive.length));
            if (sensitive.length) assert.ok(result.issues.includes('Sensitive topics found: ' + sensitive.join(', ')));
            assert.equal(result.isSafe, result.issues.length === 0);
        }
    }
});
