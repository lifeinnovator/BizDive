import { guidance, industries, revenueTypes, separateBusiness, type ProfileSnapshot } from './consultation-profile';

export const choices = {
  topic: ['영업', '첫 고객'],
  phase: ['문제·수요 탐색', '시제품·시범 운영', '첫 유료 거래', '반복 거래·지속 운영'],
  buyer: ['개인', '기업·단체', '공공기관'],
  revenue: revenueTypes.slice(0, 6),
  sector: industries.slice(0, 8),
};
export type Key = keyof typeof choices;
export type Finding = {field: Key; value: string; evidence: string};
type Facts = Partial<Record<Key, string>>;
export type Input = {request: string; selected: Facts};
export type ReplayCase = {id:string; input:Input; digest:string};
export type Proposal = {
  action:string; reason:string; question:string; questionReason:string;
};
const keys = Object.keys(choices) as Key[];

// Restrict the preview to the two supported decisions, not every use of sales/startup.
const first = /첫\s*(?:유료\s*)?고객|첫\s*(?:유료\s*)?구매자/;
const sales = /영업|매출|계약\s*(?:정체|건수|전환|성사)|유료\s*(?:도입|전환)|재구매|재주문|판로|판매를 늘|고객\s*확보/;
const unrelated = /(?:\bIR\b|아이알|투자\s*유치|지원사업|계획서|장표|문장만|맞춤법|인력\s*배치|역할\s*배분|창업\s*시점|재무제표|세무|채용|업무\s*(?:분장|분담|배분)|조직\s*개편)/i;
const priorBusiness = /기존에|(?:기존|주력)\s*(?:사업|서비스|제품|사업부)/;
const newBusiness = /신사업|(?:신규|새로운|새)\s*(?:사업|서비스|제품)/;

export function prepareConsultation(request: string, linked?: ProfileSnapshot, serviceId: string | null = null, purpose = 'consult'): Input | null {
  if (purpose !== 'consult' || (serviceId && !['sales','startup'].includes(serviceId)) ||
      !request.trim() || request.length > 4000 || unrelated.test(request)) return null;
  const raw = linked?.facts;
  if (priorBusiness.test(request) && newBusiness.test(request)) {
    const parts = request.split(/[.!?;\n,]|지만\s+|반면\s+/);
    const current = parts.filter(part => !priorBusiness.test(part));
    if (!current.some(part=>newBusiness.test(part))) return null;
    request = current.join('. ').trim();
  }
  const topic = first.test(request) ? '첫 고객' : sales.test(request) ? '영업' : undefined;
  if (!topic && !(raw?.topic && /이 사업|고객|거래|판매|수요/.test(request))) return null;
  if (serviceId === 'startup' && (topic ?? raw?.topic) !== '첫 고객') return null;

  // A request about a different business must not inherit the company default.
  const separate = separateBusiness(raw?.scope);
  const different = (newBusiness.test(request) && raw?.scope !== '준비 중인 신사업')
    || (priorBusiness.test(request) && separate && !newBusiness.test(request));
  const selected: Facts = {};
  if (raw) {
    for (const key of keys) {
      if (different && key !== 'topic') continue;
      const value = key === 'sector' ? (separate ? raw.activity : raw.scope === '주력사업' ? raw.sector : '') : raw[key];
      if (value && choices[key].includes(value)) selected[key] = value;
    }
  }
  return {request, selected};
}

