/** Pure interpretation helpers. Scores are observations, not proof of business outcomes. */
export const DIMENSIONS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const;
export type DimensionKey = typeof DIMENSIONS[number];

export const DIMENSION_NAMES: Record<DimensionKey, string> = {
  D1: '시장 기회', D2: '문제 정의', D3: '해결 가치', D4: '실행 역량',
  D5: '기술/구현', D6: '비즈니스 모델', D7: '성장 전략',
};

const checks: Record<DimensionKey, string> = {
  D1: '우선 제안할 고객군을 한 가지 정하고, 해당 고객의 반응이나 확인 기록을 살펴보세요.',
  D2: '고객이 겪는 불편 상황을 한 가지 정리하고, 고객에게 직접 확인한 내용과 비교해 보세요.',
  D3: '제안하는 편익 한 가지를 대안과 비교하고, 고객이 그 차이를 어떻게 받아들이는지 확인해 보세요.',
  D4: '추진할 과제의 담당 역할을 정하고, 필요한 역량과 보완 방법을 확인해 보세요.',
  D5: '핵심 제공 과정에 필요한 자원을 정리하고, 실제로 구현하거나 제공할 수 있는지 확인해 보세요.',
  D6: '비용을 지불할 상대와 제안할 조건을 정리하고, 해당 조건에 대한 반응을 확인해 보세요.',
  D7: '다음 목표와 확인할 지표를 한 가지씩 정하고, 정한 시점에 결과를 점검해 보세요.',
};

export function validScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}
export function dimensionCheck(key: string): string | null {
  return Object.hasOwn(checks, key) ? checks[key as DimensionKey] : null;
}
export function assessDimensions(scores?: Partial<Record<DimensionKey, number>> | null) {
  const entries = DIMENSIONS.flatMap(key => validScore(scores?.[key]) ? [{ key, score: scores[key] }] : []);
  const complete = entries.length === DIMENSIONS.length;
  if (!complete) return { complete, entries, lowest: [] as DimensionKey[], highest: [] as DimensionKey[], tied: false };
  const min = Math.min(...entries.map(entry => entry.score));
  const max = Math.max(...entries.map(entry => entry.score));
  return { complete, entries, lowest: entries.filter(entry => entry.score === min).map(entry => entry.key),
    highest: entries.filter(entry => entry.score === max).map(entry => entry.key), tied: min === max };
}

const industries: Record<string, { label: string; focus: string; check: string }> = {
  I: { label: 'IT/SW/SaaS', focus: '디지털 제품과 서비스', check: '핵심 기능과 사용 반응' },
  H: { label: '제조/하드웨어', focus: '제품 생산과 공급', check: '생산 가능성과 납기 조건' },
  L: { label: '로컬/서비스/F&B', focus: '현장 서비스 제공', check: '서비스 제공 과정과 고객 반응' },
  CT: { label: '콘텐츠/IP/지식', focus: '콘텐츠와 지식 서비스', check: '콘텐츠 이용 방식과 반응' },
};
const stages: Record<string, { label: string; task: string }> = {
  P: { label: '예비창업', task: '확인할 고객 문제와 사업 가설을 한 가지 정리해 주세요.' },
  E: { label: '초기창업', task: '초기 고객에게 제안할 거래 조건을 한 가지 정리해 주세요.' },
  V: { label: '도약/벤처', task: '반복할 수 있는 실행 과정에서 확인할 항목을 한 가지 정해 주세요.' },
  M: { label: '중소/중견', task: '현재 사업의 개선 후보를 한 가지 정해 주세요.' },
};
const industryAliases: Record<string, string> = {
  'IT/SW/SaaS': 'I', 'IT/SaaS': 'I', '제조/하드웨어': 'H', '제조/소재/HW': 'H',
  '로컬/서비스/F&B': 'L', '서비스/F&B/로컬': 'L', '콘텐츠/IP/지식': 'CT', '콘텐츠/IP/지식서비스': 'CT',
};
const stageAliases: Record<string, string> = { '예비창업': 'P', '초기창업': 'E', '도약/벤처': 'V', '벤처/도약': 'V', '중소/중견': 'M' };

