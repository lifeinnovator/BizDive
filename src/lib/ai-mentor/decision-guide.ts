import { SERVICES, type Field, type Service } from './draft';

// Editorial paths only. The saved context always comes from the existing service.
export type Decision = {
  group: string; topic: string; question: string; inputs: string; method: string;
  output: string; choices: Record<string, string>; keywords?: string;
};

export const decisions: Record<Field, Decision[]> = {
  consulting: [
    { group: '성장 전략', topic: '경영전략·신사업', question: '기존 시장 확대와 신사업 투자의 우선순위를 비교해 주세요.',
      inputs: '기존 실적, 목표, 가용 자금과 인력', method: '가치사슬·SWOT 대조', output: '현상 유지를 포함한 대안별 자원 배분표', choices: { strategy: '전략 선택', viability: '수익 가정 검토' } },
    { group: '성장 전략', topic: '시장·경쟁 조사', question: '우선 진입할 고객군과 선정 근거를 검토해 주세요.',
      inputs: '지역·기간별 통계 출처, 경쟁 견적, 인터뷰', method: '시장 세분화, 수요 추정, 5 Forces', output: '제공 자료로 추정한 시장 범위와 추가 조사 계획. 자동 검색 제외', choices: { market: '고객과 경쟁 대안 비교' }, keywords: '시장조사 경쟁사' },
    { group: '성장 전략', topic: '상품·서비스 기획', question: '다음 제품에서 먼저 해결해야 할 고객 불편을 분석해 주세요.',
      inputs: '사용 기록, 이탈·환불 사유, 개발 제약', method: '고객 과업 분석, 가치제안 검증', output: '구매에 영향을 줄 문제와 우선 검증할 기능 가설. 제품 사양 작성 제외', choices: { market: '고객 불편 검토', strategy: '제품군 선택' }, keywords: '상품기획 제품기획' },
    { group: '판매와 수익', topic: '마케팅·브랜드', question: '광고 예산 확대와 제안 문구 개선 중 어느 쪽이 우선인지 검토해 주세요.',
      inputs: '채널별 비용·문의·구매, 광고 문구', method: 'STP, 채널별 전환 분석', output: '고객군별 메시지 실험과 구매 전환 지표', choices: { sales: '유입과 구매 비교', market: '우선 고객 선정' } },
    { group: '판매와 수익', topic: '영업·고객관리', question: '견적 건수는 늘었지만 계약 건수가 정체된 원인을 분석해 주세요.',
      inputs: '같은 기간 추적한 고객군별 문의·견적·계약 건수, 보류 사유', method: '단계별 전환율과 거래 기간 비교', output: '계약이 막힌 단계와 원인 후보, 다음 영업 실험', choices: { sales: '계약 전환 검토' }, keywords: '계약 정체 재구매' },
    { group: '판매와 수익', topic: '재무·수익성', question: '매출 증가에도 현금이 부족한 원인을 분석해 주세요.',
      inputs: '단가, 원가, 고정비, 재고, 수금·지급일', method: '공헌이익과 현금흐름 대조', output: '손익과 현금 부족 시점을 구분한 개선안', choices: { revenue: '실적 분석', viability: '자금 변동 검토' } },
    { group: '확장과 운영', topic: '투자·자금조달·IR', question: '필요한 자금 규모와 IR 핵심 주장을 뒷받침할 근거를 검토해 주세요.',
      inputs: '자금 용도·일정, 보유 현금, IR 초안, 실적 증빙', method: '소요 자금 역산, 주장과 증빙 대조', output: '조달 대안 또는 장표별 근거와 투자자 예상 질문', choices: { viability: '필요 자금 검토', strategy: '조달 대안 비교', ir: 'IR 문서 검토' }, keywords: '투자유치 투자자' },
    { group: '확장과 운영', topic: '조직·인사', question: '인력 충원과 승인 권한 조정 중 어느 쪽이 우선인지 검토해 주세요.',
      inputs: '역할, 권한, 대기 사례와 업무량', method: '역할·책임표(RACI), 업무량 분석', output: '배치 대안과 인수인계 실험. 개인 적합성 판정 제외', choices: { operations: '역할·권한 검토' } },
    { group: '확장과 운영', topic: '운영·생산성', question: '주문 증가 시 납기 지연이 예상되는 공정을 분석해 주세요.',
      inputs: '공정별 시간·처리량·불량·재작업 기록', method: '프로세스 맵과 병목 분석', output: '지연 구간과 개선 전후 품질·비용·납기 비교안', choices: { operations: '공정 개선' } },
  ],
  mentoring: [
    { group: '예비 창업', topic: '기회 선택·창업 준비', question: '현재 자원으로 먼저 검증할 사업 아이디어를 선정해 주세요.',
      inputs: '경험, 고객 접점, 가용 시간과 비용', method: '기회비용과 대안 비교', output: '우선 검증할 아이디어와 중단 조건', choices: { idea: '아이디어 점검', startup: '시작 시점 선택' } },
    { group: '예비 창업', topic: '고객 문제 검증', question: '긍정적인 고객 반응이 실제 구매 수요로 이어지는지 확인할 방법을 제안해 주세요.',
      inputs: '최근 불편 사례, 현재 대안과 지출, 인터뷰 대상', method: '문제 인터뷰와 Lean Canvas', output: '반례를 찾을 질문과 관찰할 구매 행동', choices: { lean: '고객 가설 검증' } },
    { group: '예비 창업', topic: '사업모델·가격', question: '실제 비용 부담자와 지불 의향 금액을 확인할 방법을 제안해 주세요.',
      inputs: '이용자·결제자, 대체 비용, 제공 원가', method: 'BMC, 가격 가설 검증', output: '고객별 수익 구조와 가격 시험 조건', choices: { bmc: '사업모델 설계' } },
    { group: '초기 창업', topic: '최소 제품·서비스 검증', question: '제품 개발 전에 최소 비용으로 검증할 가설과 방법을 제안해 주세요.',
      inputs: '핵심 과업, 시제품, 일정·비용 제한', method: '최소 제품 실험 설계', output: '검증할 기능과 관찰 지표. 제작·자동화 제외', choices: { lean: '가설과 실험 연결', idea: '해결 방식 점검' }, keywords: 'MVP' },
    { group: '초기 창업', topic: '첫 고객·판로', question: '첫 유료 고객에게 제시할 조건을 검토해 주세요.',
      inputs: '고객 후보, 구매 결정자, 제안 가격과 기간, 거절·결제 기록', method: '고객 여정과 유료 제안 실험', output: '우선 접촉할 고객과 제안 문안, 동의·입금·재사용을 구분한 검증 조건', choices: { startup: '첫 유료 제안 설계', sales: '계약 전환 분석' } },
    { group: '초기 창업', topic: '실행팀·초기자금', question: '다음 검증 단계까지 혼자 진행할 수 있는지 검토해 주세요.',
      inputs: '역할별 시간과 비용, 가용 현금, 출시 일정', method: '직접 수행·외주 비교, 월별 자금표', output: '최소 인력과 자금 소요, 일정 지연 대응안', choices: { startup: '역할 배분', viability: '자금 여력 검토' } },
    { group: '사업화', topic: '사업계획·지원사업', question: '사업계획서에서 근거를 보완해야 할 주장을 검토해 주세요.',
      inputs: '계획서 초안, 실적 증빙, 해당 연도 공고와 평가기준', method: '주장·근거 대조, 공고 요건 확인', output: '본문의 모순과 누락 증빙, 수정 우선순위. 공고가 없으면 일반 검토', choices: { plan: '사업계획서 검토', grant: '지원신청서 검토' } },
    { group: '사업화', topic: '투자 준비·성장 전환', question: 'IR 자료에서 협의 중인 고객과 계약 실적을 구분하는 방법을 제안해 주세요.',
      inputs: 'IR 초안, 협의·계약·가동·수금 기록, 시장 규모의 출처와 단위', method: '장표별 주장·근거 대조, 단위경제성 분석', output: '실적과 목표의 구분, 투자자 질문과 보완할 증빙', choices: { ir: 'IR 문서 검토', startup: '성장 시점 검토' } },
  ],
};

export function matchesDecision(item: Decision, query: string) {
  const compact = (s: string) => s.toLowerCase().replace(/[\s·]/g, '');
  return compact([item.group, item.topic, item.question, item.keywords, item.inputs, item.method, item.output, ...Object.values(item.choices)].join(' ')).includes(compact(query));
}

export function choicesFor(item: Decision) {
  return Object.entries(item.choices).map(([id, label]) => {
    const service = SERVICES.find(s => s.id === id);
    if (!service) throw Error('상담 업무 연결을 확인해 주세요.');
    return { label, service };
  });
}

export const fieldName: Record<Field, string> = { consulting: '경영컨설팅', mentoring: '창업멘토링' };
export function purposeName(service: Service) {
  if (service.id === 'ir') return 'IR 자료 검토';
  if (service.field === 'mentoring' && service.purpose === 'consult') return '창업 상담';
  return null;
}
