const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Load the browser's pure helpers without a DOM or a frontend build.
const source = fs.readFileSync(require.resolve('../mybackend-frontend/src/lib/authoring.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const helpers = import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('book creation preserves details, themes and tags, including empty descriptions', async t => {
    const { bookService } = require('../services/book-authoring-service/dist/services/bookService');
    const { bookController } = require('../services/book-authoring-service/dist/controllers/bookController');
    t.mock.method(bookService, 'createBook', async (_, data) => data);
    const { bookPayload } = await helpers;
    for (const age of ['', 'TODDLER', 'PRESCHOOL', 'EARLY_READER', 'MIDDLE_GRADE', 'YOUNG_ADULT']) {
        for (const tags of [undefined, [], ['fantasy', '🦊']]) {
            for (const themeId of [undefined, 'enchanted-forest']) {
                for (const description of ['', 'π'.repeat(1000)]) {
                    const body = bookPayload('猫', description, age, tags, themeId);
                    const expected = { title: '猫', description, ageGroup: age || 'MIDDLE_GRADE', tags: tags ?? [], themeId };
                    assert.deepEqual(body, expected);
                    let result;
                    const response = {
                        status(code) { assert.equal(code, 201); return this; },
                        json(value) { result = value.data; },
                    };
                    await bookController.createBook({ user: { userId: 'writer' }, body }, response, assert.fail);
                    assert.deepEqual(result, expected);
                }
            }
        }
    }
});

test('saving only commits the submitted text and keeps later edits dirty', async () => {
    const { commitText, hasUnsavedText } = await helpers;
    for (let n = 1; n <= 16; n++) {
        const chapters = Array.from({ length: n }, (_, i) =>
            Object.freeze({ id: String(i), title: 'old', content: 'story', order: 2 * i + 1 }));
        for (const chapter of chapters) {
            const draft = { ...chapter, title: 'new', content: '', order: 42 };
            const saved = commitText(chapters, draft);
            for (const [i, row] of saved.entries()) {
                if (row.id !== draft.id) assert.equal(row, chapters[i]);
                else {
                    assert.equal(row.order, chapter.order);
                    assert.equal(hasUnsavedText(row, draft), false);
                    for (const key of ['title', 'content']) {
                        assert.equal(hasUnsavedText(row, { ...draft, [key]: 'later' }), true);
                    }
                }
            }
        }
    }
});

test('voice encoding round-trips across base64 and browser chunk boundaries', async () => {
    const { arrayBufferToBase64, appendTranscript } = await helpers;
    for (const boundary of [1, 3, 32768, 65536, 6_000_000]) {
        for (const size of [boundary - 1, boundary, boundary + 1]) {
            const bytes = new Uint8Array(size);
            for (let i = 0; i < size; i++) bytes[i] = i * 31;
            assert.equal(arrayBufferToBase64(bytes.buffer), Buffer.from(bytes).toString('base64'));
        }
    }
    for (const content of ['', 'Once', 'Once ', 'Once\n', 'Once\t', '🦊']) {
        for (const speech of ['a story ', '世界 ']) {
            assert.equal(appendTranscript(content, speech), content + (content.trimEnd() === content && content ? ' ' : '') + speech);
        }
    }
});

test('moves preserve occupied orders, commute with text saves and are reversible', async () => {
    const { commitText, swapPositions } = await helpers;
    for (let n = 2; n <= 12; n++) {
        const chapters = Array.from({ length: n }, (_, i) =>
            ({ id: String(i), title: 'old', content: 'story', order: 3 * i + 1 }));
        for (let i = 1; i < n; i++) {
            const draft = { ...chapters[i], content: 'edited' };
            const moved = swapPositions(chapters, i, i - 1);
            assert.equal(moved[i - 1].id, draft.id);
            assert.deepEqual(moved.map(c => c.order), chapters.map(c => c.order));
            assert.deepEqual(swapPositions(moved, i - 1, i), chapters);
            assert.deepEqual(commitText(moved, draft), swapPositions(commitText(chapters, draft), i, i - 1));
        }
    }
});

test('voice payloads reach the model intact and return trimmed transcripts', async t => {
    const { aiController } = require('../services/ai-orchestrator-service/dist/controllers/aiController');
    const { geminiService } = require('../services/ai-orchestrator-service/dist/services/geminiService');
    const { arrayBufferToBase64 } = await helpers;
    t.mock.method(geminiService, 'logAIUsage', async () => {});
    const model = t.mock.method(geminiService, 'getModel', () => ({
        generateContent: async ([{ inlineData }]) => ({
            response: { text: () => '  ' + inlineData.mimeType + ' ' + inlineData.data + '\n' },
        }),
    }));
    for (const mimeType of ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg']) {
        const audioBase64 = arrayBufferToBase64(Uint8Array.of(0, 128, 255).buffer);
        let result;
        await aiController.transcribeAudio({ body: { mimeType, audioBase64 } },
            { json(value) { result = value.data; } }, assert.fail);
        assert.deepEqual(result, { transcript: mimeType + ' ' + audioBase64 });
    }
    assert.equal(model.mock.callCount(), 5);
});
