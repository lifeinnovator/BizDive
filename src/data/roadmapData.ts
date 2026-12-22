import { DIMENSIONS, dimensionCheck, scoreLead } from '../utils/diagnosisInterpretation';

// Display metadata only. The diagnostic scoring policy and stored records are unchanged.
export const ROADMAP_INDUSTRIES: Record<string, { keywords: string[]; focus: string }> = {
  'IT/SW/SaaS': { keywords: ['핵심 기능', '사용 반응'], focus: '디지털 제품과 서비스' },
  '제조/하드웨어': { keywords: ['생산 가능성', '납기 조건'], focus: '제품 생산과 공급' },
  '로컬/서비스/F&B': { keywords: ['서비스 제공', '고객 반응'], focus: '현장 서비스 제공' },
  '콘텐츠/IP/지식': { keywords: ['콘텐츠 이용', '고객 반응'], focus: '콘텐츠와 지식 서비스' },
};
export const ROADMAP_STAGES: Record<string, { tone: string; coreTask: string }> = {
  '예비창업': { tone: '응답 결과를 사업 가설과 함께 살펴보세요.', coreTask: '고객 문제와 사업 가설 확인' },
  '초기창업': { tone: '응답 결과를 초기 거래 조건과 함께 살펴보세요.', coreTask: '초기 고객과 거래 조건 확인' },
  '도약/벤처': { tone: '응답 결과를 반복할 실행 과정과 함께 살펴보세요.', coreTask: '반복 가능한 실행 과정 확인' },
  '중소/중견': { tone: '응답 결과를 현재 사업의 개선 과제와 함께 살펴보세요.', coreTask: '현재 사업의 개선 후보 확인' },
};

// Overlapping endpoints let existing inclusive .find callers cover decimals.
const bands = [
  { min: 0, max: 40, sample: 20 }, { min: 40, max: 60, sample: 50 },
  { min: 60, max: 75, sample: 70 }, { min: 75, max: 90, sample: 80 },
  { min: 90, max: 100, sample: 95 },
];
export const ROADMAP_PRESCRIPTIONS: Record<string, { min: number; max: number; advice: string }[]> = Object.fromEntries(
  DIMENSIONS.map(key => [key, bands.map(({ min, max, sample }) => ({
    min, max, advice: `${scoreLead(sample)} ${dimensionCheck(key)}`,
  }))]),
);

export const ROADMAP_SCORE_LEVELS = [
  { min: 90, max: 1000, level: 'S', description: '응답 점수 90점 이상' },
  { min: 80, max: 90, level: 'A', description: '응답 점수 80점 이상' },
  { min: 70, max: 80, level: 'B', description: '응답 점수 70점 이상' },
  { min: 60, max: 70, level: 'C', description: '응답 점수 60점 이상' },
  { min: 0, max: 60, level: 'D', description: '응답 점수 60점 미만' },
];
