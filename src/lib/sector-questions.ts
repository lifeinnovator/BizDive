import type { Database } from '@/types/database'
import { businessSectors, diagnosisFocus } from './business-profile'
import { focusItems } from './focus-items'
import { sectorItems } from './sector-items'

type Question = Database['public']['Tables']['questions']['Row']
export interface DiagnosisCriteria {
    stage: string | null
    industry: string | null
    business_sector?: string | null
}

// Only personal 7D assessments use this overlay. The original question bank is read-only.
export function applySectorQuestions(original: Question[], profile: DiagnosisCriteria): Question[] {
    const { stage, industry, business_sector: sector } = profile
    if (!sector || sector === 'other' || sector === 'undecided') return original
    if (!Object.hasOwn(sectorItems, sector) || !industry || !Object.hasOwn(focusItems, industry)
        || !stage || !['P', 'E', 'V', 'M'].includes(stage)) return []

    const sectorKey = sector as keyof typeof sectorItems
    const focusKey = industry as keyof typeof focusItems
    const preparation = stage === 'P'
    const slots = new Set<string>()
    const revised: Question[] = []
    const ids = new Set(original.map(row => row.id))
    if (ids.size !== 70 || original.length !== 70) return []
    for (const row of original) {
        if (row.category !== 'industry') {
            revised.push(row)
            continue
        }
        const { dimension, display_order: order } = row
        const slot = dimension + '-' + order
        if (!/^D[1-7]$/.test(dimension) || ![7, 8, 9].includes(order)
            || row.mapping_code !== stage + '_' + industry || slots.has(slot)) return []
        slots.add(slot)
        const pair = sectorItems[sectorKey][dimension][preparation ? 'preparation' : 'operating']
        const focus = order === 9
        const content = focus ? focusItems[focusKey][dimension][preparation ? 0 : 1] : pair[order - 7]
        const id = ['sector-v1', sector, stage, industry, slot].join('-')
        if (!content || ids.has(id)) return []
        revised.push({
            ...row, id, content, rationale: null,
            caption: focus ? '진단 분야 · ' + diagnosisFocus[focusKey] : '주요 업종 · ' + businessSectors[sectorKey],
        })
    }
    for (let i = 1; i <= 7; i++) {
        if (revised.filter(row => row.dimension === 'D' + i).length !== 10) return []
    }
    return slots.size === 21 ? revised : []
}
