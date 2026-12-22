import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

export default function BannerSection({ member }: { member: boolean }) {
    return (
        <aside className="border-y border-slate-200 bg-white px-5 py-12 sm:px-8">
            <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 md:flex-row md:items-center">
                <div>
                    <h2 className="text-2xl font-bold tracking-tight text-indigo-950">이전 진단에서 무엇이 달라졌을까요?</h2>
                    <p className="mt-2 leading-relaxed text-slate-600">MY BizDive에서 저장한 리포트를 다시 열고, 다음 진단에 쓸 기업정보를 관리하세요.</p>
                </div>
                <Link href={member ? "/dashboard#history" : "/login?next=%2Fdashboard%23history"} prefetch={false} className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl border border-indigo-200 px-5 font-bold text-indigo-700 hover:bg-indigo-50">
                    내 진단 이력 보기 <ArrowRight size={16} aria-hidden />
                </Link>
            </div>
        </aside>
    )
}
