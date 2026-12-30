'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { deleteRecordAction } from '@/app/dashboard/actions'
import { historyBasisLabel } from '@/app/dashboard/history'

interface RecordItem {
    id: string
    total_score: number | null
    created_at: string | null
    stage_result?: string
    company_name?: string
    scoreBasis?: string
    savedGrade?: string
}
interface Props { records: RecordItem[]; profileName?: string; profileCompany?: string }

export default function DiagnosisHistoryList({ records, profileCompany }: Props) {
    const router = useRouter()
    const [pending, setPending] = useState<string | null>(null)
    const [error, setError] = useState('')
    async function remove(id: string) {
        if (pending || !window.confirm('정말 이 진단 이력을 삭제하시겠습니까? 삭제된 데이터는 복구할 수 없습니다.')) return
        setPending(id); setError('')
        try {
            const result = await deleteRecordAction(id)
            if (!result?.success) { setError(result?.error || '삭제 중 오류가 발생했습니다.'); return }
            router.refresh()
        } catch { setError('삭제 중 오류가 발생했습니다. 다시 시도해 주세요.') }
        finally { setPending(null) }
    }
    if (!records.length) return <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">저장된 진단 이력이 없습니다.</p>
    return <div className="space-y-3">
        <p className="text-sm text-slate-600">문항과 기업 분류, 채점 기준이 같은 진단끼리만 점수를 비교할 수 있습니다.</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {records.map(record => <article key={record.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <Link href={`/report/${encodeURIComponent(record.id)}`} className="min-w-0 flex-1 rounded text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                <span className="block font-bold">저장된 진단 결과 보기</span>
                <span className="mt-1 block text-sm text-slate-600">{record.total_score === null ? '점수 미확인' : `${record.total_score.toFixed(1)}점`} · {record.created_at ? new Date(record.created_at).toLocaleDateString('ko-KR', { timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit' }) : '날짜 미확인'}</span>
                <span className="mt-1 block text-sm text-slate-600">
                    {historyBasisLabel(record.scoreBasis)}
                    {record.scoreBasis === '기관 배점' && ' · 기관 배점'}
                    {record.savedGrade && ' · ' + record.savedGrade}
                </span>
                {(record.company_name || profileCompany) && <span className="mt-1 block break-words text-sm text-slate-500">{record.company_name || profileCompany}</span>}
            </Link>
            <button type="button" disabled={pending !== null} onClick={() => void remove(record.id)} aria-label="진단 이력 삭제" className="min-h-11 rounded px-3 text-sm text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-50">{pending === record.id ? '삭제 중' : '삭제'}</button>
        </article>)}
    </div>
}
