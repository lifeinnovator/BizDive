// Local consultation context only. Neither the 7D classification nor a storage payload.
import type { Intake, IntakeForm } from './business-intake';
import type { PreliminaryContext } from './preliminary-selection';

export const industries = ['소프트웨어·디지털', '제조·가공', '유통·판매', '음식·숙박·생활서비스', '전문·사업서비스', '교육·콘텐츠·지식재산', '건설·시공·설비', '농림수산·원물 생산', '기타 직접 입력', '미정'];
export const revenueTypes = ['제품 판매', '건별 서비스', '구독·기간 계약', '프로젝트 수주', '중개 수수료', '라이선스·사용료', '기타 직접 입력', '미정'];
export const labels = {
  topic: '상담 주제', age: '회사 업력', sector: '회사 주요 산업', industry: '업종',
  scope: '상담할 사업', activity: '대상 사업의 산업', other: '기타 활동',
  businessModel: '제품·서비스와 수익 모델', phase: '사업 단계', buyer: '거래 상대',
  customers: '주요 고객', revenue: '수익 방식', customRevenue: '기타 수익 방식',
};
export type Field = keyof typeof labels;
type Facts = Partial<Record<Field, string>>;
export type ProfileForm = IntakeForm & Facts;
export type ProfileSnapshot = Readonly<{ sequence: number; facts: Readonly<Facts>; metrics?: Intake; preliminary?: PreliminaryContext }>;

export function separateBusiness(scope?: string) {
  return scope === '다른 기존 사업' || scope === '준비 중인 신사업';
}

export function changeScope(form: ProfileForm, scope: string, blank: IntakeForm): ProfileForm {
  // Never carry customer, product, activity or counts into another business.
  return { ...blank, age: form.age, sector: form.sector, industry: form.industry, topic: form.topic, scope };
}

export function snapshotOf(source: Facts, sequence: number, metrics?: Intake, omit: Field[] = []): ProfileSnapshot {
  const facts: Facts = {};
  for (const field of Object.keys(labels) as Field[]) {
    if (!omit.includes(field) && source[field]?.trim()) facts[field] = source[field];
  }
  return Object.freeze({ sequence, facts: Object.freeze(facts), metrics });
}