// Narrow local evidence vocabulary. Match against the full context before accepting a shorter quote.
const signals: Record<Key, [string, RegExp][]> = {
  topic: [['첫 고객', first], ['영업', sales]],
  phase: [
    ['시제품·시범 운영', /시범\s*(?:운영|사용|도입|서비스|이용)|파일럿|시제품\s*(?:검증|테스트)|베타\s*(?:운영|테스트)/],
    ['문제·수요 탐색', /아이디어\s*(?:단계|검증)|수요\s*(?:탐색|검증)|문제\s*탐색/],
    ['반복 거래·지속 운영', /반복\s*(?:거래|판매|주문)|지속\s*운영|정기적으로\s*(?:판매|납품)/],
    ['첫 유료 거래', /첫\s*(?:유료 거래|결제|주문)(?:가|를|을)?\s*(?:발생|완료|받)/],
  ],
  buyer: [
    ['기업·단체', /기업\s*(?:고객|대상|상대|사용자|에(?:게)?\s|과\s|을\s*대상)|법인\s*고객|B2B/i],
    ['개인', /개인\s*(?:고객|대상|사용자|소비자)|일반 소비자|B2C/i],
    ['공공기관', /공공기관\s*(?:대상|고객|에)/],
  ],
  revenue: [
    ['구독·기간 계약', /구독(?:형|료|제)?|기간\s*계약/],
    ['제품 판매', /(?:제품|장비|기계)(?:를|을)?\s*(?:반복\s*)?(?:판매|납품)/],
    ['건별 서비스', /건별\s*(?:서비스|결제)/], ['프로젝트 수주', /프로젝트\s*수주/],
  ],
  sector: [['제조·가공', /제조업|제조기업|직접\s*제조/], ['소프트웨어·디지털', /소프트웨어|SaaS/i],
    ['교육·콘텐츠·지식재산', /교육\s*(?:서비스|콘텐츠)|웹툰|콘텐츠\s*사업/]],
};

const uncertain = /아니|아닙|아닌|아직|않|못했|없|미정|모르|추정|예정|계획|가정|검토 중|고려 중|중단|포기|취소|종료|철회|예상|(?:하|한|이|라)면|과거|예전|전에는/;

export function readRequest(input: Input): Finding[] {
  const found: Finding[] = [];
  const clauses = input.request.split(/[.!?;\n,]|지만\s+|반면\s+/);
  for (const field of keys) {
    const matches = new Map<string,string>();
    for (const clause of clauses) {
      if (field !== 'topic' && (uncertain.test(clause) || (newBusiness.test(input.request) && priorBusiness.test(clause)))) continue;
      for (const [value,pattern] of signals[field]) {
        const proof = clause.match(pattern)?.[0].trim();
        if (proof) matches.set(value, proof);
      }
    }
    if (field === 'topic' && matches.has('첫 고객')) matches.delete('영업');
    if (matches.size === 1) {
      const [value,evidence] = [...matches][0];
      found.push({field,value,evidence});
    }
  }
  return found;
}

const questions = {
  topic: ['이번 상담에서 먼저 다룰 과제는 무엇입니까?', '고객 발굴과 기존 영업 개선은 확인할 기록이 다릅니다.'],
  phase: ['이번 사업은 어느 단계입니까?', '수요 확인과 유료 전환은 먼저 할 일이 다릅니다.'],
  buyer: ['비용을 지불할 고객은 누구입니까?', '개인의 구매 결정과 기업의 도입 절차는 다릅니다.'],
  revenue: ['이번에 검토할 수익 방식은 무엇입니까?', '제품 재주문과 계약 갱신은 확인할 시점이 다릅니다.'],
  sector: ['이번에 다룰 사업의 산업은 무엇입니까?', '기업의 주력 산업과 이번 사업을 구분해 안내합니다.'],
};

// The same decision criteria apply to free consultations and reviewed examples.
export function decisionCriteria(facts: Facts) {
  if (facts.topic === '영업' && facts.phase === '시제품·시범 운영'
    && facts.buyer === '기업·단체' && facts.revenue === '구독·기간 계약'
    && facts.sector === '소프트웨어·디지털')
    return '실제 사용 부서와 구매 승인권자를 구분해 주세요. 유료 계약으로 전환할지 판단할 성과 기준(예: 핵심 기능의 반복 사용, 업무 시간 단축)을 정하고 검토일과 계약 기간을 합의해 주세요.';
  if (facts.topic === '첫 고객' && facts.phase === '문제·수요 탐색'
    && facts.buyer === '개인' && facts.revenue === '건별 서비스'
    && facts.sector === '교육·콘텐츠·지식재산')
    return '교육 서비스라면 최근 혼자 해결하지 못한 학습 과제 한 가지를 확인해 주세요. 그 과제에 맞춘 1회 유료 체험의 내용과 비용을 제안하고, 관심 표현과 일시·비용에 동의해 확정한 예약을 구분해 주세요.';
  return null;
}

