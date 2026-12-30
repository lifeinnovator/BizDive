import { z } from 'zod'

export const TOPICS = [
    { id: 'business_strategy', label: '비즈니스 모델 및 전략' },
    { id: 'funding', label: '투자 유치 및 자금 조달' },
    { id: 'marketing', label: '마케팅 및 영업' },
    { id: 'hr_org', label: '인사 및 조직 관리' },
    { id: 'product', label: '제품 개발 및 기술' },
    { id: 'other', label: '기타' },
] as const

export const consultationForm = z.strictObject({
    companyName: z.string().trim().min(2, '기업명을 2자 이상 입력해 주세요.').max(120).regex(/^[^\r\n]+$/),
    contactName: z.string().trim().min(2, '담당자 성함을 2자 이상 입력해 주세요.').max(80).regex(/^[^\r\n]+$/),
    contactPhone: z.string().trim().max(30).regex(/^\+?[0-9][0-9 ()-]*[0-9]$/)
        .refine(phone => /^\d{9,15}$/.test(phone.replace(/\D/g, '')), '올바른 연락처를 입력해 주세요.'),
    contactEmail: z.string().trim().max(254).email('올바른 이메일 주소를 입력해 주세요.'),
    topics: z.array(z.enum(TOPICS.map(topic => topic.id))).min(1, '관심 분야를 선택해 주세요.').max(TOPICS.length)
        .refine(values => new Set(values).size === values.length),
    message: z.string().trim().max(3000).optional(),
})

export const consultationRequest = consultationForm.extend({
    purpose: z.enum(['sales', 'document', 'startup']).nullable(),
    source: z.enum(['landing', 'dashboard', 'report']),
})