export function guidance({ topic, scope, sector, activity, phase, buyer, revenue }: Facts) {
  if (!topic) return null;
  const industry = activity || (scope === '주력사업' ? sector : undefined);
  const enterprise = buyer === '기업·단체';
  const first = topic === '첫 고객';
  if (!phase || phase === '기타·미확인') return {
    question: '이번 사업에서 고객의 어떤 행동까지 확인하셨습니까?',
    action: '최근 사례 한 건에서 관심 표현, 시범 사용, 대금 지급 중 실제로 확인한 단계부터 구분해 주세요.',
  };
  if (phase === '문제·수요 탐색') {
    if (industry === '교육·콘텐츠·지식재산' && buyer === '개인') return {
      question: '잠재 고객은 비슷한 콘텐츠나 서비스를 어떤 목적으로 이용하고 있습니까?',
      action: '최근 이용 사례를 한 가지 듣고 기존 대안에서 아쉬웠던 점과 비용을 지불한 이유를 구분해 주세요.',
    };
    return {
      question: enterprise ? '고객사에서 이 문제를 겪는 부서와 예산을 결정하는 부서는 각각 어디입니까?' : '잠재 고객은 최근 같은 문제를 어떻게 해결했습니까?',
      action: '최근에 문제를 겪은 고객 한 명에게 기존 대안의 불편과 교체를 고려할 조건을 확인해 주세요.',
    };
  }
  if (revenue?.includes(' · ')) return {
    question: '이번에 고객의 구매 결정을 확인할 수익 방식은 무엇입니까?',
    action: '선택한 방식별로 고객이 지불하는 시점과 대가를 구분하고, 우선 검토할 방식 하나로 범위를 좁혀 주세요.',
  };
  if (buyer === '공공기관') return {
    question: '수요 부서와 계약 담당 부서가 각각 확인해야 할 조건은 무엇입니까?',
    action: '수요 부서의 도입 요건과 계약 부서의 구매 절차를 구분하고, 다음 협의에 필요한 근거를 확인해 주세요.',
  };
  if (phase === '시제품·시범 운영') {
    if (enterprise && revenue === '구독·기간 계약') return {
      question: '시범 사용 기업에서 유료 도입을 결정할 담당자와 평가 기준을 확인하셨습니까?',
      action: '구매 결정자와 시범 운영의 성과 기준을 합의하고, 그 결과를 검토할 날짜와 유료 구독 조건을 제안해 주세요.',
    };
    if (industry === '교육·콘텐츠·지식재산' && buyer === '개인') return {
      question: '시범 이용자가 유료 이용 범위나 가격을 문의했습니까?',
      action: '유료로 제공할 내용과 이용 조건을 제시하고 단순 문의와 실제 구매 신청을 구분해 주세요.',
    };
    return {
      question: enterprise ? '시범 운영 결과를 바탕으로 누가 유료 전환을 결정합니까?' : '시범 사용 후 어떤 조건에서 비용을 지불할 의향을 보였습니까?',
      action: '시범 참여자에게 유료 제공 범위와 기간을 제안하고, 관심 표현과 실제 결제 여부를 구분해 주세요.',
    };
  }
  if (first && phase === '반복 거래·지속 운영') return {
    question: '새로 확보하려는 고객은 현재 거래 중인 고객과 어떤 점이 다릅니까?',
    action: '새 고객군 한 곳을 정하고 기존 제안에서 바꿔야 할 구매 조건을 직접 확인해 주세요.',
  };
  if (phase === '첫 유료 거래') {
    if (enterprise) return {
      question: '첫 거래를 승인한 담당자에게 가장 중요했던 구매 조건은 무엇입니까?',
      action: '첫 거래의 제안과 최종 계약 조건을 대조하고, 비슷한 고객사에 다시 제시할 조건을 하나 정해 주세요.',
    };
    return {
      question: '첫 구매를 결정할 때 기존 대안보다 중요했던 점은 무엇입니까?',
      action: '첫 구매 고객에게 결정 계기를 확인하고, 다음 고객에게 제안할 때 그 조건을 먼저 설명해 보세요.',
    };
  }
  if (revenue === '구독·기간 계약') {
    if (enterprise && industry === '전문·사업서비스') return {
      question: '갱신 전에 고객사와 합의한 성과를 어떻게 확인하고 있습니까?',
      action: '계약 목표별로 달성한 성과와 남은 과제를 정리해 갱신 협의 때 공유해 주세요.',
    };
    return {
      question: '첫 계약 이후 갱신 시점에 실제로 계약을 유지한 고객의 비중은 어떻게 달라졌습니까?',
      action: '같은 시기에 계약한 고객끼리 묶어 갱신 대상과 실제 갱신 건수를 비교해 주세요.',
    };
  }
  if (revenue === '프로젝트 수주') return {
    question: '계약 후 추가된 작업은 다음 견적에 어떻게 반영합니까?',
    action: '최근 프로젝트의 최초 범위와 추가 요청을 나눠 보고 변경 승인과 비용 협의 시점을 정해 주세요.',
  };
  if (enterprise && revenue === '제품 판매') return {
    question: '기존 거래처의 추가 주문과 신규 거래처 확보 중 어디에서 어려움이 있습니까?',
    action: industry === '제조·가공' ? '기존 납품처의 교체·추가 수요와 신규 견적의 계약 전환을 구분해 다음 영업 대상을 정해 주세요.'
      : '기존 거래처의 재주문 간격과 신규 거래처의 첫 발주 조건을 나누어 확인해 주세요.',
  };
  if (industry === '음식·숙박·생활서비스' && buyer === '개인' && revenue === '건별 서비스') return {
    question: '첫 이용 후 다시 방문하는 시점과 계기는 무엇입니까?',
    action: '재방문 고객에게 계기를 확인하고 이용 주기에 맞춰 다음 방문을 안내해 보세요.',
  };
  return {
    question: '신규 고객 확보와 기존 고객의 재구매 중 어느 쪽이 우선입니까?',
    action: '최근 거래를 첫 구매와 재구매로 나눈 뒤 우선 개선할 쪽에서 거래가 보류된 이유를 확인해 주세요.',
  };
}
