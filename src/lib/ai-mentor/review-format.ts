// Local text checks are deliberately narrower than a provider consultation.
export function reviewFormat(serviceId: string | null) {
  if (serviceId === 'sales') return { kind: 'sales', labels: ['견적', '계약'], unit: '건', title: '견적 대비 계약 전환' } as const;
  if (serviceId === 'startup') return { kind: 'startup', labels: ['유료 제안', '유료 동의', '입금'], unit: '곳', title: '첫 유료 고객 확인' } as const;
  if (serviceId === 'plan' || serviceId === 'grant' || serviceId === 'ir') {
    return { kind: 'contracts', labels: ['확보 고객', '계약 완료', '협의 중'], unit: '곳', title: '고객 실적과 계약 단계' } as const;
  }
  return null;
}

export type Evidence = {
  title: string; sourceVersionId: string; contentHash: string; line: number;
  start: number; end: number; quote: string;
};
export type Finding = {
  key: string; title: string; level: 'open' | 'partial' | 'clear';
  judgment: string; reasoning: string; alternative: string; next: string; refs: string[];
};
export type CheckedReport = {
  title: string; method: string; limitation: string; evidence: Evidence[];
  findings: Finding[]; population: string; period: string; denominator: number | null;
};
export type ReviewVersion = {
  documentReview?: { serviceId: 'plan' | 'grant'; criteriaSource: string | null };
  ir?: { risk: string; sentence: string };
  criterion?: { versionId: string; hash: string; title: string; number: number; quote: string; source: string; rights: string;
    expiresAt: number; sourceVersionId: string; start: number; end: number; contentHash: string };
  counts: number[];
  resultId: string; report: CheckedReport; version: number; criteriaTitle: string | null; manifestId: string;
};
export type ReviewPair = {
  current: ReviewVersion; previous: ReviewVersion | null; differences: string[];
  criteriaReissued: boolean;
};

type Measurement = Pick<ReviewVersion, 'counts' | 'report'>;
const percent = (n: number) => n.toFixed(2).replace(/\.?0+$/, '');

// AP09 reproduces 'conversion' only for the validated consulting/sales/consult route.
// Derive these labels from the checked lines, never from a draft or saved judgment text.
function salesLine(version: ReviewVersion) {
  if (!version.report.findings.some(item => item.key === 'conversion')) return null;
  const [quotes, contracts] = version.counts;
  const issue = contracts > quotes ? '계약이 견적보다 많습니다. 견적 번호와 계약을 대조해 중복과 집계 범위를 바로잡으세요.'
    : quotes === 0 ? '견적이 0건이라 전환율을 계산할 수 없습니다. 기간과 견적 누락 여부부터 확인하세요.' : null;
  const label = version.report.population + ' · ' + version.report.period;
  if (issue) return { version: version.version, issue, label, rate: null, formula: `계약 ${contracts}건 · 견적 ${quotes}건` };
  const rate = contracts / quotes * 100;
  const value = rate > 0 && rate < 0.01 ? '0.01% 미만' : rate < 100 && rate > 99.99 ? '99.99% 초과' : percent(rate) + '%';
  return { version: version.version, issue, label, rate, formula: `계약 ${contracts}건 ÷ 견적 ${quotes}건 × 100 = ${value}` };
}

export function salesReview({ current, previous, differences }: ReviewPair) {
  const latest = salesLine(current);
  if (!latest) return null;
  const prior = previous && salesLine(previous);
  const reasons = differences.map(item => item === '분모' ? '견적 수' : item);
  if (prior && previous && previous.counts[0] !== current.counts[0] && !reasons.includes('견적 수')) reasons.push('견적 수');
  const change = previous && prior && !prior.issue && !latest.issue && !reasons.length
    ? findingChange('conversion', previous, current, true).title : null;
  const notice = !previous ? null : change
    ? `기록상 ${change}. 같은 자료를 정정했다면 실적 변화가 아닙니다.`
    : reasons.length ? `비교 불가: ${reasons.join('·')} 변경. 두 저장본이 서로 다른 고객군인지, 같은 자료의 정정본인지 확인하세요.`
    : '비교 불가: 계산할 수 없는 저장본의 건수를 먼저 확인하세요.';
  return { latest, prior, notice, showScale: !previous || !!change, zeroContracts: !latest.issue && current.counts[1] === 0 };
}

export function findingChange(key: string, before: Measurement, after: Measurement, comparable: boolean) {
  const unknown = { title: '비교 불가', detail: '각 자료의 집계 조건과 입력값을 별도로 확인하세요.' };
  if (!comparable || ![before, after].every(v => v.report.findings.some(f => f.key === key))) return unknown;
  const [a, b, c] = before.counts, [x, y, z] = after.counts;
  if (key === 'conversion') {
    if (!a || a !== x || b > a || y > x) return unknown;
    const delta = (y - b) * 100 / a;
    const amount = Math.abs(delta) < 0.01 ? '0.01%p 미만' : percent(Math.abs(delta)) + '%p';
    const direction = delta === 0 ? '변동 없음' : amount + (delta > 0 ? ' 상승' : ' 하락');
    return { title: '계약 전환율 ' + direction,
      detail: `이전 ${b}/${a}건(${percent(b * 100 / a)}%), 현재 ${y}/${x}건(${percent(y * 100 / x)}%). 집계값의 변화만으로 성과 개선이나 원인을 판단할 수 없습니다.` };
  }
  if (key === 'payment') {
    if (a !== x || b > a || c > b || y > x || z > y) return unknown;
    return { title: '유료 제안·입금 기록 비교',
      detail: `제안 ${a}곳 기준, 동의는 ${b}곳에서 ${y}곳으로, 입금은 ${c}곳에서 ${z}곳으로 기록됐습니다. 동의는 결제가 아니며 입금 증빙과 재구매는 미확인입니다.` };
  }
  if (key !== 'customers') return unknown;
  const title = a > b
    ? (x > y ? '확보 고객 초과 표기 유지' : '확보 고객 초과 표기만 해소')
    : (x > y ? '확보 고객 초과 표기 발생' : '계약 수를 초과한 표기 없음');
  return { title, detail: `확보 고객 ${a}곳에서 ${x}곳, 계약 완료 ${b}곳에서 ${y}곳. 계약 증빙과 유료 실적은 미확인입니다.` };
}