function actionFor(facts: Facts) {
  const specific = decisionCriteria(facts);
  if (specific) return specific;
  if (!facts.phase) return facts.topic === '첫 고객'
    ? '최근에 문제를 겪은 잠재 고객 한 명을 정해 현재 해결 방식과 대안을 바꿀 조건을 확인해 주세요.'
    : '최근 영업 사례를 한 건 골라 제안 이후 고객이 취한 마지막 행동과 다음 결정을 막는 조건을 구분해 주세요.';
  if (facts.phase === '문제·수요 탐색' && facts.sector === '교육·콘텐츠·지식재산' && facts.buyer === '개인')
    return '잠재 고객에게 최근 이용한 콘텐츠나 서비스를 물어보세요. 무료 대안을 포함해 불편했던 점과 유료 이용을 고려할 조건을 구분해 주세요.';
  if (facts.phase === '시제품·시범 운영' && facts.buyer === '기업·단체') {
    if (facts.revenue === '구독·기간 계약') return '구매 결정자와 시범 운영의 성과 기준을 합의하고, 결과를 검토할 날짜와 유료 계약 기간을 제안해 주세요.';
    if (facts.revenue === '제품 판매') return '시범 사용 기업의 구매 담당자와 제품 인수 기준을 정하고, 첫 발주 수량과 납기 협의 일정을 잡아 주세요.';
    return '시범 사용 부서와 구매 결정자를 구분하고, 유료 도입을 결정할 성과 기준을 함께 정해 주세요.';
  }
  if (facts.phase === '시제품·시범 운영' && facts.buyer === '개인' && facts.revenue === '구독·기간 계약')
    return '시범 이용자에게 첫 유료 이용 기간과 갱신 조건을 제시하고, 이용 의향과 실제 결제를 구분해 주세요.';
  return guidance({...facts, activity:facts.sector})!.action;
}

type FollowUp = {field: Key; question: string; reason: string; options: string[]};
export type Advice = {facts: Facts; action: string; followUp?: FollowUp; unresolved?: string};

function changesAction(facts: Facts, field: Key, options: string[]) {
  return new Set(options.map(value => actionFor({...facts,[field]:value}))).size > 1;
}

export function decide(input: Input, findings: Finding[]): Advice | null {
  const facts = {...input.selected};
  let conflict: FollowUp | undefined;
  for (const {field,value} of findings) {
    const previous = input.selected[field];
    if (previous && previous !== value) {
      delete facts[field];
      conflict ??= {field,question:questions[field][0],options:[value,previous],
        reason:'요청의 ‘' + value + '’와 연결 정보의 ‘' + previous + '’가 달라 확인이 필요합니다.'};
    } else facts[field] = value;
  }
  if (!facts.topic && conflict?.field !== 'topic') return null;
  const action = conflict?.field === 'topic'
    ? '이번에 결정할 사안을 하나 정하고 그 판단에 필요한 고객 행동을 확인해 주세요.' : actionFor(facts);
  const skip = /질문 없이|추가 질문은? (?:제외|생략)|조언만/.test(input.request);
  if (conflict) {
    if (skip || !changesAction(facts,conflict.field,conflict.options))
      return {facts,action,unresolved:'요청과 연결 정보에서 서로 다른 항목은 판단에서 제외했습니다.'};
    return {facts,action,followUp:conflict};
  }
  if (skip) return {facts,action};
  const missing: Key | undefined = !facts.phase ? 'phase'
    : !facts.buyer && (facts.phase === '시제품·시범 운영' || facts.phase === '첫 유료 거래') ? 'buyer'
    : !facts.revenue && (facts.phase === '반복 거래·지속 운영' && facts.topic === '영업'
      || facts.phase === '시제품·시범 운영' && facts.buyer === '기업·단체') ? 'revenue' : undefined;
  if (!missing || !changesAction(facts,missing,choices[missing])) return {facts,action};
  const [question,reason] = questions[missing];
  return {facts,action,followUp:{field:missing,question,reason,options:choices[missing]}};
}

// One turn only. Free text is never copied into the request, a revision, or another prompt.
export function respond(advice: Advice, answer?: string): Advice {
  const {facts, action, followUp} = advice;
  if (!followUp || !answer?.trim()) return {facts,action};
  const {field,options} = followUp;
  const value = options.includes(answer) ? answer :
    readRequest({request:answer,selected:{}}).find(item=>item.field===field)?.value;
  if (!value) return {facts,action};
  const updated = {...facts,[field]:value};
  return {facts:updated,action:actionFor(updated)};
}
