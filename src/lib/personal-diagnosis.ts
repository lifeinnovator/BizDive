import { createHash } from 'node:crypto'
import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { computeSectionScore, getGrade, STAGE_UNIT_SCORES, type Dimension, type Stage } from './scoring-utils'
import { questionFingerprint } from './question-fingerprint'

type Member = { id: string, email?: string }
type BasicQuestion = { id: string, content: string, dimension: string }
export type Submission = {
    attempt: string
    expectedUid: string
    stage: string
    industry: string
    round: number
    answers: Record<string, boolean | number>
    source: string
    registration?: { user_name: string, company_name: string, user_title: string }
}

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// Only individual diagnostics. Assigned projects use the existing assignment transaction.
export async function savePersonal(db: Firestore, user: Member | null, input: Submission,
    load: (profile: {stage: string, industry: string}) => Promise<BasicQuestion[]>) {
    if (!user || user.id !== input.expectedUid) throw Error('SESSION')
    const { stage, industry, round, answers, attempt, source, registration } = input
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(attempt)
        || !['P','E','V','M'].includes(stage) || !['I','H','L','CT'].includes(industry)
        || !Number.isSafeInteger(round) || round < 1 || !/^[0-9a-f]{64}$/.test(source)
        || !answers || typeof answers !== 'object' || Array.isArray(answers)
        || Object.keys(answers).length > 70 || !Object.values(answers).includes(true)
        || Object.values(answers).some(value => typeof value !== 'boolean')) throw Error('INPUT')
    const record = db.collection('diagnosis_records').doc(digest([user.id, attempt]))
    const profile = db.collection('profiles').doc(user.id)
    const fingerprint = digest([stage, industry, round, source, Object.entries(answers).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)])
    return db.runTransaction(async tx => {
        const saved = await tx.get(record)
        if (saved.exists) {
            if (saved.get('user_id') !== user.id || saved.get('submission_hash') !== fingerprint) throw Error('CONFLICT')
            return record.id
        }
        const owner = await tx.get(profile)
        if (owner.exists) {
            if (owner.get('stage') !== stage || owner.get('industry') !== industry) throw Error('CHANGED')
        } else if (!registration || ![registration.user_name, registration.company_name, registration.user_title]
            .every(value => typeof value === 'string' && value.length <= 300) || !registration.company_name.trim()) {
            throw Error('PROFILE')
        }
        const questions = await load({stage, industry})
        const ids = new Set(questions.map(q => q.id))
        if (questions.length !== 70 || ids.size !== 70 || Object.keys(answers).some(key => !ids.has(key))
            || await questionFingerprint(questions) !== source) throw Error('CHANGED')
        const scores: Record<string, number> = {}
        let earned = 0
        const units = STAGE_UNIT_SCORES[stage as Stage]
        for (const dimension of Object.keys(units) as Dimension[]) {
            const section = questions.filter(q => q.dimension === dimension)
            if (section.length !== 10) throw Error('CHANGED')
            const result = computeSectionScore(section.map(q => ({
                points: units[dimension], checked: answers[q.id] === true,
            })))
            scores[dimension] = result.score
            earned += result.earned
        }
        const total = Math.round(earned * 10) / 10
        if (!owner.exists && registration) {
            tx.create(profile, {
                id: user.id, role: 'user', group_id: null, project_id: null,
                email: user.email ?? null, stage, industry,
                company_name: registration.company_name, user_name: registration.user_name,
                user_title: registration.user_title, created_at: FieldValue.serverTimestamp(),
                updated_at: FieldValue.serverTimestamp(),
            })
        }
        tx.create(record, {
            id: record.id, user_id: user.id, respondent_user_id: user.id,
            project_id: owner.get('project_id') ?? null, round, responses: answers,
            diagnosis_stage: stage, diagnosis_industry: industry,
            total_score: total, dimension_scores: scores, stage_result: getGrade(total),
            submission_hash: fingerprint, source_hash: source, created_at: FieldValue.serverTimestamp(),
        })
        return record.id
    })
}
