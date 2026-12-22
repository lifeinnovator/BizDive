import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import path from 'node:path'

function load(file) {
    const source = readFileSync(file + '.ts', 'utf8')
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    })
    const exports = {}
    new Function('exports', 'require', outputText)(exports, key => load(path.resolve(path.dirname(file), key)))
    return exports
}

const { diagnosisSummary } = load('src/lib/ai-mentor/diagnosis-summary')
const record = {
    user_id: 'test-owner', company_name: 'SENSITIVE', responses: { private: true },
    dimension_scores: { D1: 60, D2: 40, D3: 20, D4: 10, D5: 0, D6: 80, D7: 100 },
    total_score: 44.3, scoring_version: 'personal-7d-mean-v1'
}

test('only seven explicitly labelled scores go into an editable self-report', () => {
    assert.equal(diagnosisSummary(record, 'test-owner'),
        '7D 자가진단 요약(각 100점 만점) · 시장 기회 60, 문제 정의 40, 해결 가치 20, 실행 역량 10, 기술/구현 0, 비즈니스 모델 80, 성장 전략 100.')
})
test('reject other owners, legacy or institutional scoring, invalid totals and missing scores', () => {
    assert.equal(diagnosisSummary(record, 'someone-else'), null)
    for (const update of [{ scoring_version: undefined }, { campaign_id: 'assignment' }, { total_score: 0 },
        { dimension_scores: { ...record.dimension_scores, D5: null } }, { dimension_scores: null }]) {
        assert.equal(diagnosisSummary({ ...record, ...update }, 'test-owner'), null)
    }
})
