import { PERSONAL_DIMENSIONS, scoreBasis, type SavedDiagnosis } from '../scoring-utils'
import { DIMENSION_NAMES } from '../../utils/diagnosisInterpretation'

// Never include company, respondent, free text, raw answers or IDs in the suggested text.
export function diagnosisSummary(input: unknown, uid: string) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const record = input as SavedDiagnosis & { user_id?: string }
  if (!uid || record.user_id !== uid || scoreBasis(record) !== '7영역 평균') return null
  const scores: string[] = []
  let sum = 0
  for (const key of PERSONAL_DIMENSIONS) {
    const score = record.dimension_scores?.[key]
    if (typeof score !== 'number' || score < 0 || score > 100 || score % 10 !== 0) return null
    sum += score
    scores.push(DIMENSION_NAMES[key] + ' ' + score)
  }
  if (record.total_score !== Math.round(sum * 10 / 7) / 10) return null
  return '7D 자가진단 요약(각 100점 만점) · ' + scores.join(', ') + '.'
}
