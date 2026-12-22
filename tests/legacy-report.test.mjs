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
async function report(uid, profiles = {}, record = legacy, profileError = null) {
    const client = {
        auth: { getUser: () => ({ data: { user: uid ? { id: uid } : null } }) },
        from(table) {
            return { select: () => ({ eq(key, id) {
                if (table === 'profiles') return {
                    maybeSingle: () => ({ data: profiles[id] ?? null, error: profileError }),
                    single: () => ({ data: profiles[id] ?? null }),
                }
                if (table === 'mentoring_memos') return { order: () => ({ data: [] }) }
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
        '@/data/feedback': load('src/data/feedback.ts'),
        '@/utils/roadmapEngine': load('src/utils/roadmapEngine.ts'),
        '@/utils/diagnosisInterpretation': load('src/utils/diagnosisInterpretation.ts'),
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
test('legacy owner can read the original score without a profile, date or complete dimensions', async () => {
    const html = await report('owner')
    assert.match(html, /61\.2/)
    assert.match(html, /72/)
    assert.match(html, /날짜 미상/)
    assert.doesNotMatch(html, /NaN|undefined/)
    await assert.rejects(report('owner', {}, legacy, Error('offline')), /profile_not_found/)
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
