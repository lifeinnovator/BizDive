'use client'

import { useState } from 'react'
import Link from 'next/link'

const examples = {
    sales: {
        label: 'AI 경영컨설팅', background: '기업용 소프트웨어를 판매하는 대표의 고민', question: '시범 도입 반응은 좋은데 유료 전환이 늦어지고 있어요.', purpose: 'sales',
        steps: [
            ['기업 이해', '제품을 써 본 직원의 만족도와 구매 담당자의 승인 기준은 다를 수 있습니다.'],
            ['문제 분석', '고객과 유료 전환 기준을 합의하셨나요? 이 기준을 알아야 무엇을 입증할지 정할 수 있습니다.'],
            ['실행안', '다음 미팅에서 “유료 전환을 결정하려면 어떤 결과를 확인해야 하나요?”라고 물어보세요.'],
            ['성장 관리', '합의한 기준을 한 줄로 정리하고, 시범 이용이 끝나기 전에 고객과 함께 결과를 검토할 날짜를 잡으세요.'],
        ],
    },
    startup: {
        label: 'AI 창업멘토링', background: '동네 카페의 재고 관리를 돕고 싶은 예비창업자의 고민', question: '첫 고객을 어떻게 만나야 할까요?', purpose: 'startup',
        steps: [
            ['기업 이해', '재료를 직접 주문하는 카페 사장님부터 만나 보세요. 발주와 폐기 과정의 불편을 구체적으로 들을 수 있습니다.'],
            ['문제 분석', '“최근 재료가 남아 버리거나 부족해서 못 판 날이 있었나요?”라고 묻고 그날 발주량을 어떻게 정했는지 들어보세요.'],
            ['실행안', '발주량을 정하기 어렵다면 재료 한 가지의 사용량과 잔량을 함께 기록해 다음 주문량을 정해 보세요.'],
            ['성장 관리', '사장님이 다시 써 보고 싶다면 다음 체험 일정을 잡으세요. 기록이 번거롭다면 어떤 항목을 줄일지 먼저 물어보세요.'],
        ],
    },
} as const

export default function FounderExperience({ ai = false }: { ai?: boolean }) {
    const [selected, setSelected] = useState<keyof typeof examples>('sales')
    const example = examples[selected]
    return <section id="example" className="scroll-mt-20 bg-indigo-50">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 md:py-24">
            <p className="mb-3 text-sm font-bold text-indigo-700">{ai ? 'AI 상담 예시 · 클로즈베타' : 'AI 상담 예시 · 출시 준비 중'}</p>
            <div className="grid gap-8 md:grid-cols-2 md:gap-14">
                <div>
                    <h2 className="text-3xl font-bold leading-snug tracking-tight text-indigo-950 sm:text-4xl">어떻게 상담하나요?</h2>
                    <p className="mt-4 leading-relaxed text-slate-700">AI가 고민과 함께 직접 선택하신 진단 결과를 살펴보고, 판단에 필요한 정보만 더 묻는 방식입니다. 두 가지 가상 사례로 미리 확인해 보세요.</p>
                    <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="가상 상담 사례 선택">
                        {(Object.keys(examples) as (keyof typeof examples)[]).map(key => <button key={key} type="button" aria-pressed={selected === key} onClick={() => setSelected(key)} className={`min-h-11 rounded-full border px-3 text-sm sm:px-5 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 ${selected === key ? 'border-indigo-900 bg-indigo-900 text-white' : 'border-indigo-200 bg-white text-indigo-900'}`}>{examples[key].label}</button>)}
                    </div>
                    <p aria-live="polite" className="mt-5 text-sm leading-relaxed text-slate-600">{example.background}</p>
                    <p className="mt-6 rounded-xl border border-indigo-100 bg-white p-5 text-lg font-bold leading-relaxed text-indigo-950">“{example.question}”</p>
                    <Link href={`/consultation/apply?purpose=${example.purpose}`} prefetch={false} className="mt-4 inline-flex min-h-11 items-center font-bold text-indigo-700 underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700">같은 주제로 전문가에게 문의</Link>
                </div>
                <ol className="space-y-5" aria-label={`${example.label} 가상 상담 흐름`}>
                    {example.steps.map(([title, description], index) => <li className="flex gap-4" key={title}>
                        <span className="font-bold text-indigo-700" aria-hidden>0{index + 1}</span>
                        <div><h3 className="text-lg font-bold text-slate-900">{title}</h3><p className="mt-1 leading-relaxed text-slate-600">{description}</p></div>
                    </li>)}
                </ol>
            </div>
        </div>
    </section>
}
