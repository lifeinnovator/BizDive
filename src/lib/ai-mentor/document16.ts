// One isolated synthetic experiment. This is not a general document upload API.
export const document16Request = '아래 IR 문단을 선택한 목적에 맞게 검토해 주세요. 가장 중요한 판단과 그 이유, 바로 사용할 수 있는 문장, 다음 행동을 제안해 주세요.';
export const document16Quote = '제조기업의 설비 점검 기록을 자동으로 정리하는 서비스를 개발했습니다. 시범 도입에 참여한 기업 중 일부가 정식 도입을 협의하고 있습니다. 현장 담당자는 기록 시간이 줄었다고 평가했지만 구매 부서의 예산 승인은 아직 받지 못했습니다. 이 성과를 바탕으로 유료 고객을 확보했다고 소개하려 합니다.';
export const document16Purposes = ['투자유치','발표자료 개선','사업전략'] as const;
export type Document16Purpose = typeof document16Purposes[number];
export type Document16Mode = 'simulation' | 'provider';
export type Document16Input = {request:string;quote:string;purpose:Document16Purpose;sequence:number;start:number;end:number};
export function document16Input(value:unknown): value is Document16Input {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const v=value as Record<string,unknown>;
  return Object.keys(v).sort().join(',')==='end,purpose,quote,request,sequence,start' && v.request===document16Request && v.quote===document16Quote &&
    document16Purposes.some(p=>p===v.purpose) && v.sequence===1 && v.start===0 && v.end===document16Quote.length;
}
export function document16Consent(input:Document16Input,mode:Document16Mode) {
  return {notice:'bd-document16-v1',mode,recipient:mode==='provider'?'OpenAI':'local',model:'gpt-6.2-sol',reserve:mode==='provider'?355000:0,input,accepted:true};
}
