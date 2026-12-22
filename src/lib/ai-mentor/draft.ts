// Local composition only. These checks do not authorize storage or model execution.
export type Purpose = 'consult' | 'plan' | 'viability';
export type Field = 'consulting' | 'mentoring';
export type Material = Readonly<{ id: string; title: string; text: string }>;
export type Criteria = Readonly<{ title: string; source: string; text: string }>;
export type Draft = Readonly<{ request: string; purpose: Purpose; serviceId: string | null; materials: readonly Material[]; criteria: Criteria | null }>;
export type SavedSource = Readonly<{ manifestId: string; version: number; sourceVersionIds: readonly string[] }>;
export type Revision = Draft & Readonly<{ sequence: number; saved?: SavedSource; tabIntake?: import('./business-intake').Intake | import('./consultation-profile').ProfileSnapshot }>;
export type Service = Readonly<{ id: string; field: Field; purpose: Purpose; title: string; description: string; inputs: string; output: string; methods: string }>;

export const SERVICES: readonly Service[] = [
  {
    "id": "diagnosis",
    "field": "consulting",
    "purpose": "consult",
    "title": "경영문제 분석",
    "description": "증상과 원인을 구분하고 우선 해결할 문제를 정리합니다.",
    "inputs": "문제 상황, 목표, 최근 변화와 관련 기록",
    "output": "쟁점 구조, 원인 가설, 추가 확인 사항",
    "methods": "MECE 원칙, 이슈 트리, 가설 검증"
  },
  {
    "id": "revenue",
    "field": "consulting",
    "purpose": "viability",
    "title": "매출·수익성 분석",
    "description": "매출은 늘지만 이익이 줄어드는 원인을 검토합니다.",
    "inputs": "기간별 매출, 상품·고객 구분, 원가와 비용",
    "output": "손익 변동 요인, 수익 구조와 개선 대안",
    "methods": "매출·비용 분해, 단위경제성, 손익·현금 구분"
  },
  {
    "id": "market",
    "field": "consulting",
    "purpose": "consult",
    "title": "고객·시장 분석",
    "description": "고객의 선택 기준과 경쟁 대안을 검토합니다.",
    "inputs": "고객군, 구매·이탈 사례, 경쟁·시장 자료",
    "output": "우선 고객, 차별성 가설, 검증할 사항",
    "methods": "3C, PEST, 5 Forces 중 선택"
  },
  {
    "id": "strategy",
    "field": "consulting",
    "purpose": "consult",
    "title": "경영전략 수립",
    "description": "사업의 목표와 역량을 대조해 실행 우선순위를 정리합니다.",
    "inputs": "사업 목표, 보유 역량, 시장 변화와 제약",
    "output": "전략 대안, 선택 조건, 실행 우선순위",
    "methods": "SWOT, 가치사슬, 핵심 성공요인 중 선택"
  },
  {
    "id": "operations",
    "field": "consulting",
    "purpose": "consult",
    "title": "조직·운영 개선",
    "description": "역할과 업무 흐름에서 병목과 책임 공백을 검토합니다.",
    "inputs": "업무 흐름, 역할·권한, 문제 사례와 처리량",
    "output": "병목 가설, 역할 조정과 개선 대안",
    "methods": "프로세스 분석, 7S, PPT 중 선택"
  },
  {
    "id": "viability",
    "field": "consulting",
    "purpose": "viability",
    "title": "사업성 검토",
    "description": "고객 수요와 수익·자금·실행 조건을 함께 검토합니다.",
    "inputs": "사업 개요, 고객 근거, 매출·비용·현금 가정",
    "output": "타당성 조건, 주요 위험, 추가 검증 계획",
    "methods": "가정 구조화, 시나리오·민감도 분석"
  },
  {
    "id": "sales",
    "field": "consulting",
    "purpose": "consult",
    "title": "영업·마케팅 개선",
    "description": "고객 확보와 구매 전환이 막히는 지점을 검토합니다.",
    "inputs": "유입·문의·계약 현황, 고객 구성과 보류 사유",
    "output": "단계별 병목, 원인 가설과 개선 실험",
    "methods": "고객 여정, 전환 단계 분해, 4P·4C 중 선택"
  },
  {
    "id": "idea",
    "field": "mentoring",
    "purpose": "consult",
    "title": "사업 아이디어 검토",
    "description": "고객의 문제와 해결 제안이 연결되는지 검토합니다.",
    "inputs": "대상 고객, 문제 사례, 아이디어와 기존 대안",
    "output": "핵심 가정, 차별성, 먼저 확인할 질문",
    "methods": "문제·해결 적합성, 고객 인터뷰"
  },
  {
    "id": "plan",
    "field": "mentoring",
    "purpose": "plan",
    "title": "창업 사업계획서 검토",
    "description": "고객 문제부터 수익·실행 계획까지 논리와 근거를 점검합니다.",
    "inputs": "사업계획서, 작성 목적, 실적과 근거 자료",
    "output": "강점, 보완 사항과 수정 우선순위",
    "methods": "주장·근거 대조, 사업 모델 일관성 검토"
  },
  {
    "id": "grant",
    "field": "mentoring",
    "purpose": "plan",
    "title": "지원신청 사업계획서 검토",
    "description": "공고와 평가기준에 맞춰 신청서의 보완 사항을 검토합니다.",
    "inputs": "신청서, 사업 공고·연도와 공식 평가기준",
    "output": "기준별 보완 사항. 기준이 없으면 일반 검토",
    "methods": "공식 기준·원문 대조, 누락·일관성 검토"
  },
  {
    "id": "swot",
    "field": "mentoring",
    "purpose": "consult",
    "title": "SWOT 분석",
    "description": "내부 역량과 외부 환경을 구분해 대응 방향을 검토합니다.",
    "inputs": "사업 목표, 역량의 근거, 시장 기회와 위협",
    "output": "근거 있는 SWOT, 대응 대안과 우선순위",
    "methods": "SWOT, TOWS 관점의 대안 연결"
  },
  {
    "id": "bmc",
    "field": "mentoring",
    "purpose": "consult",
    "title": "비즈니스 모델 설계",
    "description": "고객가치·전달·수익 구조를 BMC로 연결해 검토합니다.",
    "inputs": "고객, 가치 제안, 채널·활동·파트너, 수익·비용",
    "output": "BMC 구성 초안, 항목 간 모순과 확인할 가정",
    "methods": "Business Model Canvas (BMC)"
  },
  {
    "id": "lean",
    "field": "mentoring",
    "purpose": "consult",
    "title": "고객·문제 검증",
    "description": "Lean Canvas로 초기 사업의 위험 가정과 검증 순서를 정리합니다.",
    "inputs": "고객 문제, 해결 제안, 기존 대안과 검증 기록",
    "output": "Lean Canvas 구성 초안, 위험 가정과 검증 계획",
    "methods": "Lean Canvas, 가설·실험 설계"
  },
  {
    "id": "ir",
    "field": "mentoring",
    "purpose": "plan",
    "title": "IR 자료 구성·검토",
    "description": "투자자에게 설명할 사업 논리와 근거를 점검합니다.",
    "inputs": "IR 초안·사업 개요, 대상 독자, 실적·시장·재무 근거",
    "output": "목차·핵심 메시지, 보완 의견과 부분 수정 제안",
    "methods": "투자자 관점의 주장·근거·서사 일관성 검토"
  },
  {
    "id": "startup",
    "field": "mentoring",
    "purpose": "consult",
    "title": "창업 의사결정 상담",
    "description": "창업 과정의 고민과 선택 조건을 함께 정리합니다.",
    "inputs": "현재 단계, 고민, 선택지와 시간·자원 제약",
    "output": "확인 질문, 대안의 차이와 다음 행동",
    "methods": "목표·제약 확인, 대안 비교, 실행·학습 점검"
  }
];

