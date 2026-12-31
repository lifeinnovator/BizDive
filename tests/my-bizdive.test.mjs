import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

const source = readFileSync('src/app/dashboard/history.ts', 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const exported = {}; new Function('exports', js)(exported)
const { prepareHistory, historyBasisLabel } = exported

test('only the seven-area average uses the current basis label', () => {
  assert.equal(historyBasisLabel('7영역 평균'), '7영역 평균')
  for (const basis of ['저장 당시 기준', '기관 배점', undefined]) {
    assert.equal(historyBasisLabel(basis), '이전 기준')
  }
})

test('latest uses recorded date and score without deriving a grade', () => {
  const history = prepareHistory([{ id:'a', total_score:0, created_at:'2026-01-01T00:00:00Z' }, { id:'b', total_score:61.2, created_at:'2026-02-01T00:00:00Z' }])
  assert.equal(history.latest.id,'b'); assert.equal(history.latest.scoreText,'61.2점'); assert.equal(history.complete[1].total_score,0)
})
test('missing date or score remains visible without pretending it is zero', () => {
  const history = prepareHistory([{ id:'a', total_score:61.2 }, { id:'b', created_at:'2026-02-01T00:00:00Z' }])
  assert.equal(history.hasUndated,true); assert.equal(history.latest.scoreText,'점수 미확인');
  assert.equal(history.incomplete.length,2); assert.equal(history.incomplete[0].dateText,'날짜 미확인'); assert.equal(history.complete.length,0)
})
test('empty and invalid dates do not produce a false newest record', () => {
  assert.equal(prepareHistory([]).latest,null)
  const history = prepareHistory([{ id:'x', total_score:1, created_at:'invalid' }])
  assert.equal(history.latest,null); assert.equal(history.hasUndated,true)
})
test('history preserves only explicit score metadata, not the whole record', () => {
  const result = prepareHistory([{ id:'x',total_score:61.2,created_at:'2026-01-01T00:00:00Z',scoreBasis:'basis',savedGrade:'A',privateField:'do not forward' }])
  assert.equal(result.items[0].scoreBasis,'basis'); assert.equal(result.items[0].savedGrade,'A'); assert.equal(result.complete[0].scoreBasis,'basis')
  assert.equal('privateField' in result.items[0],false)
})
test('history uses a real link and independent delete button without recalculating grade', () => {
  const component = readFileSync('src/components/dashboard/DiagnosisHistoryList.tsx','utf8')
  assert.match(component,/<Link href=/); assert.match(component,/<button type="button"/); assert.match(component,/deleteRecordAction/)
  assert.doesNotMatch(component,/getGradeInfo|onClickCapture/)
})
test('dashboard keeps owner filter, failure states and requested routes', () => {
  const page = readFileSync('src/app/dashboard/page.tsx','utf8')
  assert.match(page,/\.eq\('user_id', user\.id\)/); assert.match(page,/recordsRes\.error/); assert.match(page,/profileRes\.error/)
  for (const href of ['/diagnosis','/enterprise-diagnosis','/onboarding?from=dashboard','/consultation/apply?from=dashboard','#history']) assert.ok(page.includes(href))
  assert.doesNotMatch(page,/getGradeInfo|ConsultantBanner/)
})
