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
const { scorePersonal7D, PERSONAL_SCORING_VERSION, comparableScores, savedGrade, scoreBasis, getGrade } = load('scoring-utils')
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
test('all 16 basic selections use equal-weight means, not submitted scores or privileges', async () => {
    for (const stage of ['P','E','V','M']) {
        for (const industry of ['I','H','L','CT']) {
            const { docs, db } = store()
            const input = { ...request(), stage, industry, total_score: 999, project_id: 'ignored' }
            input.registration.role = 'super_admin'
            const id = await savePersonal(db, user, input, async () => questions)
            assert.equal(docs.get('profiles/OwnerA').role, 'user')
            const saved = docs.get('diagnosis_records/' + id)
            assert.equal(saved.user_id, user.id)
            assert.equal(saved.total_score, 1.4)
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

test('all 16 profiles, full and 8/10 per dimension, match the preview and stored scores', async () => {
    for (const stage of ['P','E','V','M']) for (const industry of ['I','H','L','CT']) {
        for (const count of [8, 10]) {
            const {db, docs} = store()
            const answers = Object.fromEntries(questions.map((q,i) => [q.id, i % 10 < count]))
            const preview = scorePersonal7D(questions, answers)
            const id = await savePersonal(db, user, {...request(), stage, industry, answers}, async () => questions)
            const saved = docs.get('diagnosis_records/' + id)
            assert.equal(saved.scoring_version, PERSONAL_SCORING_VERSION)
            assert.equal(saved.total_score, count * 10)
            assert.equal(saved.stage_result, count === 8 ? 'A' : 'S')
            assert.equal(preview.totalScore, saved.total_score)
            assert.deepEqual(preview.sectionScores, saved.dimension_scores)
            assert.deepEqual(Object.values(preview.sectionMaxScores), Array(7).fill(100))
            assert.deepEqual(Object.values(saved.dimension_scores), Array(7).fill(count * 10))
        }
    }
})
test('missing, malformed or duplicate items cannot produce a complete personal score', () => {
    for (const patch of [{dimension:'D2'}, {id:'q69'}, {dimension:'D8'}]) {
        assert.equal(scorePersonal7D([{...questions[0],...patch}, ...questions.slice(1)],{}),null)
    }
    for (const answers of [{q0:1}, {unknown:true}]) assert.equal(scorePersonal7D(questions,answers),null)
    assert.equal(scorePersonal7D(questions,{}).totalScore,0)
    assert.equal(scorePersonal7D(questions,{q0:true,q21:true}).totalScore,2.9)
    assert.deepEqual([59.9,60,69.9,70,79.9,80,89.9,90].map(getGrade), ['D','C','C','B','B','A','A','S'])
})
test('replaying an old attempt never rewrites its grade, answers, score, or version', async () => {
    const {db,docs} = store()
    const input = {...request(),stage:'V'}
    const id = await savePersonal(db,user,input,async () => questions)
    const old = docs.get('diagnosis_records/' + id)
    delete old.scoring_version
    old.total_score = 1
    old.stage_result = '기존 진단'
    const before = JSON.stringify(old)
    assert.equal(await savePersonal(db,user,input,async () => assert.fail()),id)
    await savePersonal(db,user,{...input,attempt:randomUUID()},async () => questions)
    assert.equal(JSON.stringify(docs.get('diagnosis_records/' + id)),before)
    assert.equal(savedGrade(old),'기존 진단')
    assert.equal(scoreBasis(old),'저장 당시 기준')
})
test('compare only complete, matching personal instruments with a known scoring version', async () => {
    const {db,docs} = store()
    const id = await savePersonal(db,user,request(),async () => questions)
    const curr = docs.get('diagnosis_records/' + id)
    assert.equal(comparableScores(curr,{...curr}),true)
    for (const patch of [{scoring_version:undefined},{scoring_version:'other'},{campaign_id:'c'},
        {assignment_id:'a'}, {template_version_id:'b'}, {diagnosis_stage:'V'}, {diagnosis_industry:'L'},
        {source_hash:undefined}, {source_hash:'other'}, {dimension_scores:{D1:10}}, {total_score:100},
        {dimension_scores:{...curr.dimension_scores,D2:null}}]) {
        assert.equal(comparableScores(curr,{...curr,...patch}),false)
    }
    assert.equal(comparableScores({},{}),false)
    assert.equal(scoreBasis({...curr,campaign_id:'c'}),'기관 배점')
})
