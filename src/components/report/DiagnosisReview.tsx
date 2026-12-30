import { questionDisplay } from '@/utils/questionDisplay'
import { reviewQuestions, type ReviewQuestion } from '@/utils/diagnosisReview'

type Review = ReturnType<typeof reviewQuestions>

export function DiagnosisReview({ review, fallback, unavailable }: {
    review: Review
    fallback: string
    unavailable?: string
}) {
    if (!review) return <div className="mb-6 text-sm leading-relaxed">
        {unavailable && <p className="mb-2">{unavailable}</p>}
        <h3 className="mb-2 font-bold text-emerald-300 print:text-slate-900">다음 점검 제안</h3>
        <p>{fallback}</p>
    </div>

    const { actions, groups } = review
    const unchecked = groups.filter(group => group.items.length)
    return <section className="mb-6 space-y-3 break-keep text-sm leading-relaxed [overflow-wrap:anywhere]">
        {actions.length > 0 && <>
            <h3 className="font-bold text-emerald-300 print:text-slate-900">다음에 해 볼 일 {actions.length}개</h3>
            <ol className="list-decimal space-y-2 pl-5">
                {actions.map(q => <li key={q.id}><strong>{q.name}</strong> · {questionDisplay(q.content)}</li>)}
            </ol>
        </>}
        {unchecked.length === 0 && <p>모든 문항을 체크하셨습니다.</p>}
        {unchecked.map(group => <details key={group.name} className="print:hidden">
            <summary className="cursor-pointer py-2 font-semibold">{group.name} · 체크하지 않은 문항 {group.items.length}개</summary>
            <ul className="list-disc space-y-2 pl-5">
                {group.items.map(q => <li key={q.id}>{questionDisplay(q.content)}</li>)}
            </ul>
        </details>)}
    </section>
}
