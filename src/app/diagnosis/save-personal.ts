'use server'

import { createClient } from '@/lib/supabase-server'
import { adminDb } from '@/lib/firebase-server'
import { getDiagnosisQuestions } from '@/lib/diagnosis-logic'
import { savePersonal, type Submission } from '@/lib/personal-diagnosis'

export async function submitPersonal(input: Submission) {
    try {
        const client = await createClient()
        const { data: { user } } = await client.auth.getUser()
        const recordId = await savePersonal(adminDb, user, input, getDiagnosisQuestions)
        return { recordId }
    } catch (error) {
        const code = error instanceof Error ? error.message : ''
        if (code === 'SESSION') return { error: '같은 계정으로 다시 로그인한 뒤 저장해 주세요.', login: true }
        if (code === 'CHANGED' || code === 'INPUT') return { error: '기업정보나 문항 구성을 확인할 수 없습니다. 진단 화면에서 다시 확인해 주세요.' }
        if (code === 'CONFLICT') return { error: '이 제출에 저장된 답변과 다릅니다. 대시보드의 기존 결과를 확인해 주세요.' }
        return { error: '저장 완료를 확인하지 못했습니다. 이 화면에서 다시 저장해 주세요.' }
    }
}
