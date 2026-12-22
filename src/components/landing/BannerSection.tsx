import Link from 'next/link'

export default function BannerSection({ member }: { member: boolean }) {
    return (
        <aside className="border-y border-slate-200 bg-white px-5 py-10 text-center">
            <h2 className="text-xl font-bold tracking-tight text-indigo-950">이미 진단을 마치셨나요?</h2>
            <p className="my-2 text-slate-600">MY BizDive에서 저장한 리포트를 다시 열고 기업정보를 관리하세요.</p>
            <Link href={member ? "/dashboard#history" : "/login?next=%2Fdashboard%23history"} prefetch={false} className="inline-flex min-h-11 items-center font-bold text-indigo-700 underline underline-offset-4">내 진단 이력 보기</Link>
        </aside>
    )
}
