import { reviewFormat, type CheckedReport, type Evidence, type Finding } from './review-format';
import { contentHash, fail, type parseInput } from './server-input';

export const methodVersion = 'source-check-v1';
type Input = ReturnType<typeof parseInput>;

// One declared cohort per check. Never join values from unrelated documents.
export function checkSources(input: Input, sourceIds: string[]): CheckedReport {
  return measureSources(input, sourceIds).report;
}

// Preserve the immutable v1 report and its digest. The comparison uses the
// parsed numbers from the very same checked lines, never the judgment text.
export function measureSources(input: Input, sourceIds: string[]) {
  const format = reviewFormat(input.discoveryContext.serviceId);
  if (!format) return fail('CHECK_INPUT_REQUIRED', 422);
  const labels = ['대상', '관찰 기간', ...format.labels];
  const found = new Map<string, Evidence>();
  const values = new Map<string, string>();
  let selected = -1;
  for (const [index, doc] of input.documents.entries()) {
    let start = 0;
    const hash = contentHash(doc.text);
    for (const [line, quote] of doc.text.split('\n').entries()) {
      const match = /^\s*([^:：]{1,32})[:：](.*)$/u.exec(quote);
      const label = match?.[1].trim();
      if (match && label && labels.includes(label)) {
        if (found.has(label) || (selected !== -1 && selected !== index) || !match[2].trim() || quote.length > 180 || !sourceIds[index]) {
          return fail('CHECK_INPUT_REQUIRED', 422);
        }
        selected = index;
        found.set(label, { title: doc.title, sourceVersionId: sourceIds[index], contentHash: hash,
          line: line + 1, start, end: start + quote.length, quote });
        values.set(label, match[2].trim());
      }
      start += quote.length + 1;
    }
  }
  const population = values.get('대상'), period = values.get('관찰 기간');
  if (!population || !period || !/^[1-9]\d{0,4}일$/.test(period)) return fail('CHECK_INPUT_REQUIRED', 422);
  const counts = format.labels.map(label => {
    const count = /^(0|[1-9]\d{0,8})\s*(건|곳)$/.exec(values.get(label) ?? '');
    if (!count || count[2] !== format.unit) return fail('CHECK_INPUT_REQUIRED', 422);
    return Number(count[1]);
  });
  const [first, second, third] = counts;
  const findings: Finding[] = [];
  if (format.kind === 'sales') {
    const invalid = second > first || first === 0;
    findings.push({ key: 'conversion', title: '계약 전환율', refs: [...format.labels],
      level: invalid || second === 0 ? 'open' : 'clear',
      judgment: invalid ? '현재 건수로는 계약 전환율을 판단할 수 없습니다.' :
        `견적 ${first}건 중 ${second}건이 계약으로 이어졌습니다.`,
      reasoning: invalid ? '견적이 없거나 계약이 견적보다 많습니다. 같은 견적에서 발생한 계약만 집계했는지 확인하세요.' :
        `계약 ${second}건 ÷ 견적 ${first}건 × 100 = ${(second / first * 100).toFixed(2)}%. 미결 견적은 거절과 구분해야 합니다.`,
      alternative: '가격을 내리기 전, 유입 경로와 견적 후 첫 연락까지 걸린 시간을 나누어 보세요.',
      next: invalid ? '견적 번호별로 계약을 한 번씩만 연결해 다시 집계하세요.' : '같은 기간을 추적한 다음 고객군에서 후속 연락 방식별 계약률과 건당 이익을 비교하세요.' });
  } else if (format.kind === 'startup') {
    const invalid = second > first || third > second;
    findings.push({ key: 'payment', title: '유료 제안과 입금', refs: [...format.labels],
      level: invalid || !second ? 'open' : !third ? 'partial' : 'clear',
      judgment: invalid ? '단계별 고객 수가 맞지 않아 결제 여부 판단을 보류합니다.' :
        third ? `입금한 곳은 기록상 ${third}곳입니다. 반복 구매 여부는 별도로 확인하세요.` :
        second ? '유료 이용에 동의한 곳은 있지만 입금 기록은 0곳입니다.' : '유료 이용에 동의한 고객이 아직 기록되지 않았습니다.',
      reasoning: `제안 ${first}곳, 동의 ${second}곳, 입금 ${third}곳입니다. 같은 고객을 단계마다 한 번씩 세어야 합니다.`,
      alternative: '기능을 추가하기 전에 기간과 가격을 정한 소규모 유료 시험으로 구매 의사를 확인할 수 있습니다.',
      next: invalid ? '제안 대상과 실제 결제자가 같은 집단인지 확인하세요.' : third ? '첫 이용 종료일에 같은 조건으로 다시 결제하는지 기록하세요.' : '구매 결정자에게 가격과 결제일을 제시하고 동의와 입금을 따로 기록하세요.' });
  } else {
    const excess = first - second;
    findings.push({ key: 'customers', title: '고객 확보 표현', refs: [...format.labels],
      level: excess > 0 ? 'open' : 'clear',
      judgment: excess > 0 ? `확보 고객이 계약 완료보다 ${excess}곳 많습니다.` : '확보 고객 수가 계약 완료 수를 넘지 않습니다.',
      reasoning: `확보 고객 ${first}곳에서 계약 완료 ${second}곳을 뺀 차이는 ${excess}곳입니다. 협의 중인 ${third}곳은 계약 실적으로 더하지 않았습니다.`,
      alternative: '계약 전 기회는 별도 영업 현황에 표시하고, 계약 이후 가동과 수금도 분리하세요.',
      next: excess > 0 ? '확보 기준을 명시하고 요약과 본문의 고객 수를 계약 목록과 대조하세요.' : '계약일과 계약 상대방을 내부 증빙과 대조한 뒤 유료 가동 수를 별도로 확인하세요.' });
  }
  const report = { title: format.title, method: methodVersion, population, period,
    denominator: format.kind === 'contracts' ? null : first, findings,
    evidence: labels.map(label => found.get(label)!),
    limitation: '선택한 자료에 적힌 수치만 대조했습니다. 증빙의 진위, 원인, 공고 적합성은 판단하지 않습니다.' };
  if (Buffer.byteLength(JSON.stringify(report)) > 65536) return fail('OUTPUT_INVALID', 502);
  return { report, counts };
}

