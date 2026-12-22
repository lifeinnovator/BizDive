import type { ProfileForm } from './consultation-profile';

export type PreliminaryQuestion = { id: string; area: string; text: string };
export const preliminaryAnswers = ['', '확인됨', '확인되지 않음', '판단 유보', '해당 없음'] as const;
export type PreliminaryAnswer = typeof preliminaryAnswers[number];

// These are exploratory prompts, not the approved 7D questionnaire or a score.
export function preliminaryQuestions(form: ProfileForm): { basic: PreliminaryQuestion[]; optional: PreliminaryQuestion[] } {
  const exploring = form.phase === '문제·수요 탐색' || form.phase === '시제품·시범 운영';
  const subject = exploring ? '우선 제안할 고객군' : '우선 검토할 고객군';
  const sector = form.scope === '주력사업' ? form.sector : form.scope === '다른 기존 사업' || form.scope === '준비 중인 신사업' ? form.activity : '';
  const industryPrompt: Record<string, string> = {
    '소프트웨어·디지털': '핵심 기능이 안정적으로 시연되는지 확인했습니까?',
    '제조·가공': exploring ? '시제품을 제작할 수 있는지 확인했습니까?' : '생산 일정이 납기에 맞는지 확인했습니까?',
    '유통·판매': '상품을 확보하고 전달할 수 있는지 확인했습니까?',
    '음식·숙박·생활서비스': '서비스를 약속한 일정에 제공할 수 있는지 확인했습니까?',
    '전문·사업서비스': '서비스 제공에 필요한 전문 역량을 확인했습니까?',
    '교육·콘텐츠·지식재산': '제공할 콘텐츠나 서비스의 준비 상태를 확인했습니까?',
    '건설·시공·설비': '시공이나 설치에 필요한 인력과 장비를 확인했습니까?',
    '농림수산·원물 생산': '생산과 공급에 필요한 자원을 확인했습니까?',
  };
  const rows: [string, string, string][] = [
    ['D1', '시장 기회', `${subject}을 정했습니까?`],
    ['D1', '시장 기회', `${subject}에게 접근할 경로를 정했습니까?`],
    ['D2', '문제 정의', '고객이 불편을 겪는 상황을 구체적으로 확인했습니까?'],
    ['D2', '문제 정의', '그 불편을 고객에게 직접 확인했습니까?'],
    ['D3', '해결 가치', '기존 대안과 비교해 고객에게 제공할 편익을 정리했습니까?'],
    ['D3', '해결 가치', '제안한 편익에 대한 고객의 반응을 확인했습니까?'],
    ['D4', '실행 역량', '추진할 과제의 담당자를 정했습니까?'],
    ['D4', '실행 역량', '부족한 역량을 보완할 방법을 확인했습니까?'],
    ['D5', '기술·구현', industryPrompt[sector ?? ''] ?? (exploring ? '시범 제공에 필요한 자원을 확인했습니까?' : '제공에 필요한 자원을 확인했습니까?')],
    ['D5', '기술·구현', exploring ? '시범 제공이 가능한지 확인했습니까?' : '약속한 내용을 제공할 수 있는지 확인했습니까?'],
    ['D6', '비즈니스 모델', '실제 비용을 지불할 주체를 확인했습니까?'],
    ['D6', '비즈니스 모델', '가격을 정하는 근거를 확인했습니까?'],
    ['D7', '성장 전략', '다음에 실행할 일을 정했습니까?'],
    ['D7', '성장 전략', '다음 목표의 달성 여부를 확인할 지표를 정했습니까?'],
  ];
  const basic = rows.map(([id, area, text], index) => ({ id: `${id}-${index % 2 + 1}`, area, text }));
  const optional: PreliminaryQuestion[] = [];
  const methods = (form.revenue ?? '').split(' · ').filter(value => value && value !== '미정' && value !== '기타 직접 입력');
  const trading = form.phase === '첫 유료 거래' || form.phase === '반복 거래·지속 운영';
  if (trading && (form.buyer === '기업·단체' || form.buyer === '공공기관') && (methods.includes('프로젝트 수주') || methods.includes('제품 판매'))) {
    optional.push({ id: 'contract', area: '비즈니스 모델', text: '고객의 발주 조건을 확인했습니까?' });
    optional.push({ id: 'next-meeting', area: '성장 전략', text: '고객과 다음 협의 시점을 정했습니까?' });
  }
  if (form.phase === '반복 거래·지속 운영' && methods.includes('구독·기간 계약'))
    optional.push({ id: 'renewal', area: '성장 전략', text: '실제 운영에서 해지 또는 갱신 조건을 확인했습니까?' });
  if (form.phase === '문제·수요 탐색')
    optional.push({ id: 'paid', area: '해결 가치', text: '유료 제공 조건에 대한 고객의 반응을 확인했습니까?' });
  return { basic, optional };
}
