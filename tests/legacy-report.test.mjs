import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(file, dependencies = {}) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
    })
    const exports = {}
    new Function('exports', 'require', outputText)(exports, key => {
        if (key in dependencies) return dependencies[key]
        if (key.startsWith('.')) return load(path.resolve(path.dirname(file), key + '.ts'))
        return require(key)
    })
    return exports
}
const scoring = load('src/lib/scoring-utils.ts')

const legacy = Object.freeze({ id: 'old', user_id: 'owner', total_score: 61.2, dimension_scores: { D1: 72 } })
async function report(uid, profiles = {}, record = legacy, profileError = null, memos = []) {
    const client = {
        auth: { getUser: () => ({ data: { user: uid ? { id: uid } : null } }) },
        from(table) {
            return { select: () => ({ eq(key, id) {
                if (table === 'profiles') return {
                    maybeSingle: () => ({ data: profiles[id] ?? null, error: profileError }),
                    single: () => ({ data: profiles[id] ?? null }),
                }
                if (table === 'mentoring_memos') return { order: () => ({ data: memos }) }
                if (key === 'user_id') return { lt: () => ({ order: () => ({ limit: () => ({ maybeSingle: () => ({ data: null }) }) }) }) }
                assert.equal(table, 'diagnosis_records')
                assert.equal(key, 'id', 'undated records must skip comparison')
                assert.equal(id, 'old')
                return { single: () => ({ data: record }) }
            } }) }
        }
    }
    const section = ({ children }) => children
    const page = load('src/app/report/[id]/page.tsx', {
        '@/lib/supabase-server': { createClient: () => client },
        '@/lib/scoring-utils': scoring,
        '@/lib/business-profile': load('src/lib/business-profile.ts'),
        '@/data/feedback': load('src/data/feedback.ts'),
        '@/utils/roadmapEngine': load('src/utils/roadmapEngine.ts'),
        '@/utils/diagnosisInterpretation': load('src/utils/diagnosisInterpretation.ts'),
        '@/utils/diagnosisReview': load('src/utils/diagnosisReview.ts'),
        '@/lib/diagnosis-logic': { getDiagnosisQuestions: async () => [] },
        '@/components/report/DiagnosisReview': load('src/components/report/DiagnosisReview.tsx', {
            '@/utils/questionDisplay': load('src/utils/questionDisplay.ts'),
        }),
        'next/navigation': {
            notFound() { throw Error('notFound') },
            redirect(url) { throw Error(url) },
            unstable_rethrow(error) { throw error }
        },
        'next/link': { default: 'a' },
        ...Object.fromEntries(['report/ReportActions', 'report/GrowthAnalysis', 'report/ConsultantBanner',
            'report/RadarChart', 'ui/tabs', 'ui/card', 'ui/badge'].map(name =>
            ['@/components/' + name, new Proxy({}, { get: () => section })])),
    })
    return renderToStaticMarkup(await page.default({ params: Promise.resolve({ id: 'old' }) }))
}
test('report distinguishes its own memos from company notes and hides unrelated notes', async () => {
    const record = { ...legacy, created_at: '2026-06-09T00:00:00Z' }
    const rows = [
        { id: 'a', visibility: 'company', diagnosis_id: 'old', content: '진단 피드백', created_at: '2026-06-15T00:00:00Z' },
        { id: 'b', visibility: 'company', content: '공통 메모', created_at: '2026-03-08T00:00:00Z' },
        { id: 'c', visibility: 'company', diagnosis_id: 'other', content: '다른 진단 피드백' },
        { id: 'd', visibility: 'company', diagnosis_id: null, content: '날짜 없는 메모', created_at: 'invalid' },
    ]
    const html = await report('owner', {}, record, null, rows)
    assert.match(html, /이 진단의 메모.*진단 피드백.*기업 전체 메모.*공통 메모/)
    assert.match(html, /이 진단 이전에 작성/)
    assert.match(html, /이 진단 이후에 작성/)
    assert.match(html, /작성일 미기록/)
    assert.doesNotMatch(html, /다른 진단 피드백/)
    for (const memos of [[], [rows[2]]]) {
        assert.match(await report('owner', {}, record, null, memos), /아직 공유된 멘토링 메모가 없습니다/)
    }
})
test('only explicitly shared notes appear in the current report or company group', async () => {
    for (const diagnosis_id of [undefined, 'old', 'another']) {
        for (const visibility of [undefined, 'company', 'internal', 'unknown', null, '']) {
            const memo = { id: 'note', content: '검증용 메모', diagnosis_id }
            if (visibility !== undefined) memo.visibility = visibility
            const html = await report('owner', {}, legacy, null, [memo])
            const visible = diagnosis_id !== 'another' && visibility === 'company'
            assert.match(html, /멘토링 메모/)
            assert.equal(html.includes('아직 공유된 멘토링 메모가 없습니다'), !visible)
            assert.equal(html.includes('검증용 메모'), visible)
            assert.equal(html.includes('이 진단의 메모'), visible && diagnosis_id === 'old')
            assert.equal(html.includes('기업 전체 메모'), visible && !diagnosis_id)
        }
    }
})
test('only current personal reports show the separate ESG count and nine-item totals', async () => {
    const record = {
        ...legacy, scoring_version: scoring.PERSONAL_SCORING_VERSION, esg_count: 7, total_score: 0,
        dimension_scores: Object.fromEntries(scoring.PERSONAL_DIMENSIONS.map(key => [key, 0])),
        stage_result: 'D',
    }
    const html = await report('owner', {}, record)
    assert.match(html, /지속가능경영 점검 7\/7/)
    assert.match(html, /9개 중 0개 선택/)
    for (const patch of [{ scoring_version: 'personal-7d-mean-v1' }, { campaign_id: 'assigned' }]) {
        const old = await report('owner', {}, { ...record, ...patch })
        assert.doesNotMatch(old, /지속가능경영 점검|9개 중/)
    }
})
test('legacy owner can read the original score without a profile, date or complete dimensions', async () => {
    const html = await report('owner')
    assert.match(html, /61\.2/)
    assert.match(html, /72/)
    assert.match(html, /날짜 미상/)
    assert.match(html, /기록 없음\(이전 기준\)/)
    assert.match(html, /단순 평균과 다를 수 있습니다/)
    assert.match(html, /이전 기준으로 저장되어 문항별 확인을 제공하지 않습니다/)
    assert.doesNotMatch(html, /NaN|undefined/)
    await assert.rejects(report('owner', {}, legacy, Error('offline')), /profile_not_found/)
})
test('historical report shows the recorded focus and age even after profile edits', async () => {
    const html = await report('owner', { owner: { stage: 'P', industry: 'H', business_sector: 'agriculture' } },
        { ...legacy, diagnosis_stage: 'V', diagnosis_industry: 'CT' })
    assert.match(html, /3년 초과 7년 이하/)
    assert.match(html, /교육·콘텐츠·지식 서비스/)
    assert.doesNotMatch(html, /창업 준비 중|농림수산·원물 생산/)
    assert.match(html, /61\.2/)
})

test('reports keep the sector recorded at submission after a profile change', async () => {
    const html = await report('owner', { owner: { business_sector: 'agriculture' } },
        { ...legacy, diagnosis_sector: 'professional', diagnosis_stage: 'V', diagnosis_industry: 'CT' })
    assert.match(html, /전문·사업서비스/)
    assert.doesNotMatch(html, /농림수산·원물 생산/)
    assert.match(html, /61\.2/)
})

test('missing profiles never confer access to another member’s report', async () => {
    await assert.rejects(report(null), /login\?next=/)
    await assert.rejects(report('other'), /notFound/)
    await assert.rejects(report('owner', {}, { ...legacy, user_id: '' }), /notFound/)
    const manager = { role: 'group_admin', group_id: 'g' }
    await assert.rejects(report('manager', { manager }), /notFound/)
    await assert.rejects(report('manager', { manager, owner: { group_id: 'x' } }), /notFound/)
    assert.match(await report('manager', { manager, owner: { group_id: 'g' } }), /61\.2/)
    assert.match(await report('admin', { admin: { role: 'super_admin' } }), /61\.2/)
})
