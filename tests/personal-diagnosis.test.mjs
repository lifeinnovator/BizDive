import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
function load(name) {
    const source = readFileSync('src/lib/' + name + '.ts', 'utf8')
    const js = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const out = {}
    new Function('exports', 'require', js)(out, id => id.startsWith('./') ? load(id.slice(2)) : require(id))
    return out
}
const { savePersonal } = load('personal-diagnosis')
const { questionFingerprint } = load('question-fingerprint')
const questions = Array.from({ length: 70 }, (_, i) => ({
    id: 'q' + i, dimension: 'D' + (1 + Math.floor(i / 10)), content: '합성 ' + i,
}))
const source = await questionFingerprint(questions)
const user = { id: 'OwnerA', email: 'test@example.invalid' }
function request() {
    return {
        stage: 'P', industry: 'CT', expectedUid: user.id, attempt: randomUUID(),
        source, round: 1, answers: { q0: true, q10: false },
        registration: { user_name: '테스트', company_name: '합성', user_title: '' },
    }
}
function store() {
    const docs = new Map()
    const db = {
        collection: name => ({ doc: id => ({ id, key: name + '/' + id }) }),
        async runTransaction(run) {
            const writes = new Map()
            const result = await run({
                get: ref => ({ exists: docs.has(ref.key), get: key => docs.get(ref.key)?.[key] }),
                create: (ref, value) => { assert(!docs.has(ref.key)); writes.set(ref.key, value) },
            })
            for (const [key, value] of writes) docs.set(key, value)
            return result
        },
    }
    return { docs, db }
}
test('all 16 basic selections retain existing section units, not submitted scores or privileges', async () => {
    for (const [stage, score] of Object.entries({P:2,E:1.5,V:1,M:1})) {
        for (const industry of ['I','H','L','CT']) {
            const { docs, db } = store()
            const input = { ...request(), stage, industry, total_score: 999, project_id: 'ignored' }
            input.registration.role = 'super_admin'
            const id = await savePersonal(db, user, input, async () => questions)
            assert.equal(docs.get('profiles/OwnerA').role, 'user')
            const saved = docs.get('diagnosis_records/' + id)
            assert.equal(saved.user_id, user.id)
            assert.equal(saved.total_score, score)
            assert.equal(saved.dimension_scores.D1, 10)
            assert.equal(saved.dimension_scores.D2, 0)
            assert.equal(saved.project_id, null)
            assert.ok(saved.created_at)
        }
    }
})
test('ambiguous response retry returns the same record and never overwrites the profile', async () => {
    const { db, docs } = store()
    const input = request()
    const original = { role: 'group_admin', group_id: 'group', stage: 'P', industry: 'CT' }
    docs.set('profiles/OwnerA', original)
    const id = await savePersonal(db, user, input, async () => questions)
    assert.equal(await savePersonal(db, user, input, async () => { throw Error('must not recalculate') }), id)
    await assert.rejects(savePersonal(db, user, { ...input, answers: {q1:true} }, async () => questions), /CONFLICT/)
    assert.equal(docs.size, 2)
    assert.equal(docs.get('profiles/OwnerA'), original)
})
test('missing or changed session, stale questions, invalid inputs and classification mismatch fail closed', async () => {
    const { db, docs } = store()
    const input = request()
    for (const member of [null, {id:'ownera'}]) {
        await assert.rejects(savePersonal(db, member, input, async () => questions), /SESSION/)
    }
    for (const patch of [{answers:{q0:1}}, {answers:{missing:true}}, {round:0}, {answers:{}}, {stage:'X'}]) {
        await assert.rejects(savePersonal(db, user, {...input,...patch}, async () => questions))
    }
    for (const list of [questions.slice(1), questions.map(q => ({...q, content:'다름'}))]) {
        await assert.rejects(savePersonal(db, user, input, async () => list), /CHANGED/)
    }
    assert.equal(docs.size, 0)
    docs.set('profiles/OwnerA', {stage:'E',industry:'CT'})
    await assert.rejects(savePersonal(db, user, input, async () => questions), /CHANGED/)
    assert.equal(docs.size, 1)
})
