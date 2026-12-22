import Link from 'next/link'

export default function FounderExperience() {
    return (
        <section id="example" className="scroll-mt-20 bg-indigo-50">
            <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 md:grid-cols-2 md:py-24">
                <div>
                    <p className="mb-4 text-sm font-bold text-indigo-700">가상 기업 활용 사례 · 기업 고객 대상 서비스</p>
                    <h2 className="text-3xl font-bold leading-snug tracking-tight text-indigo-950 sm:text-4xl">“제품 시연 반응은 좋은데<br />왜 계약으로 이어지지 않을까요?”</h2>
                    <Link className="mt-5 inline-flex min-h-11 items-center font-bold text-indigo-700 underline underline-offset-4" href="/consultation/apply?purpose=sales" prefetch={false}>영업 고민 상담 신청</Link>
                </div>
                <ol className="space-y-6">
                    {[
                        ['진단에서 단서 찾기', '제품이 주는 가치는 분명했지만, 실제로 누가 예산을 결정하는지 확인하지 못했습니다.'],
                        ['상담할 질문 좁히기', '최근 견적을 보낸 한 고객을 떠올려 보세요. 구매 담당자가 다음 단계로 넘어가기 위해 어떤 정보를 요청했나요?'],
                        ['다음 미팅에서 확인하기', '담당자에게 구매 결정 기준을 묻고, 그 기준에 맞춰 제안서를 보완한 뒤 다음 협의 날짜를 정합니다.'],
                    ].map(([title, description], index) => <li className="flex gap-4" key={title}>
                        <span className="font-bold text-indigo-600" aria-hidden>0{index + 1}</span>
                        <div><h3 className="text-lg font-bold text-slate-900">{title}</h3><p className="mt-1 leading-relaxed text-slate-600">{description}</p></div>
                    </li>)}
                </ol>
            </div>
        </section>
    )
}
