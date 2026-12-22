import { DIMENSIONS, DIMENSION_NAMES, assessDimensions, dimensionCheck, interpretationContext, scoreLead } from '../utils/diagnosisInterpretation';

export const DIMENSION_KR: Record<string, string> = { ...DIMENSION_NAMES };
export const ITEMIZED_DIMENSION_KR: Record<string, string> = { ...DIMENSION_NAMES };

// Keep the existing low/mid/high interface used by the diagnosis components.
export const FEEDBACK_DB: Record<string, { low: string; mid: string; high: string }> = Object.fromEntries(
  DIMENSIONS.map(key => [key, {
    low: `${scoreLead(20)} ${dimensionCheck(key)}`,
    mid: `${scoreLead(50)} ${dimensionCheck(key)}`,
    high: `${scoreLead(80)} ${dimensionCheck(key)}`,
  }]),
);

export const getGradeInfo = (score: number, dimensionScores?: Record<string, number>, stageKey = '', industryKey = '') => {
  // Keep the previous grade thresholds, including existing historical totals.
  const available = typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 1000;
  const grade = !available ? null : score >= 90 ? 'S' : score >= 80 ? 'A' : score >= 70 ? 'B' : score >= 60 ? 'C' : 'D';
  const names: Record<string, string> = { S: 'S 등급', A: 'A 등급', B: 'B 등급', C: 'C 등급', D: 'D 등급' };
  const result = assessDimensions(dimensionScores);
  const context = interpretationContext(industryKey, stageKey);
  const namesOf = (keys: typeof DIMENSIONS[number][]) => keys.map(key => DIMENSION_NAMES[key]).join(', ');
  let observation = '영역별 점수가 모두 확인되지 않아 우선순위 비교를 보류합니다.';
  if (result.complete && result.tied) observation = `일곱 영역의 응답 점수가 ${result.entries[0].score}점으로 같아 특정 영역을 상대적으로 낮거나 높다고 구분하지 않습니다.`;
  else if (result.complete) {
    const low = result.entries.find(entry => entry.key === result.lowest[0])!.score;
    const high = result.entries.find(entry => entry.key === result.highest[0])!.score;
    observation = `응답 점수상 상대적으로 낮은 영역은 ${namesOf(result.lowest)} (${low}점), 높은 영역은 ${namesOf(result.highest)} (${high}점)입니다.${result.lowest.length > 1 || result.highest.length > 1 ? ' 동점 영역은 함께 표시했습니다.' : ''}`;
  }
  return {
    stageName: grade ? names[grade] : '등급 확인 불가',
    shortDesc: grade ? '진단 응답의 점수 구간' : '점수 확인 필요',
    diagnosis: `${available ? '진단 응답을 바탕으로 분석했습니다.' : '총점을 확인할 수 없어 등급 해석을 보류합니다.'} ${observation} 자가진단 점수만으로 매출이나 사업 성과를 확정할 수 없습니다.`,
    suggestion: result.complete && !result.tied
      ? `${namesOf(result.lowest)} 영역부터 확인할 수 있습니다. ${context.action}`
      : context.action,
    terms: [] as string[],
  };
};

export const STAGE_LABELS: Record<string, string> = {
  P: '예비창업', E: '초기창업', V: '도약/벤처', M: '중소/중견',
};
export const INDUSTRY_LABELS: Record<string, string> = {
  I: 'IT/SW/SaaS', H: '제조/하드웨어', L: '로컬/서비스/F&B', CT: '콘텐츠/IP/지식',
};

// Existing weighting constants are preserved for historical and institutional use.
export const STAGE_UNIT_SCORES: Record<string, Record<string, number>> = {
  P: { D1: 2.0, D2: 2.5, D3: 1.5, D4: 1.0, D5: 1.0, D6: 1.0, D7: 1.0 },
  E: { D1: 1.5, D2: 1.5, D3: 2.5, D4: 1.5, D5: 1.0, D6: 1.0, D7: 1.5 },
  V: { D1: 1.0, D2: 1.0, D3: 1.5, D4: 2.0, D5: 1.5, D6: 1.5, D7: 2.5 },
  M: { D1: 1.0, D2: 1.0, D3: 1.0, D4: 1.5, D5: 2.5, D6: 2.0, D7: 1.0 },
};
export const STAGE_MAX_SCORES: Record<string, Record<string, number>> = {
  P: { D1: 20.0, D2: 25.0, D3: 15.0, D4: 10.0, D5: 10.0, D6: 10.0, D7: 10.0 },
  E: { D1: 15.0, D2: 15.0, D3: 25.0, D4: 15.0, D5: 10.0, D6: 10.0, D7: 15.0 },
  V: { D1: 10.0, D2: 10.0, D3: 15.0, D4: 20.0, D5: 15.0, D6: 15.0, D7: 25.0 },
  M: { D1: 10.0, D2: 10.0, D3: 10.0, D4: 15.0, D5: 25.0, D6: 20.0, D7: 10.0 },
};
