const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');

// This test file runs in its own Node process. Never inherit the application database.
const schema = 'reorder_' + randomUUID().replaceAll('-', '');
const url = new URL(process.env.TEST_DATABASE_URL || 'postgresql://localhost:1/disabled');
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.href;
process.env.NODE_ENV = 'test';
const { prisma } = require('@bribooks/database');
const { chapterService } = require('../services/book-authoring-service/dist/services/chapterService');
const { chapterController } = require('../services/book-authoring-service/dist/controllers/chapterController');

test('chapter positions must fit a positive PostgreSQL integer', async () => {
    for (const order of [-1, 0, 0.5, 2 ** 31, Number.MAX_SAFE_INTEGER]) {
        const req = { user: {}, params: {}, body: { chapters: [{ chapterId: randomUUID(), order }] } };
        let failure;
        await chapterController.reorderChapters(req, {}, err => { failure = err; });
        assert.equal(failure?.statusCode, 400);
    }
});

function* permutations(items) {
    if (!items.length) yield [];
    for (const item of items) {
        for (const tail of permutations(items.filter(other => other !== item))) yield [item, ...tail];
    }
}

test('chapter reordering is atomic, scoped and preserves content', {
    skip: process.env.TEST_DATABASE_URL ? false : 'requires a disposable TEST_DATABASE_URL',
}, async t => {
    execFileSync(process.execPath, [require.resolve('prisma'), 'db', 'push', '--skip-generate',
        '--schema', resolve(__dirname, '../packages/database/prisma/schema.prisma')]);
    t.after(async () => {
        try {
            await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
            await prisma.$disconnect();
        }
    });

    const author = await prisma.user.create({ data: { firstName: 'Test', lastName: 'Writer', username: 'writer', email: 'writer@example.com' } });
    const book = { authorId: author.id, title: 'title', description: '', ageGroup: 'TODDLER' };
    const { id } = await prisma.book.create({ data: book });
    const other = await prisma.book.create({ data: book });
    const chapters = [1, 2, 3, 4].map(order => ({
        bookId: id, id: randomUUID(), order, title: 'chapter', content: String(order),
    }));
    const foreign = { ...chapters[0], bookId: other.id, id: randomUUID() };
    await prisma.chapter.createMany({ data: [...chapters, foreign] });
    const read = () => prisma.chapter.findMany({ orderBy: { id: 'asc' } });
    const moves = orders => orders.map((order, i) => ({ chapterId: chapters[i].id, order }));
    const reorder = batch => chapterService.reorderChapters(id, author.id, batch);

    for (const orders of permutations([1, 2, 3, 4])) {
        await reorder(moves(orders));
        const rows = await prisma.chapter.findMany({ where: { bookId: id }, orderBy: { order: 'asc' } });
        assert.deepEqual(rows.map(row => row.content), orders.map((_, i) => String(orders.indexOf(i + 1) + 1)));
    }

    await reorder(moves([3, 4])); // Swap just two chapters after the final reversed permutation.
    const concurrent = [[1, 2, 3, 4], [2, 3, 4, 1]];
    await Promise.all(concurrent.map(orders => reorder(moves(orders))));
    const actual = await prisma.chapter.findMany({ where: { bookId: id }, orderBy: { content: 'asc' } });
    assert.ok(concurrent.some(orders => orders.every((order, i) => order === actual[i].order)));
    await reorder(moves([2147483647, 4, 2, 1]));
    const before = await read();
    await reorder([]);
    await assert.rejects(chapterService.reorderChapters(id, 'other', moves([7])), { statusCode: 403 });
    for (const [batch, statusCode] of [
        [moves([5, 5]), 400],
        [[...moves([5]), ...moves([6])], 400],
        [moves([1]), 409],
        [[...moves([5]), { chapterId: foreign.id, order: 6 }], 404],
        [[...moves([5]), { chapterId: randomUUID(), order: 6 }], 404],
    ]) {
        await assert.rejects(reorder(batch), { statusCode });
        assert.deepEqual(await read(), before);
    }
});
