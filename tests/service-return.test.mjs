import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const js = ts.transpileModule(fs.readFileSync('src/lib/service-return.ts','utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
}).outputText
const { serviceReturn, afterSignup, loginReturn } = await import('data:text/javascript,' + encodeURIComponent(js))

test('existing login resumes personal, assigned, expert and saved report destinations', () => {
    for (const path of ['/dashboard#history','/enterprise-diagnosis','/report/r_12-3','/report/preview','/onboarding?from=dashboard',
        '/diagnosis','/diagnosis?projectId=p_1&round=2&assignmentId=a-3','/diagnosis/expert?assignmentId=a1']) {
        assert.equal(serviceReturn(path), path)
    }
})
test('only login may return to an exact provider selection', () => {
    for (const name of ['google','kakao','naver']) {
        const target = '/login?social=link-' + name
        assert.equal(loginReturn(target), target)
        assert.equal(afterSignup(target), '/onboarding')
        for (const invalid of [target + '&agreed=true', target + '#x', '/' + target, target + '/other']) {
            assert.equal(loginReturn(invalid), '/dashboard')
        }
    }
})

test('discard foreign, nested, repeated, incomplete and unknown targets', () => {
    for (const value of [null,'/login?social=connect','//outside.invalid','/report/..','/report/%2f','/report/a?next=evil',
        '/diagnosis?round=2','/diagnosis?projectId=p&round=0','/diagnosis?projectId=a&projectId=b',
        '/diagnosis?projectId=%2F','/diagnosis/expert?assignmentId=a&extra=b','/api/auth/logout']) {
        assert.equal(serviceReturn(value), '/dashboard')
    }
})
test('onboarding preserves an assigned diagnosis without passing on a previous owner report', () => {
    const path = '/diagnosis?projectId=a&round=2&assignmentId=b'
    assert.equal(afterSignup(path), '/onboarding?next=' + encodeURIComponent(path))
    assert.equal(afterSignup('/enterprise-diagnosis'), '/onboarding?next=%2Fenterprise-diagnosis')
    assert.equal(afterSignup('/report/old'), '/onboarding')
})
