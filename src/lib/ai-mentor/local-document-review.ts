import type { Revision } from './draft';
import { excerptMatches, type Excerpt } from './document-review';

export type LocalDocumentReview = Readonly<{
  excerpt: Excerpt;
  status: 'review' | 'hold' | 'observed';
  opinion: string;
  reason: string;
  suggestion: string;
  next: string;
}>;

// These are narrow text checks, not factual verification or general AI analysis.
function evaluate(revision: Revision, excerpt: Excerpt): LocalDocumentReview {
  const quote = excerpt.quote.normalize('NFC'), request = revision.request.normalize('NFC');
  const hold = (reason: string): LocalDocumentReview => ({ excerpt, status:'hold', opinion:'이 문단의 판단은 보류합니다.', reason,
    suggestion:'원문을 그대로 유지하고 검토 목적과 확인할 근거를 살펴봐 주세요.', next:'검토하려는 표현과 그 근거를 내부에서 확인해 주세요.' });
  if (!request.trim() || !quote.trim()) return hold('상담 요청과 확인할 문단이 필요합니다.');
  if (/(특허|상표|세무|법률|고용|노무)/.test(request)) return hold('요청한 전문 분야는 이 문장 점검의 범위에 포함되지 않습니다.');
  if (/(매출|매출액|수익|가격)/.test(request) && !/(매출|매출액|수익|가격)/.test(quote))
    return hold('요청한 금액 관련 내용이 선택한 문단에서 확인되지 않습니다.');
  if (revision.serviceId === 'ir') {
    if (!/(IR|협의|계약|고객|실적|표현|문장|자료)/i.test(request)) return hold('협의와 계약 실적의 표현을 확인할 때 사용할 수 있습니다.');
    if (/협의\s*(중|진행|단계)/.test(quote) && /계약\s*(고객|실적|완료)/.test(quote) && /(각각|따로|별도|구분|제외)/.test(quote) && !/(포함|합산|합쳐|더해|제외하지|구분하지|아니|않|중단|취소|가정|예상|만약|경우)/.test(quote))
      return { excerpt, status:'observed', opinion:'협의 현황과 계약 실적이 구분된 표현입니다.',
        reason:'선택한 문장에 두 단계를 나누는 표현이 있습니다. 실제 계약 체결이나 집계의 정확성은 확인하지 않았습니다.',
        suggestion:excerpt.quote, next:'계약 기록과 협의 기록이 실제로 구분되어 있는지 내부에서 확인해 주세요.' };
    if (/(아니|않|없|제외|구분|별도|각각|따로|중단|취소|파기|가정|예상|추정|가능성|만약|경우)/.test(quote))
      return hold('부정·구분 또는 불확실한 표현이 있어 이 규칙만으로 판단할 수 없습니다.');
    if (/협의\s*(중|진행|단계)/.test(quote) && /계약\s*(고객|실적|완료)/.test(quote) && /(집계|포함|확보|분류|기재|표시)/.test(quote) && !/계약.{0,8}체결.{0,8}(만|한 고객)/.test(quote))
      return { excerpt, status:'review', opinion:'협의 현황과 계약 실적의 구분을 확인해 주세요.',
        reason:'협의 현황이 계약 실적에 포함된 것으로 읽히면 투자자가 실적을 실제보다 크게 해석할 수 있습니다. 실제 계약 체결 여부는 확인하지 않았습니다.',
        suggestion:'계약 체결: [체결이 확인된 내역]. 협의 진행: [협의 중인 내역].',
        next:'영업 기록과 계약서에서 각 거래의 진행 단계를 내부적으로 대조해 주세요.' };
    return hold('협의와 계약 실적을 함께 집계하는 표현을 명확히 확인하지 못했습니다.');
  }
  if (revision.serviceId === 'plan') {
    if (!/(고객|수요|시장|가설|인터뷰|계획서|표현|문장|자료)/.test(request)) return hold('고객 수요 가정과 확인 근거의 표현을 점검할 때 사용할 수 있습니다.');
    if (/(가정하면|만약|경우|취소|경쟁사|타사)/.test(quote))
      return hold('부정·구분 또는 조건이 포함되어 이 규칙만으로 판단할 수 없습니다.');
    const lackInterview = /인터뷰.{0,12}(미실시|없이|하지\s*않|없)/.test(quote);
    const asserted = /수요.{0,12}(검증|입증|확인)(?:을|이|가)?\s*(완료|됐|되었|했습니다|하였다|됨)/.test(quote);
    const isExplicitlySeparated = /(구분|별도|아니|검증되지|검증하지|검증이\s*아직)/.test(quote);
    if ((lackInterview || /(가설|가정|예상)/.test(quote)) && asserted && !isExplicitlySeparated)
      return { excerpt, status:'review', opinion:'수요 가정과 검증 근거를 구분해 주세요.',
        reason:'인터뷰 여부와 수요 검증 완료 표현만으로 구매 의사가 확인됐는지 알 수 없습니다. 검증의 실제 방법과 범위는 확인하지 않았습니다.',
        suggestion:'[고객군]의 [문제]를 수요 가설로 설정했습니다. 확인한 근거: [검증 방법과 확인 범위].',
        next:'수요 확인에 사용한 기록과 인터뷰 진행 여부를 내부에서 대조해 주세요.' };
    return hold('수요 가정과 검증 완료 표현의 관계를 명확히 확인하지 못했습니다.');
  }
  if (revision.serviceId === 'grant') {
    if (!/(요건|서류|증빙|공고|지원|신청|표현|문장|자료)/.test(request)) return hold('제출한 공고 기준과 증빙 준비 표현을 대조할 때 사용할 수 있습니다.');
    if (!revision.criteria?.text.trim()) return hold('제출한 공고 기준이 없어 일반적인 표현만 확인할 수 있습니다.');
    const criterion = revision.criteria.text.split(/(?<=[.!?])\s+|\r?\n/).find(line => /(증빙|제출\s*서류|확인\s*서류)/.test(line) && /(필수|반드시|제출해야|제출하여야|제출합니다|제출할 것)/.test(line) && !/(불필요|선택|면제|제외|원하는 경우|제출할 수 있|제출하지\s*않아도)/.test(line));
    const subject = criterion?.match(/매출|임대차|계약|고용|재무|특허/)?.[0];
    if (criterion && (!subject || quote.includes(subject)) && /(증빙|제출\s*서류|확인\s*서류).{0,15}(미준비|미제출|준비하지 않|제출하지 않|없습니다)/.test(quote) && !/(만약|가정|타사|경쟁사|과거에는|다른 사업|이전 사업|(미제출|미준비).{0,10}(아니|않))/.test(quote))
      return { excerpt, status:'review', opinion:'제출한 기준과 증빙 준비 상태를 대조해 주세요.',
        reason:`제공한 기준에는 “${criterion.trim()}”라고 적혀 있습니다. 선택 문단의 준비 상태와 일치하는지 확인이 필요합니다. 공식 기준이나 적격 여부는 확인하지 않았습니다.`,
        suggestion:'요건: [공고에서 확인한 요건]. 증빙: [해당 자료와 준비 상태].',
        next:'해당 공고의 제출 서류 조항과 내부 보유 자료를 대조해 주세요.' };
    return hold('제출한 기준의 필수 증빙 표현과 문단의 준비 상태를 명확히 연결하지 못했습니다.');
  }
  return hold('이 로컬 점검이 지원하는 업무가 아닙니다.');
}

// Injected candidates are accepted only when they match this version's actual
// evidence and the local rule result. No externally produced fact is trusted.
export function reviewDocumentExcerpt(revisions: readonly Revision[], excerpt: Excerpt,
  produce: (revision: Revision, quote: Excerpt) => unknown = evaluate): LocalDocumentReview | null {
  const revision = revisions.find(item => item.sequence === excerpt.sequence);
  if (!revision || !excerptMatches(revisions, excerpt)) return null;
  const expected = evaluate(revision, excerpt);
  try { return JSON.stringify(produce(revision, excerpt)) === JSON.stringify(expected) ? expected : null; }
  catch { return null; }
}
