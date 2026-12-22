import { ROADMAP_PRESCRIPTIONS, ROADMAP_SCORE_LEVELS } from '../data/roadmapData';
import { DIMENSION_NAMES, assessDimensions, dimensionCheck, interpretationContext, validScore } from './diagnosisInterpretation';

export interface DiagnosisScores { D1: number; D2: number; D3: number; D4: number; D5: number; D6: number; D7: number }
export interface RoadmapResult {
  persona: { industry: string; stage: string; keywords: string[]; focus: string; tone: string; coreTask: string };
  strategyLevel: { level: string; description: string };
  actions: { priority: 1 | 2 | 3; type: 'bottleneck' | 'strategy' | 'strength'; title: string; description: string; dimension?: string; score?: number }[];
}

export const getPrescription = (dimensionKey: string, score: number) => {
  if (!validScore(score)) return '점수를 확인할 수 없어 해당 영역의 해석을 보류합니다.';
  return ROADMAP_PRESCRIPTIONS[dimensionKey]?.find(card => score >= card.min && score <= card.max)?.advice
    ?? '해당 영역의 점검 안내를 확인할 수 없습니다.';
};

export const generateGrowthRoadmap = (scores: DiagnosisScores, totalScore: number, industry: string, stage: string): RoadmapResult => {
  const persona = interpretationContext(industry, stage);
  const strategyLevel = typeof totalScore === 'number' && Number.isFinite(totalScore) && totalScore >= 0 && totalScore <= 1000
    ? ROADMAP_SCORE_LEVELS.find(level => totalScore >= level.min && totalScore <= level.max) ?? { level: '-', description: '점수 확인 필요' }
    : { level: '-', description: '점수 확인 필요' };
  const result = assessDimensions(scores);
  const labels = (keys: typeof result.lowest) => keys.map(key => DIMENSION_NAMES[key]).join(', ');
  const uniqueLow = result.complete && !result.tied && result.lowest.length === 1 ? result.lowest[0] : null;
  const uniqueHigh = result.complete && !result.tied && result.highest.length === 1 ? result.highest[0] : null;

  const first = !result.complete
    ? { title: '영역별 점수 확인', description: '일곱 영역 점수가 모두 확인되지 않아 우선순위 비교를 보류합니다. 누락된 점수를 확인해 주세요.' }
    : result.tied
      ? { title: '동일 점수 영역 함께 살펴보기', description: '일곱 영역의 점수가 같아 특정 영역을 우선 과제나 강점으로 구분하지 않습니다. 상담 목적에 맞는 한 영역을 선택해 살펴보세요.' }
      : { title: `상대적으로 낮은 응답 점수: ${labels(result.lowest)} (${scores[result.lowest[0]]}점)`,
        description: uniqueLow ? getPrescription(uniqueLow, scores[uniqueLow]) : '동점 영역을 함께 표시했습니다. 상담 목적에 맞는 한 영역을 선택하고 해당 점검 안내를 살펴보세요.' };
  const third = !result.complete
    ? { title: '추가 비교 보류', description: '점수가 확인된 뒤 전체 영역을 같은 기준으로 비교해 주세요.' }
    : result.tied
      ? { title: '비교 해석의 한계', description: '같은 점수가 실제 역량이나 성과가 동일하다는 뜻은 아닙니다. 관련 기록과 실제 상황을 함께 확인해 주세요.' }
      : { title: `상대적으로 높은 응답 점수: ${labels(result.highest)} (${scores[result.highest[0]]}점)`,
        description: uniqueHigh ? `${dimensionCheck(uniqueHigh)} 응답 점수만으로 실제 성과를 확정하지 않습니다.` : '동점 영역을 함께 표시했습니다. 높은 응답 점수만으로 실제 성과를 확정하지 않습니다.' };
  return { persona, strategyLevel, actions: [
    { priority: 1, type: 'bottleneck', ...first, ...(uniqueLow ? { dimension: DIMENSION_NAMES[uniqueLow], score: scores[uniqueLow] } : {}) },
    { priority: 2, type: 'strategy', title: '사업 조건에 맞는 확인', description: `${persona.action} 진단 응답만으로 실제 상황을 확정하지 않습니다.` },
    { priority: 3, type: 'strength', ...third, ...(uniqueHigh ? { dimension: DIMENSION_NAMES[uniqueHigh], score: scores[uniqueHigh] } : {}) },
  ] };
};
