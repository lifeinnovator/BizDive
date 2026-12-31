import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function render(name, member) {
    const source = readFileSync('src/components/landing/' + name + '.tsx', 'utf8')
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 }
    })
    const exports = {}
    new Function('exports', 'require', outputText)(exports, require)
    return renderToStaticMarkup(createElement(exports.default, { member }))
}

test('hero renders the service name and availability with the correct primary action', () => {
    for (const member of [false, true]) {
        const html = render('Hero', member)
        const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/)[1].replace(/<[^>]*>/g, '')
        assert.equal(heading, '우리 회사, 지금 무엇부터 할까요?')
        assert.ok(html.includes('비즈다이브는 기업 대표와 예비창업자를 위한'))
        assert.ok(html.includes('AI 경영컨설팅 &amp; 창업멘토링 서비스'))
        assert.ok(html.includes('AI 상담은 베타 준비 중입니다.'))
        assert.ok(html.includes('사업의 현황을 진단하고, 무엇부터 실행할지 함께 정합니다.'))
        assert.ok(!html.includes('첫 고객을 찾을 때부터'))
        assert.doesNotMatch(html, /클로즈베타|출시 준비 중|AI 상담 시작하기/)
        assert.match(html, /href="\/consultation\/apply"[^>]*>전문가 상담 신청하기<\/a>/)
        assert.match(html, /href="#services"[^>]*>고민별 서비스 보기/)
        assert.ok(html.includes(member ? 'href="/dashboard"' : 'href="/onboarding"'))
        assert.ok(!html.includes(member ? 'href="/onboarding"' : 'href="/dashboard"'))
        assert.doesNotMatch(html, /enterprise-diagnosis|지원사업 배정 진단/)
        for (const href of ['#services', '#example', '/consultation/apply']) {
            assert.ok(html.includes('href="' + href + '"'))
        }
        assert.doesNotMatch(html, /href="[^"]*ai-mentor/)
    }
})

test('participants can find the institutional diagnosis outside the hero', () => {
    const html = render('InstitutionExperience', false)
    const home = readFileSync('src/app/page.tsx', 'utf8')
    const footer = readFileSync('src/components/landing/Footer.tsx', 'utf8')
    const dashboard = readFileSync('src/app/dashboard/page.tsx', 'utf8')
    assert.doesNotMatch(home, /<InstitutionExperience/)
    assert.match(footer, /<InstitutionExperience/)
    assert.match(html, /id="institutions"/)
    assert.ok(dashboard.indexOf('href="/enterprise-diagnosis"') > dashboard.indexOf('id="history"'))
    assert.match(dashboard, /지원기관에서 기업진단을 요청받으셨나요/)
    assert.match(html, /href="\/enterprise-diagnosis"[^>]*>지원사업 참여기업 진단/)
    for (const name of ['app/dashboard/page.tsx', 'app/enterprise-diagnosis/page.tsx', 'components/report/ReportActions.tsx', 'data/faqs.ts']) {
        assert.match(readFileSync('src/' + name, 'utf8'), /지원사업 참여기업 진단/)
    }
})

test('public copy names AI consulting, marks the AI consult as beta, and avoids internal release labels', () => {
    for (const name of ['app/layout.tsx', 'app/about/page.tsx', 'data/faqs.ts']) {
        const source = readFileSync('src/' + name, 'utf8')
        assert.doesNotMatch(source, /클로즈베타|출시 준비 중|지원사업 배정 진단|v2\.1\.2/)
        assert.match(source, /AI 경영컨설팅 &(?:amp;)? 창업멘토링/)
    }
    for (const name of ['app/about/page.tsx', 'data/faqs.ts']) assert.match(readFileSync('src/' + name, 'utf8'), /AI 상담은 베타 준비 중/)
    assert.match(readFileSync('src/app/layout.tsx', 'utf8'), /BizDive\(비즈다이브\) \| AI 경영컨설팅 & 창업멘토링/)
    assert.match(render('NavigationBar', false), /AI 상담 예시/)
    assert.match(readFileSync('src/components/landing/Footer.tsx', 'utf8'), /AI 경영컨설팅 &amp; 창업멘토링/)
})

test('service choices preserve membership routes and consultation purposes', () => {
    for (const member of [false, true]) {
        const html = render('UserPathSelection', member)
        assert.ok(html.includes(member ? 'href="/diagnosis"' : 'href="/onboarding"'))
        for (const purpose of ['sales', 'document', 'startup']) {
            assert.ok(html.includes('href="/consultation/apply?purpose=' + purpose + '"'))
        }
        assert.ok(html.includes('진단 없이도'))
    }
})

test('example labels both fictional perspectives and marks the AI consult as beta', () => {
    const source = readFileSync('src/components/landing/FounderExperience.tsx', 'utf8')
    const html = render('FounderExperience', false)
    assert.doesNotMatch(html, /클로즈베타|출시 준비 중/)
    assert.match(html, /AI가 어떤 질문을 하고/)
    for (const text of ['AI 상담 예시 · 베타 준비 중', 'AI 상담은 베타 준비 중이며', '가상 사례', '영업과 첫 고객 확보', 'aria-pressed']) assert.ok(html.includes(text))
    for (const step of ['기업 이해', '문제 분석', '실행안', '성장 관리']) assert.ok(source.includes(step))
    for (const text of ["label: 'AI 경영컨설팅'", "label: '창업멘토링'", '고객과 유료 전환 기준을 합의하셨나요?', '동네 카페', '체험 일정', "purpose: 'sales'", "purpose: 'startup'"]) assert.ok(source.includes(text))
    assert.ok(source.includes('/consultation/apply?purpose=${example.purpose}'))
    assert.doesNotMatch(source, /href=["']\/ai-mentor/)
})
