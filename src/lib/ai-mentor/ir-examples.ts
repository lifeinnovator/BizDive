export const trialTerms = {
  version: 'ir-local-v1', recipient: 'OpenAI Responses (모의)',
  scope: '선택한 합성 예문 한 문장', purpose: 'IR 계약 실적 표현 검토',
} as const;

export const examples = {
  discussion: '도입을 협의 중인 3개사를 계약 고객으로 집계했습니다.',
  signed: '도입 계약을 체결한 3개사를 계약 고객으로 집계했습니다.',
} as const;
export type ExampleId = keyof typeof examples;

export type SentenceReview = {
  opinion: string;
  evidence: string;
  revision: string;
};
