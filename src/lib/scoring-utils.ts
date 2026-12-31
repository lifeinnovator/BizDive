// 허용된 스테이지 및 차원 리터럴 타입 — 잘못된 키 사용 시 컴파일 타임에 검출
export type Stage = 'P' | 'E' | 'V' | 'M'
export type Dimension = 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7'

// Stage-based scoring configuration (from approved spreadsheet)
// Unit Score (points per question) / Total Points (max per dimension)
export const STAGE_UNIT_SCORES: Record<Stage, Record<Dimension, number>> = {
    P: { D1: 2.0, D2: 2.5, D3: 1.5, D4: 1.0, D5: 1.0, D6: 1.0, D7: 1.0 },
    E: { D1: 1.5, D2: 1.5, D3: 2.5, D4: 1.5, D5: 1.0, D6: 1.0, D7: 1.5 },
    V: { D1: 1.0, D2: 1.0, D3: 1.5, D4: 2.0, D5: 1.5, D6: 1.5, D7: 2.5 },
    M: { D1: 1.0, D2: 1.0, D3: 1.0, D4: 1.5, D5: 2.5, D6: 2.0, D7: 1.0 }
}

export const STAGE_MAX_SCORES: Record<Stage, Record<Dimension, number>> = {
    P: { D1: 20, D2: 25, D3: 15, D4: 10, D5: 10, D6: 10, D7: 10 },
    E: { D1: 15, D2: 15, D3: 25, D4: 15, D5: 10, D6: 10, D7: 15 },
    V: { D1: 10, D2: 10, D3: 15, D4: 20, D5: 15, D6: 15, D7: 25 },
    M: { D1: 10, D2: 10, D3: 10, D4: 15, D5: 25, D6: 20, D7: 10 }
}

// Grade Thresholds
export const GRADE_THRESHOLDS = {
    S: 90,
    A: 80,
    B: 70,
    C: 60,
    D: 0,
}



/**
 * Helper to compute single dimension score given points and boolean status
 */
export function computeSectionScore(items: { points: number, checked: boolean }[]): {
    earned: number
    total: number
    score: number
} {
    let earned = 0
    let total = 0

    items.forEach(item => {
        total += item.points
        if (item.checked) {
            earned += item.points
        }
    })

    const score = total === 0 ? 0 : Math.round((earned / total) * 1000) / 10
    return { earned, total, score }
}



export function getGrade(score: number): string {
    if (score >= GRADE_THRESHOLDS.S) return 'S'
    if (score >= GRADE_THRESHOLDS.A) return 'A'
    if (score >= GRADE_THRESHOLDS.B) return 'B'
    if (score >= GRADE_THRESHOLDS.C) return 'C'
    return 'D'
}

const mean7D = (sum: number) => Math.round(sum * 10 / PERSONAL_DIMENSIONS.length) / 10

export const PERSONAL_SCORING_VERSION = 'personal-7d-mean-v2'
export const PERSONAL_DIMENSIONS = ['D1','D2','D3','D4','D5','D6','D7'] as const
const scoredItems = 9
const sectionScore = (count: number) => Math.round(count * 1000 / scoredItems) / 10

export function personalSelectionCount(score: number) {
    const count = Math.round(score * scoredItems / 100)
    return count >= 0 && count <= scoredItems && sectionScore(count) === score ? count : null
}

// The same checklist calculation is used for the preview and the authoritative save.
export function scorePersonal7D(questions: readonly { id: string, dimension: string, category: string | null }[], answers: Record<string, boolean | number>) {
    const ids = new Set(questions.map(q => q.id))
    if (questions.length !== 70 || ids.size !== 70 ||
        Object.entries(answers).some(([id, value]) => !ids.has(id) || typeof value !== 'boolean')) return null
    const sectionScores: Record<string, number> = {}
    const sectionMaxScores: Record<string, number> = {}
    let selected = 0
    let esgCount = 0
    for (const key of PERSONAL_DIMENSIONS) {
        const section = questions.filter(q => q.dimension === key)
        const esg = section.filter(q => q.category === 'esg')
        if (section.length !== scoredItems + 1 || esg.length !== 1) return null
        if (answers[esg[0].id] === true) esgCount++
        const count = section.filter(q => q.category !== 'esg' && answers[q.id] === true).length
        sectionScores[key] = sectionScore(count)
        sectionMaxScores[key] = 100
        selected += count
    }
    return { sectionScores, sectionMaxScores, esgCount, totalScore: mean7D(selected * 100 / scoredItems) }
}

export type SavedDiagnosis = {
    esg_count?: number
    scoring_version?: string
    campaign_id?: string
    assignment_id?: string
    template_version_id?: string
    scoring_model_type?: string
    stage_result?: string
    source_hash?: string
    diagnosis_stage?: string
    diagnosis_industry?: string
    diagnosis_sector?: string
    sector_version?: string
    total_score?: number
    dimension_scores?: Record<string, number>
}

export function scoreBasis(record: SavedDiagnosis) {
    if (record.campaign_id || record.assignment_id || record.template_version_id || record.scoring_model_type) return '기관 배점'
    return record.scoring_version === PERSONAL_SCORING_VERSION ? '7영역 평균' : '저장 당시 기준'
}

export function savedGrade(record: SavedDiagnosis) {
    const grade = typeof record.stage_result === 'string' ? record.stage_result.trim() : ''
    return /^[SABCD]$/.test(grade) ? grade + ' 등급' : grade || '등급 미기록'
}

export function comparableScores(current: SavedDiagnosis, prior?: SavedDiagnosis | null) {
    if (!prior || scoreBasis(current) !== '7영역 평균' || scoreBasis(prior) !== '7영역 평균'
        || !current.source_hash || current.source_hash !== prior.source_hash
        || !current.diagnosis_stage || current.diagnosis_stage !== prior.diagnosis_stage
        || current.diagnosis_sector !== prior.diagnosis_sector || current.sector_version !== prior.sector_version
        || !current.diagnosis_industry || current.diagnosis_industry !== prior.diagnosis_industry) return false
    return [current, prior].every(record => {
        let selected = 0
        for (const key of PERSONAL_DIMENSIONS) {
            const n = record.dimension_scores?.[key]
            const count = typeof n === 'number' ? personalSelectionCount(n) : null
            if (count === null) return false
            selected += count
        }
        return record.total_score === mean7D(selected * 100 / scoredItems)
    })
}