const contextualActions: Record<string, Record<string, string>> = {
  I: {
    P: '제안할 핵심 기능 한 가지의 예상 구현 기간을 적고 필요한 인력·기술과 대조해 보세요.',
    E: '초기 고객에게 보여줄 핵심 기능을 정하고 시연 과정에서 사용자가 막히는 지점을 확인해 보세요.',
    V: '반복 제공할 핵심 기능을 정하고 사용 중 오류나 문의 기록이 있다면 함께 살펴보세요.',
    M: '개선할 핵심 기능 한 가지를 정하고 변경 전후 사용자의 업무 과정과 비교해 보세요.',
  },
  H: {
    P: '시제품의 예상 제작 기간을 적고 필요한 자재와 제작 가능 일정을 대조해 보세요.',
    E: '고객에게 제안할 납기 한 가지를 정하고 필요한 자재와 생산 가능 일정에 맞는지 살펴보세요.',
    V: '최근 주문이 있다면 약속한 납기와 실제 납기를 대조하고 차이가 난 원인을 확인해 보세요.',
    M: '최근 주문이 있다면 약속한 납기와 실제 납기를 대조하고 반복되는 차이가 있는지 살펴보세요.',
  },
  L: {
    P: '제안할 서비스 과정 한 가지를 적고 고객이 불편해할 수 있는 지점을 직접 물어보세요.',
    E: '초기 고객에게 제공할 서비스 과정을 정하고 실제 제공에 필요한 시간과 비교해 보세요.',
    V: '반복 제공할 서비스 과정 한 가지를 정하고 접수부터 완료까지 걸린 시간이 있다면 비교해 보세요.',
    M: '개선할 서비스 과정 한 가지를 정하고 기존 고객 의견이나 문의 기록이 있다면 대조해 보세요.',
  },
  CT: {
    P: '제안할 콘텐츠의 주제 한 가지를 정하고 예상 독자나 이용자에게 필요한 내용인지 물어보세요.',
    E: '초기 이용자에게 보여줄 콘텐츠 한 가지를 정하고 이해하기 어려운 부분이 있는지 물어보세요.',
    V: '반복 제공할 콘텐츠 한 가지를 정하고 이용자 반응이나 문의 기록이 있다면 살펴보세요.',
    M: '개선할 콘텐츠 한 가지를 정하고 기존 이용자 반응이 있다면 변경 방향과 비교해 보세요.',
  },
};

export function interpretationContext(industry: string, stage: string) {
  const industryKey = Object.hasOwn(industries, industry) ? industry : industryAliases[industry];
  const stageKey = Object.hasOwn(stages, stage) ? stage : stageAliases[stage];
  const selectedIndustry = industries[industryKey];
  const selectedStage = stages[stageKey];
  const task = selectedStage?.task ?? '현재 상담에서 확인할 사업 과제를 한 가지 정해 주세요.';
  const check = selectedIndustry ? `사업에 해당한다면 ${selectedIndustry.check}과 비교해 보세요.` : '사업에 맞는 확인 방법을 정하고 실제 기록이나 반응과 비교해 보세요.';
  return { industry: selectedIndustry?.label ?? '산업 미확인', stage: selectedStage?.label ?? '단계 미확인',
    focus: selectedIndustry?.focus ?? '사업 상황 확인', tone: '진단 응답은 사업 상황을 단정하는 근거가 아닙니다.',
    coreTask: task, keywords: selectedIndustry ? [selectedIndustry.check] : [], action: contextualActions[industryKey]?.[stageKey] ?? `${task} ${check}` };
}

export function scoreLead(score: number): string {
  if (!validScore(score)) return '점수를 확인할 수 없어 해석을 보류합니다.';
  if (score <= 40) return '이 영역은 응답 점수가 낮은 편이므로 우선 확인해 볼 수 있습니다.';
  if (score <= 60) return '이 영역은 응답을 바탕으로 확인이 필요한 부분을 살펴볼 수 있습니다.';
  if (score <= 75) return '이 영역의 응답을 바탕으로 실제 적용 상황을 점검해 볼 수 있습니다.';
  if (score <= 90) return '이 영역의 응답 점수는 높은 편이나 실제 상황을 별도로 확인해야 합니다.';
  return '이 영역의 응답 점수는 높지만 사업 성과나 검증 완료를 뜻하지는 않습니다.';
}
