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
        assert.equal(heading, 'AI 경영컨설팅 &amp; 창업멘토링')
        assert.ok(html.includes('AI 상담은 출시 준비 중'))
        assert.ok(html.includes(member ? 'href="/dashboard"' : 'href="/onboarding"'))
        assert.ok(!html.includes(member ? 'href="/onboarding"' : 'href="/dashboard"'))
        for (const href of ['#services', '#example', '/enterprise-diagnosis', '/consultation/apply']) {
            assert.ok(html.includes('href="' + href + '"'))
        }
        assert.doesNotMatch(html, /href="[^"]*ai-mentor/)
    }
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

test('example is disclosed as a planned fictional service with two selectable perspectives', () => {
    const source = readFileSync('src/components/landing/FounderExperience.tsx', 'utf8')
    for (const text of ['AI 상담 예시 · 출시 준비 중', '가상 사례', 'sales:', 'startup:', 'aria-pressed', '판단에 필요한 정보만']) assert.ok(source.includes(text))
    for (const step of ['기업 이해', '문제 분석', '실행안', '성장 관리']) assert.ok(source.includes(step))
    for (const text of ['AI 경영컨설팅', 'AI 창업멘토링', '고객과 유료 전환 기준을 합의하셨나요?', '동네 카페', '체험 일정', "purpose: 'sales'", "purpose: 'startup'"]) assert.ok(source.includes(text))
    assert.ok(source.includes('/consultation/apply?purpose=${example.purpose}'))
    assert.doesNotMatch(source, /href=["']\/ai-mentor/)
})