export const PURPOSES: Record<Purpose, string> = { consult: '경영문제 상담', plan: '사업계획서 검토', viability: '사업성 검토' };
export const LIMITS = { request: 4000, documents: 3, document: 40000, criteria: 10000, total: 60000, bytes: 262144 } as const;

export function validateDraft(draft: Draft): string | null {
  if (!draft.request.trim()) return '상담할 내용을 입력해 주세요.';
  if (draft.request.length > LIMITS.request) return '요청은 4,000자 이내로 입력해 주세요.';
  if (!Object.hasOwn(PURPOSES, draft.purpose)) return '상담 목적을 선택해 주세요.';
  if (draft.serviceId && !SERVICES.some(service => service.id === draft.serviceId && service.purpose === draft.purpose)) return '업무와 상담 목적을 다시 확인해 주세요.';
  if (draft.materials.length > LIMITS.documents) return '자료는 3개까지 추가할 수 있습니다.';
  if (draft.materials.some(material => !material.id || material.id.length > 80) || new Set(draft.materials.map(material => material.id)).size !== draft.materials.length) return '자료 식별 정보를 확인해 주세요.';
  if (draft.materials.some(material => !material.title.trim() || material.title.length > 120 || !material.text.trim())) return '자료 제목과 본문을 입력해 주세요.';
  if (draft.materials.some(material => material.text.length > LIMITS.document)) return '각 자료 본문은 40,000자 이내로 입력해 주세요.';
  if (draft.criteria && (!draft.criteria.title.trim() || draft.criteria.title.length > 120 || !draft.criteria.source.trim() || draft.criteria.source.length > 500 || !draft.criteria.text.trim())) return '검토 기준의 제목·출처·본문을 입력해 주세요.';
  if (draft.criteria && draft.criteria.text.length > LIMITS.criteria) return '검토 기준 본문은 10,000자 이내로 입력해 주세요.';
  if (draft.request.length + draft.materials.reduce((sum, material) => sum + material.text.length, 0) + (draft.criteria?.text.length ?? 0) > LIMITS.total) return '요청·자료·기준 본문은 합계 60,000자 이내로 입력해 주세요.';
  if (new TextEncoder().encode(JSON.stringify(draft)).length > LIMITS.bytes) return '입력한 자료의 전체 크기가 너무 큽니다. 내용을 나누어 주세요.';
  return null;
}

export function confirmRevision(draft: Draft, previous: readonly Revision[], saved?: SavedSource, tabIntake?: Revision['tabIntake']): readonly Revision[] {
  const error = validateDraft(draft);
  if (error) throw new Error(error);
  const last = previous.at(-1);
  const content = { request: draft.request, purpose: draft.purpose, serviceId: draft.serviceId, materials: draft.materials, criteria: draft.criteria };
  const attached = saved ? undefined : tabIntake;
  if (last && last.tabIntake === attached && (!saved || last.saved?.manifestId === saved.manifestId) && JSON.stringify({ request: last.request, purpose: last.purpose, serviceId: last.serviceId, materials: last.materials, criteria: last.criteria }) === JSON.stringify(content)) return previous;
  const revision: Revision = Object.freeze({ ...content, tabIntake: attached, materials: Object.freeze(draft.materials.map(material => Object.freeze({ ...material }))), criteria: draft.criteria ? Object.freeze({ ...draft.criteria }) : null, sequence: previous.length + 1,
    saved: saved && Object.freeze({ ...saved, sourceVersionIds: Object.freeze([...saved.sourceVersionIds]) }) });
  return Object.freeze([...previous, revision]);
}
