'use client'

import Link from 'next/link'

export default function ConsultantBanner() {
    return (
        <div className="bg-indigo-950 text-white rounded-xl p-8 text-center my-10 shadow-lg print:hidden">
            <h2 className="text-xl md:text-2xl font-bold mb-2 tracking-tight break-keep">
                진단에서 발견한 고민을 상담해 보세요.
            </h2>
            <p className="text-indigo-200/90 mb-6 text-sm md:text-base font-medium">
                상담받고 싶은 영역과 질문을 알려주세요. 진단 결과는 자동으로 첨부되지 않습니다.
            </p>
            <Link href="/consultation/apply?from=report" className="inline-flex min-h-11 items-center rounded-lg bg-white px-6 text-sm font-bold text-indigo-900 hover:bg-indigo-50">전문가 상담 신청</Link>
        </div>
    )
}
