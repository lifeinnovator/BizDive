import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const cache = new Map();
function load(file) {
  const resolved = path.resolve(file);
  if (cache.has(resolved)) return cache.get(resolved);
  const exports = {}; cache.set(resolved, exports);
  const source = readFileSync(resolved, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('exports', 'require', js)(exports, specifier => {
    if (!specifier.startsWith('.')) throw Error(`Unexpected import: ${specifier}`);
    return load(path.resolve(path.dirname(resolved), `${specifier}.ts`));
  });
  return exports;
}
const feedback = load('src/data/feedback.ts');
const data = load('src/data/roadmapData.ts');
const engine = load('src/utils/roadmapEngine.ts');
const core = load('src/utils/diagnosisInterpretation.ts');
const { questionDisplay } = load('src/utils/questionDisplay.ts');

test('question labels remove only internal notes and paired emphasis without changing the source', async () => {
  const { questionFingerprint } = load('src/lib/question-fingerprint.ts');
  const question = { id: 'q', dimension: 'D1', content: '고객 (케빈쌤 강조) 반응과 **영향력(Impact)**을 확인했다. (케빈쌤 강조)' };
  const original = await questionFingerprint([question]);
  assert.equal(questionDisplay(question.content), '고객 반응과 영향력(Impact)을 확인했다.');
  assert.equal(await questionFingerprint([question]), original);
  for (const text of ['고객을 만났다.', '고객(구매자)의 반응', '가격 * 수량', '문장 ** 미완성']) {
    assert.equal(questionDisplay(text), text);
  }
});
test('captions are cleaned for display without changing the original question or its fingerprint', async () => {
  const { questionFingerprint } = load('src/lib/question-fingerprint.ts');
  const row = Object.freeze({ id: 'q', dimension: 'D7', caption: '성장 전략 (케빈쌤 강조)', content: '**영향력(Impact)**' });
  assert.equal(questionDisplay(row.caption), '성장 전략');
  assert.equal(questionDisplay(row.content), '영향력(Impact)');
  assert.equal(await questionFingerprint([row]), await questionFingerprint([{ ...row, caption: '' }]));
  assert.notEqual(await questionFingerprint([row]), await questionFingerprint([{ ...row, content: questionDisplay(row.content) }]));
});
const scores = (...values) => Object.fromEntries(values.map((value, index) => [`D${index + 1}`, value]));

test('review prioritizes low areas and industry questions, excluding ESG only from actions', async () => {
  const { verifiedReview } = load('src/utils/diagnosisReview.ts');
  const { questionFingerprint } = load('src/lib/question-fingerprint.ts');
  const { scorePersonal7D } = load('src/lib/scoring-utils.ts');
  const items = core.DIMENSIONS.flatMap(dimension => Array.from({length: 10}, (_, index) => ({
    id: (index === 8 ? 'sector-v1-' : '') + dimension + '-' + index,
    dimension, content: dimension + ' 문항 ' + index,
    category: index === 9 ? 'esg' : index === 7 ? 'industry' : 'common',
  })));
  const source = await questionFingerprint(items);
  for (const checked of [items.filter(q => q.category === 'esg').slice(0, 5), items.slice(0, 13)]) {
    const answers = Object.fromEntries(checked.map(q => [q.id, true]));
    const { sectionScores } = scorePersonal7D(items, answers);
    const review = await verifiedReview(items, answers, sectionScores, source);
    assert.deepEqual(review.actions.map(q => q.dimension), checked.length === 5
      ? ['D1','D2','D3'] : ['D3','D4','D5']);
    assert.ok(review.actions.every(q => !answers[q.id] && q.category === 'industry'));
    assert.equal(review.groups.flatMap(g => g.items).length, 70 - checked.length);
    assert.ok(review.groups.some(g => g.items.some(q => q.category === 'esg')));
    assert.equal(await verifiedReview(items, answers, sectionScores, 'changed'), null);
    assert.equal(await verifiedReview(items, answers, {...sectionScores, D1: 99}, source), null);
  }
  const all = Object.fromEntries(items.map(q => [q.id, true]));
  const { sectionScores } = scorePersonal7D(items, all);
  assert.deepEqual((await verifiedReview(items, all, sectionScores, source)).actions, []);
});

test('16 classification combinations use the selected industry and stage without exposed code fallbacks', () => {
  const selected = new Set();
  for (const stage of ['P', 'E', 'V', 'M']) for (const industry of ['I', 'H', 'L', 'CT']) {
    const c = core.interpretationContext(industry, stage);
    assert.notEqual(c.industry, '산업 미확인'); assert.notEqual(c.stage, '단계 미확인');
    selected.add(c.action);
    const roadmap = engine.generateGrowthRoadmap(scores(50,60,70,80,90,95,100), 75, industry, stage);
    assert.equal(roadmap.persona.industry, c.industry); assert.equal(roadmap.persona.stage, c.stage);
    assert.ok(feedback.getGradeInfo(75, scores(50,60,70,80,90,95,100), stage, industry).suggestion.includes(c.action));
  }
  assert.equal(selected.size, 16);
});
test('unknown and empty classification never become IT or pre-startup', () => {
  for (const value of ['', '미정', 'unknown']) {
    const c = core.interpretationContext(value, value);
    assert.equal(c.industry, '산업 미확인'); assert.equal(c.stage, '단계 미확인');
    assert.doesNotMatch(c.action, /소프트웨어|예비창업|초기 고객/);
  }
});
test('equal scores and all zeros are not arbitrarily labelled weaknesses or strengths', () => {
  for (const value of [0, 50, 100]) {
    const input = scores(...Array(7).fill(value)), grade = feedback.getGradeInfo(value, input), roadmap = engine.generateGrowthRoadmap(input, value, '', '');
    assert.match(grade.diagnosis, /점수가 .*점으로 같아/); assert.match(roadmap.actions[0].description, /점수가 같아/);
    assert.ok(roadmap.actions.every(action => !action.dimension));
  }
});
test('partial ties have identical lowest and highest sets in summary and roadmap', () => {
  const input = scores(10,10,60,60,80,90,90), grade = feedback.getGradeInfo(70, input), roadmap = engine.generateGrowthRoadmap(input,70,'H','M');
  for (const name of ['시장 기회','문제 정의']) { assert.ok(grade.diagnosis.includes(name)); assert.ok(roadmap.actions[0].title.includes(name)); }
  for (const name of ['비즈니스 모델','성장 전략']) { assert.ok(grade.diagnosis.includes(name)); assert.ok(roadmap.actions[2].title.includes(name)); }
  assert.match(grade.diagnosis, /10점/); assert.match(grade.diagnosis, /90점/); assert.match(grade.diagnosis, /동점 영역/);
  assert.equal(roadmap.actions[0].dimension, undefined); assert.equal(roadmap.actions[2].dimension, undefined);
});
test('distinct low and high scores do not claim a tie and include their score', () => {
  const input = scores(10,20,30,40,50,60,70);
  const grade = feedback.getGradeInfo(40,input,'M','H'), roadmap = engine.generateGrowthRoadmap(input,40,'H','M');
  assert.doesNotMatch(grade.diagnosis,/동점 영역/); assert.match(grade.diagnosis,/10점/); assert.match(grade.diagnosis,/70점/);
  assert.match(roadmap.actions[0].title,/10점/); assert.match(roadmap.actions[2].title,/70점/);
});
test('fallback advice does not prescribe production or assume a consultation', () => {
  assert.doesNotMatch(core.interpretationContext('H','P').action, /제작 기간|최근 주문/);
  assert.doesNotMatch(core.interpretationContext('I','P').action, /구현 기간/);
  assert.match(core.interpretationContext('','').action, /^지금 확인할/);
});
test('incomplete, invalid and unknown fields do not create rankings or substitute zero', () => {
  for (const input of [{}, { D1: 0 }, scores(0,10,20,30,40,50,NaN), { ...scores(0,10,20,30,40,50,60), D7:101 }]) {
    const grade = feedback.getGradeInfo(50,input), roadmap = engine.generateGrowthRoadmap(input,50,'','');
    assert.match(grade.diagnosis, /비교를 보류/); assert.match(roadmap.actions[0].description, /비교를 보류/);
    assert.ok(roadmap.actions.every(action => !action.dimension));
  }
  assert.equal(core.assessDimensions({D1:0}).entries[0].score,0);
});
test('grade thresholds handle fractional edges without changing the grade scale', () => {
  for (const [value, letter] of [[0,'D'],[59.9,'D'],[59.99,'D'],[60,'C'],[69.99,'C'],[70,'B'],[79.99,'B'],[80,'A'],[89.99,'A'],[90,'S'],[100,'S']]) {
    assert.ok(feedback.getGradeInfo(value).stageName.startsWith(letter));
    assert.equal(engine.generateGrowthRoadmap(scores(1,2,3,4,5,6,7),value,'','').strategyLevel.level,letter);
  }
  for (const value of [NaN, -1, Infinity]) assert.equal(feedback.getGradeInfo(value).stageName,'등급 확인 불가');
});
test('all prescriptions cover finite decimal scores and do not assert unverified performance', () => {
  for (const key of core.DIMENSIONS) for (const value of [0, 33, 40, 40.1, 60, 60.1, 75, 75.1, 90, 90.1, 100]) {
    const card = data.ROADMAP_PRESCRIPTIONS[key].find(item => value >= item.min && value <= item.max);
    assert.ok(card, `${key}: ${value}`); assert.equal(engine.getPrescription(key,value),card.advice);
    assert.doesNotMatch(card.advice,/확보했습니다|입증되었습니다|고성과 조직|팬덤을/);
  }
  assert.match(engine.getPrescription('D1',NaN),/보류/);
});
test('high scores, tied values and missing scores do not assert business outcomes', () => {
  for (const values of [[91,92,93,94,95,96,97],[80,80,80,80,80,80,80],[1,2,3,4,5,6,undefined]]) {
    const input = scores(...values), grade = feedback.getGradeInfo(92,input,'P','I'), roadmap = engine.generateGrowthRoadmap(input,92,'I','P');
    const text = JSON.stringify([grade,roadmap]);
    assert.doesNotMatch(text,/성공했습니다|확보했습니다|입증되었습니다|시장 지배|성장 궤도/);
    assert.match(text,/확정/);
  }
});
