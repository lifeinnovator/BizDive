import { assessDimensions, DIMENSION_NAMES } from './diagnosisInterpretation'
import { questionFingerprint } from '../lib/question-fingerprint'
import { scorePersonal7D } from '../lib/scoring-utils'

export type ReviewQuestion = {
    id: string
    dimension: string
    content: string
    category: string
}

export function reviewQuestions(questions: ReviewQuestion[], answers: Record<string, boolean>, scores: Record<string, number>) {
    const { entries, complete } = assessDimensions(scores)
    if (!complete) return null
    const groups = entries.sort((a, b) => a.score - b.score).map(({ key }) => ({
        name: DIMENSION_NAMES[key],
        items: questions.filter(q => q.dimension === key && answers[q.id] !== true),
    }))
    const candidates = groups.map(({ name, items }) => {
        const eligible = items.filter(q => q.category !== 'esg')
        const priority = (q: ReviewQuestion) => q.id.startsWith('sector-v1-') || q.category === 'industry'
        return [...eligible.filter(priority), ...eligible.filter(q => !priority(q))].map(q => ({ ...q, name }))
    })
    // Cover distinct low-scoring areas first, then fill any remaining places.
    const actions = candidates.flatMap(items => items.slice(0, 1))
    if (actions.length < 3) actions.push(...candidates.flatMap(items => items.slice(1)))
    return { groups, actions: actions.slice(0, 3) }
}

export async function verifiedReview(
    questions: ReviewQuestion[], answers: Record<string, boolean>, scores: Record<string, number>, source: string
) {
    if (!answers || !source || await questionFingerprint(questions) !== source) return null
    const result = scorePersonal7D(questions, answers)
    if (!result || Object.entries(result.sectionScores).some(([key, value]) => scores[key] !== value)) return null
    return reviewQuestions(questions, answers, scores)
}
