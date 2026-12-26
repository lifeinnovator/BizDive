import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

function load(name) {
    const source = readFileSync(new URL('../src/lib/' + name + '.ts', import.meta.url), 'utf8')
    const { outputText, diagnostics } = ts.transpileModule(source, {
        reportDiagnostics: true,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    assert.deepEqual(diagnostics, [])
    const out = {}
    new Function('exports', 'require', outputText)(out, () => assert.fail('문항 자료는 외부 모듈에 의존하지 않습니다.'))
    return out
}

const { sectorItems } = load('sector-items')
const { businessSectors } = load('business-profile')
const dimensions = Array.from({ length: 7 }, (_, i) => 'D' + (i + 1))
const modes = ['preparation', 'operating']

test('주요 업종만 사용하며 기타·미정이나 진단 분야를 업종으로 대체하지 않는다', () => {
    const sectors = Object.keys(businessSectors).filter(key => !['other', 'undecided'].includes(key))
    assert.equal(sectors.length, 8)
    assert.deepEqual(Object.keys(sectorItems).sort(), sectors.sort())
})

test('각 업종의 일곱 영역에 창업 전·영업 중 두 문항씩 있으며 224개 문구가 서로 다르다', () => {
    const seen = new Map()
    for (const [sector, groups] of Object.entries(sectorItems)) {
        assert.deepEqual(Object.keys(groups).sort(), dimensions)
        for (const [dimension, pair] of Object.entries(groups)) {
            assert.deepEqual(Object.keys(pair).sort(), [...modes].sort())
            for (const mode of modes) {
                const at = [sector, dimension, mode].join('/')
                assert.ok(Array.isArray(pair[mode]), at)
                assert.equal(pair[mode].length, 2, at)
                for (const text of pair[mode]) {
                    assert.equal(typeof text, 'string', at)
                    const normalized = text.normalize('NFC').replace(/[^가-힣a-zA-Z0-9]/gu, '')
                    assert.ok(normalized, at)
                    assert.ok(!seen.has(normalized), at + ' duplicates ' + seen.get(normalized))
                    seen.set(normalized, at)
                }
            }
        }
    }
    assert.equal(seen.size, 224)
})

test('한 문장 체크형이며 수치 문턱·인증 단정이나 창업 전 거래 실적을 요구하지 않는다', () => {
    for (const groups of Object.values(sectorItems)) {
        for (const pair of Object.values(groups)) {
            for (const text of [...pair.preparation, ...pair.operating]) {
                assert.equal(text, text.trim())
                assert.match(text, /^[^.!?。！？\r\n]+(?:했다|있다)\.$/)
                assert.doesNotMatch(text, /\d|%|최소한|무조건|반드시|인증을 받|인허가를 취득|보장한다|[A-Z]{2,}/)
            }
            for (const text of pair.preparation) {
                assert.doesNotMatch(text, /최근 (?:매출|납품|출하|판매|수주)|실제 (?:매출|납품|출하|판매|수주)|단골 고객|정산서|기존 거래처/)
            }
        }
    }
})
