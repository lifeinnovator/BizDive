'use server'

import { getDiagnosisQuestions } from '@/lib/diagnosis-logic'
import { questionFingerprint } from '@/lib/question-fingerprint'
import { specificSector } from '@/lib/business-profile'

export async function getGuestQuestions(stage: string, industry: string, sector?: string) {
    try {
        const questions = await getDiagnosisQuestions({ stage, industry, business_sector: specificSector(sector) })
        return { data: questions, source: await questionFingerprint(questions), error: null }
    } catch (error) {
        console.error('Error fetching guest questions:', error)
        return { data: null, error: 'Failed to fetch questions' }
    }
}
