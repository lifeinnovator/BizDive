import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyQuestions } from '../scripts/apply-questions-v2.mjs'

const { changes } = JSON.parse(readFileSync(new URL('../scripts/questions-v2-changes.json', import.meta.url), 'utf8'))

function fixture() {
    const docs = new Map()
    for (const { id, field, before } of changes) {
        if (!docs.has(id)) docs.set(id, { unchanged: true })
        docs.get(id)[field] = before
    }
    const writes = []
    const db = {
        collection(name) {
            assert.equal(name, 'questions')
            return { doc: id => ({ id, get: () => ({ exists: docs.has(id), get: field => docs.get(id)[field] }) }) }
        },
        runTransaction: run => run({
            get: ref => ref.get(),
            update(ref, patch) {
                writes.push(ref.id)
                Object.assign(docs.get(ref.id), patch)
            },
        }),
    }
    return { db, docs, writes }
}

test('the default dry-run groups all 59 changes without writing', async () => {
    const { db, writes } = fixture()
    const result = await applyQuestions(db, changes)
    assert.equal(result.length, 54)
    assert.ok(result.every(row => row.status === 'preview'))
    assert.equal(writes.length, 0)
})

test('explicit application updates each matching document once and preserves other fields', async () => {
    const { db, docs, writes } = fixture()
    const result = await applyQuestions(db, changes, { apply: true })
    assert.ok(result.every(row => row.status === 'updated'))
    assert.equal(writes.length, 54)
    for (const { id, field, after } of changes) {
        assert.equal(docs.get(id)[field], after)
        assert.equal(docs.get(id).unchanged, true)
    }
})

test('a mismatched caption skips the whole document and a missing document stays missing', async () => {
    const { db, docs, writes } = fixture()
    const { id } = changes.find(c => c.field === 'caption')
    const missing = changes.find(c => c.id !== id).id
    docs.delete(missing)
    docs.get(id).caption = '다른 문구'
    const original = { ...docs.get(id) }
    const result = await applyQuestions(db, changes, { apply: true })
    assert.deepEqual(docs.get(id), original)
    assert.equal(result.find(row => row.id === id).status, 'mismatch')
    assert.equal(result.find(row => row.id === missing).status, 'missing')
    assert.equal(writes.length, 52)
})
