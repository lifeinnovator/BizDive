// Age and focus select the base question set. A specific sector tailors personal 7D only.
export const businessAges = {
    P: '창업 준비 중',
    E: '창업 후 3년 이하',
    V: '3년 초과 7년 이하',
    M: '7년 초과',
}

export const businessSectors = {
    digital: '소프트웨어·디지털',
    manufacturing: '제조·가공',
    trade: '유통·판매',
    hospitality: '음식·숙박·생활서비스',
    professional: '전문·사업서비스',
    education: '교육·콘텐츠·지식재산',
    construction: '건설·시공·설비',
    agriculture: '농림수산·원물 생산',
    other: '기타 업종',
    undecided: '업종 미정',
}

export function specificSector(value: unknown) {
    const sector = knownCode(businessSectors, value)
    return sector === 'other' || sector === 'undecided' ? '' : sector
}

export const diagnosisFocus = {
    I: '소프트웨어·디지털 서비스',
    H: '제품 생산·공급',
    L: '판매·현장 서비스',
    CT: '교육·콘텐츠·지식 서비스',
}

export function knownCode(options: Record<string, string>, value: unknown): string {
    return typeof value === 'string' && Object.hasOwn(options, value) ? value : ''
}

export function optionLabel(options: Record<string, string>, value: unknown): string {
    return options[knownCode(options, value)] ?? ''
}

export function companySummary(profile?: {
    company_name?: string, stage?: string, industry?: string, business_sector?: string
} | null) {
    const sector = optionLabel(businessSectors, profile?.business_sector)
    const focus = optionLabel(diagnosisFocus, profile?.industry)
    return [
        profile?.company_name, optionLabel(businessAges, profile?.stage),
        sector || (focus && '진단 분야 ' + focus),
    ].filter(Boolean).join(' · ')
}