// Read-time guidance only. Do not change the signed v1 report or infer overlap from equal totals.
export function irDisclosure(input: Input, counts: number[]) {
  const { field, serviceId, purpose } = input.discoveryContext;
  if (field !== 'mentoring' || serviceId !== 'ir' || purpose !== 'plan') return null;
  const [claimed, contracted, negotiating] = counts;
  const risk = contracted === 0
    ? (claimed ? '계약 완료 기록이 0곳입니다. ‘확보 고객’을 계약 실적으로 제시할 근거가 없습니다.'
      : '계약 완료 기록이 0곳입니다. 협의 단계는 계약 실적이 아닙니다.')
    : claimed > contracted
      ? '‘확보 고객’이 모두 계약한 것처럼 읽힐 수 있습니다. 협의 중인 곳을 차이의 원인으로 단정할 수 없습니다.'
      : claimed === contracted
        ? '두 수치가 같아도 같은 고객이라는 뜻은 아닙니다. 계약 완료를 실제 가동이나 수금으로 표현하지 마세요.'
        : '‘확보 고객’이 계약 완료보다 적습니다. 어느 쪽이 누락됐다고 단정하지 말고 집계 범위와 기준일을 대조하세요.';
  return { risk, sentence: `입력 기록상 계약 완료 ${contracted}곳, 협의 중 ${negotiating}곳입니다. 실제 가동과 수금 여부는 미확인입니다.` };
}

export function checkDifferences(old: CheckedReport, current: CheckedReport, before: Input, after: Input) {
  const differences: string[] = [];
  if (before.discoveryContext.purpose !== after.discoveryContext.purpose || before.discoveryContext.serviceId !== after.discoveryContext.serviceId) differences.push('업무·목적');
  if (before.request !== after.request) differences.push('검토 질문');
  const a = before.criteria[0], b = after.criteria[0];
  if (a?.title !== b?.title || a?.source !== b?.source || a?.text !== b?.text) differences.push('검토 기준');
  if (old.population !== current.population) differences.push('대상');
  if (old.period !== current.period) differences.push('관찰 기간');
  if (old.denominator !== current.denominator) differences.push('분모');
  if (old.method !== current.method) differences.push('방법');
  return differences;
}
