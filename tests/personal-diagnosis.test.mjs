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
    category: i % 10 === 9 ? 'esg' : 'stage',
}))
const source = await questionFingerprint(questions)
const user = { id: 'OwnerA', email: 'test@example.invalid' }
function request() {
    return {
        stage: 'P', industry: 'CT', expectedUid: user.id, attempt: randomUUID(),
        scoringVersion: PERSONAL_SCORING_VERSION,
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
const {applySectorQuestions} = load('sector-questions')
const {sectorItems} = load('sector-items')
function basicSet(stage, industry) {
    return questions.map((q,i) => ({
        ...q, display_order:i%10+1, mapping_code:stage+'_'+industry,
        category:i%10 >= 6 && i%10 <= 8 ? 'industry' : q.category,
    }))
}

test('128 sector combinations keep 49 items and provide 14 sector and seven focus questions', async () => {
    const hashes = new Set()
    for (const stage of ['P','E','V','M']) for (const industry of ['I','H','L','CT']) {
        const original = basicSet(stage,industry)
        const before = JSON.stringify(original)
        for (const business_sector of Object.keys(sectorItems)) {
            const criteria = {stage,industry,business_sector}
            const rows = applySectorQuestions(original,criteria)
            assert.equal(rows.length,70)
            assert.equal(rows.filter(q => original.includes(q)).length,49)
            assert.equal(rows.filter(q => q.caption?.startsWith('주요 업종')).length,14)
            assert.equal(rows.filter(q => q.caption?.startsWith('진단 분야')).length,7)
            assert.equal(new Set(rows.map(q => q.content)).size,70)
            assert.equal(scorePersonal7D(rows,Object.fromEntries(rows.map(q=>[q.id,true]))).totalScore,100)
            hashes.add(await questionFingerprint(rows))
        }
        for (const business_sector of ['other','undecided',undefined])
            assert.equal(applySectorQuestions(original,{stage,industry,business_sector}),original)
        assert.equal(JSON.stringify(original),before)
    }
    assert.equal(hashes.size,128)
})

test('mismatched or incomplete sector slots never mix base and sector questions', () => {
    const base=basicSet('P','L')
    const criteria={stage:'P',industry:'L',business_sector:'professional'}
    for (const patch of [{mapping_code:'V_L'}, {display_order:8}, {category:'common'}, {dimension:'D2'}]) {
        const rows=base.map((q,i)=>i===6?{...q,...patch}:q)
        assert.deepEqual(applySectorQuestions(rows,criteria),[])
    }
    assert.deepEqual(applySectorQuestions(base,{...criteria,business_sector:'constructor'}),[])
    assert.deepEqual(applySectorQuestions(base.slice(1),criteria),[])
})

test('member sector is server-owned, snapshot survives profile edit and replay, stale submission is rejected', async () => {
    const {docs,db}=store()
    const input=request()
    const member={stage:input.stage,industry:input.industry,business_sector:'construction'}
    input.registration.business_sector='agriculture'
    docs.set('profiles/OwnerA',member)
    const fetchQuestions=async criteria=>applySectorQuestions(basicSet(criteria.stage,criteria.industry),criteria)
    const rows=await fetchQuestions(member)
    input.source=await questionFingerprint(rows)
    input.answers={[rows[6].id]:true}
    const id=await savePersonal(db,user,input,fetchQuestions)
    const record=docs.get('diagnosis_records/'+id)
    assert.equal(record.diagnosis_sector,'construction')
    assert.equal(record.sector_questions.length,21)
    assert.equal(record.sector_questions[0].content,rows[6].content)
    assert.equal(record.total_score,1.6)
    assert.equal(comparableScores(record,{...record}),true)
    assert.equal(comparableScores(record,{...record,diagnosis_sector:'agriculture'}),false)
    assert.equal(comparableScores(record,{...record,sector_version:undefined}),false)
    docs.set('profiles/OwnerA',{...member,business_sector:'trade'})
    assert.equal(await savePersonal(db,user,input,fetchQuestions),id)
    await assert.rejects(savePersonal(db,user,{...input,attempt:randomUUID()},fetchQuestions),/CHANGED/)
    assert.equal(docs.size,2)
})

test('company age, sector and diagnosis focus stay independent, including legacy profiles', () => {
    const {businessAges, businessSectors, diagnosisFocus, companySummary, knownCode} = load('business-profile')
    assert.deepEqual(Object.keys(businessAges), ['P','E','V','M'])
    assert.deepEqual(Object.keys(diagnosisFocus), ['I','H','L','CT'])
    assert.equal(Object.keys(businessSectors).length, 10)
    for (const options of [businessAges, businessSectors, diagnosisFocus]) {
        for (const value of [undefined, null, '', 'constructor', ['P'], 'unknown']) assert.equal(knownCode(options,value),'')
    }
    assert.equal(companySummary({}), '')
    const legacy = {company_name:'테스트', stage:'V', industry:'I'}
    assert.equal(companySummary(legacy), '테스트 · 3년 초과 7년 이하 · 진단 분야 소프트웨어·디지털 서비스')
    assert.equal(companySummary({...legacy, business_sector:'education'}), '테스트 · 3년 초과 7년 이하 · 교육·콘텐츠·지식재산')
})

test('guest registration preserves known sectors and keeps the selected diagnostic focus', async () => {
    const {businessSectors} = load('business-profile')
    for (const sector of Object.keys(businessSectors)) {
        const {db, docs} = store()
        const input = request()
        input.registration.business_sector = sector
        const id = await savePersonal(db,user,input,async selection => {
            const detailed = !['other','undecided'].includes(sector)
            assert.deepEqual(selection,{stage:'P',industry:'CT', ...(detailed ? {business_sector:sector} : {})})
            return questions
        })
        assert.equal(docs.get('profiles/OwnerA').business_sector,sector)
        assert.equal(docs.get('diagnosis_records/' + id).diagnosis_industry,'CT')
        assert.equal(docs.get('diagnosis_records/' + id).total_score,1.6)
        input.registration.business_sector = 'trade'
        assert.equal(await savePersonal(db,user,input,async () => assert.fail()),id)
        assert.equal(docs.get('profiles/OwnerA').business_sector,sector)
    }
    const {db, docs} = store()
    const input = request()
    input.registration.business_sector = '__proto__'
    await assert.rejects(savePersonal(db,user,input,async () => questions),/PROFILE/)
    assert.equal(docs.size,0)
})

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
            assert.equal(saved.total_score, 1.6)
            assert.equal(saved.dimension_scores.D1, 11.1)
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

test('all 16 profiles, full and 8/9 per dimension, match the preview and stored scores', async () => {
    for (const stage of ['P','E','V','M']) for (const industry of ['I','H','L','CT']) {
        for (const count of [8, 9, 10]) {
            const {db, docs} = store()
            const answers = Object.fromEntries(questions.map((q,i) => [q.id, i % 10 < count]))
            const preview = scorePersonal7D(questions, answers)
            const id = await savePersonal(db, user, {...request(), stage, industry, answers}, async () => questions)
            const saved = docs.get('diagnosis_records/' + id)
            assert.equal(saved.scoring_version, PERSONAL_SCORING_VERSION)
            assert.equal(saved.total_score, count === 8 ? 88.9 : 100)
            assert.equal(saved.esg_count, count === 10 ? 7 : 0)
            assert.equal(saved.stage_result, count === 8 ? 'A' : 'S')
            assert.equal(preview.totalScore, saved.total_score)
            assert.deepEqual(preview.sectionScores, saved.dimension_scores)
            assert.deepEqual(Object.values(preview.sectionMaxScores), Array(7).fill(100))
            assert.deepEqual(Object.values(saved.dimension_scores), Array(7).fill(count === 8 ? 88.9 : 100))
        }
    }
})
test('missing, malformed or duplicate items cannot produce a complete personal score', () => {
    for (const patch of [{dimension:'D2'}, {id:'q69'}, {dimension:'D8'}]) {
        assert.equal(scorePersonal7D([{...questions[0],...patch}, ...questions.slice(1)],{}),null)
    }
    for (const answers of [{q0:1}, {unknown:true}]) assert.equal(scorePersonal7D(questions,answers),null)
    assert.equal(scorePersonal7D(questions,{}).totalScore,0)
    assert.equal(scorePersonal7D(questions,{q0:true,q21:true}).totalScore,3.2)
    assert.equal(scorePersonal7D([{...questions[0], category:'esg'}, ...questions.slice(1)],{}),null)
    assert.deepEqual([59.9,60,69.9,70,79.9,80,89.9,90].map(getGrade), ['D','C','C','B','B','A','A','S'])
})
test('ESG checks are saved separately, including when the total is zero', async () => {
    const {db,docs} = store()
    const answers = Object.fromEntries(questions.filter(q => q.category === 'esg').map(q => [q.id,true]))
    const id = await savePersonal(db,user,{...request(),answers},async () => questions)
    const saved = docs.get('diagnosis_records/' + id)
    assert.equal(saved.total_score,0)
    assert.equal(saved.esg_count,7)
    assert.equal(saved.stage_result,'D')
    const mixed = scorePersonal7D(questions,{q9:true,q0:true,q1:true,q10:true})
    assert.equal(mixed.esgCount,1)
    assert.equal(mixed.sectionScores.D1,22.2)
    assert.equal(mixed.sectionScores.D2,11.1)
    assert.equal(mixed.totalScore,4.8)
    await assert.rejects(savePersonal(db,user,{...request(),scoringVersion:'personal-7d-mean-v1'},async () => questions),/CHANGED/)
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
    for (const patch of [{scoring_version:undefined},{scoring_version:'other'},{scoring_version:'personal-7d-mean-v1'},{campaign_id:'c'},
        {dimension_scores:{...curr.dimension_scores,D1:10}},
        {assignment_id:'a'}, {template_version_id:'b'}, {diagnosis_stage:'V'}, {diagnosis_industry:'L'},
        {source_hash:undefined}, {source_hash:'other'}, {dimension_scores:{D1:10}}, {total_score:100},
        {dimension_scores:{...curr.dimension_scores,D2:null}}]) {
        assert.equal(comparableScores(curr,{...curr,...patch}),false)
    }
    assert.equal(comparableScores({},{}),false)
    assert.equal(scoreBasis({...curr,campaign_id:'c'}),'기관 배점')
})
