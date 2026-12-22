// Typed subset of business-intake-core.cjs v1 for the tab, never an AP04 payload.
export const stages = { P: '예비창업', E: '초기창업 (3년 이내)', V: '도약/벤처 (7년 이내)', M: '중소/중견 (8년 이상)' };
export const states = { unanswered: '미입력', provided: '두 달 실적 입력', unknown: '모름', not_applicable: '해당 없음' };
export type IntakeForm = {
  industry: string; stage: '' | keyof typeof stages; customers: string; businessModel: string;
  dataState: keyof typeof states; sameCohort: boolean;
  previousMonth: string; currentMonth: string;
  previousInquiries: string; previousContracts: string; currentInquiries: string; currentContracts: string;
};
export const emptyIntake: IntakeForm = {
  industry: '', stage: '', customers: '', businessModel: '', dataState: 'unanswered', sameCohort: false,
  previousMonth: '', currentMonth: '', previousInquiries: '', previousContracts: '', currentInquiries: '', currentContracts: '',
};

function period(month: string, inquiries: string, contracts: string) {
  if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('두 달을 연도와 월로 입력하세요.');
  function count(raw: string) {
    if (raw === '') return null;
    if (!/^\d+$/.test(raw) || Number(raw) > 1e9) throw Error('건수는 0부터 10억까지 정수로 입력하세요.');
    return Number(raw);
  }
  return Object.freeze({ month, inquiries: count(inquiries), contracts: count(contracts) });
}

export function captureIntake(form: IntakeForm, sequence: number) {
  const { industry, customers, businessModel, stage, dataState } = form;
  const profile = Object.freeze({ industry: industry.trim().slice(0, 80), customers: customers.trim().slice(0, 200),
    businessModel: businessModel.trim().slice(0, 200), stage });
  if (dataState === 'unanswered' && !Object.values(profile).some(Boolean)) throw Error('사업 정보나 실적 상태를 선택하세요.');
  const readings = dataState === 'provided' ? Object.freeze([
    period(form.previousMonth, form.previousInquiries, form.previousContracts),
    period(form.currentMonth, form.currentInquiries, form.currentContracts),
  ]) : null;
  if (readings && readings[0].month >= readings[1].month) throw Error('비교 월은 기준 월보다 뒤여야 합니다.');
  return Object.freeze({ schemaVersion: 'bd-business-intake-v1', sequence, capturedAt: new Date().toISOString(),
    provenance: 'respondent_statement', scope: 'personal_intake', verified: false, legacyDiagnosis: null,
    profile, dataState, readings, sameCohort: !!readings && form.sameCohort === true });
}
export type Intake = ReturnType<typeof captureIntake>;

export function analyzeIntake({ readings, dataState, sameCohort }: Intake) {
  if (!readings) return { reason: '문의·계약 실적: ' + states[dataState],
    question: dataState === 'not_applicable' ? '구매를 확인할 수 있는 다른 지표는 무엇인가요?' : '월별 문의와 계약을 어떤 기록에서 확인할 수 있나요?' };
  const [a, b] = readings;
  if (a.inquiries === null || b.inquiries === null || a.contracts === null || b.contracts === null)
    return { reason: '건수 미입력', question: '빈칸은 기록이 없는 건가요, 실제 0건인가요?' };
  if (a.contracts > a.inquiries || b.contracts > b.inquiries)
    return { reason: '계약이 문의보다 많습니다.', question: '다른 달에 문의한 고객이나 중복 계약을 포함했나요?' };
  if (!a.inquiries || !b.inquiries)
    return { reason: '문의 0건인 달은 전환율을 계산할 수 없습니다.', question: '문의 기록이 남은 두 달을 확인할 수 있나요?' };
  if (!sameCohort) return { reason: '집계 기준 미확인', question: '각 달의 문의 고객만 같은 기간 추적했나요?' };
  const rates = [a.contracts / a.inquiries * 100, b.contracts / b.inquiries * 100];
  let points = rates[1] - rates[0];
  if (points === 0) {
    // Close fractions can round to the same double. Subtract before converting back.
    const cross = BigInt(b.contracts) * BigInt(a.inquiries) - BigInt(a.contracts) * BigInt(b.inquiries);
    points = Number(cross) * 100 / (a.inquiries * b.inquiries);
  }
  return { rates, inquiries: b.inquiries - a.inquiries, contracts: b.contracts - a.contracts,
    points, question: '두 달의 유입 경로별 문의 비중과 계약 보류 사유는 어떻게 달랐나요?' };
}

export function displayRate(value: number, delta = false) {
  const unit = delta ? '%p' : '%', magnitude = Math.abs(value);
  const sign = value < 0 ? '-' : delta && value ? '+' : '';
  if (magnitude > 0 && magnitude < 0.05) return delta ? '0.1%p 미만 ' + (value < 0 ? '하락' : '상승') : '0.1% 미만';
  if (magnitude < 100 && magnitude >= 99.95) return delta ? '99.9%p 초과 ' + (value < 0 ? '하락' : '상승') : '99.9% 초과';
  return sign + magnitude.toLocaleString('ko', { maximumFractionDigits: 1 }) + unit;
}
