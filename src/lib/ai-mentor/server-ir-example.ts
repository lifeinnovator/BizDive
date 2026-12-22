import 'server-only';
import { examples, type ExampleId } from './ir-examples';
import { reviewSentence } from './server-ir-review';

// Replay only the synthetic output_text, without provider metadata or credentials.
// Preserve the original field order and whitespace for the recorded output digests.
const replay = {
  discussion: `{
  "stage": "discussion",
  "evidence": "도입을 협의 중인 3개사",
  "count": "3",
  "opinion": "도입을 협의 중인 3개사는 계약 실적에서 제외해 주세요.",
  "revision": "3개사와 도입을 협의 중입니다."
}`,
  signed: `{
  "stage": "signed",
  "evidence": "도입 계약을 체결한 3개사",
  "count": "3",
  "opinion": "계약 실적에 집계한 3개사의 체결 여부를 계약서와 대조해 주세요.",
  "revision": "3개사와 도입 계약을 체결했습니다."
}`,
};

export function simulateExample(id: ExampleId) {
  return reviewSentence(examples[id], async () => {
    return Response.json({
      status: 'completed', error: null, incomplete_details: null,
      output: [{type: 'message', role: 'assistant', status: 'completed',
        content: [{type: 'output_text', text: replay[id]}]}],
    });
  });
}
