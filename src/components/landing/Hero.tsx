import Link from 'next/link'
import { ArrowRight, ClipboardList } from 'lucide-react'

const example = [
    ['시장 기회', 78], ['문제 정의', 85], ['해결 가치', 90], ['실행 역량', 68],
    ['기술/구현', 73], ['비즈니스 모델', 40], ['성장 전략', 62],
] as const

function point(index: number, value: number) {
    const angle = index * Math.PI * 2 / example.length
    return [180 + Math.sin(angle) * value, 135 - Math.cos(angle) * value].map(n => Math.round(n * 10) / 10)
}

function ReportSample() {
    return (
        <figure className="mx-auto w-full max-w-[470px] rounded-3xl border border-indigo-100 bg-white p-4 shadow-[0_24px_75px_-28px_#3730a345] sm:p-7">
            <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <strong className="text-base tracking-tight text-indigo-950 sm:text-lg">7D 기업경영진단</strong>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">가상 기업 예시</span>
            </figcaption>
            <svg className="mx-auto block w-full max-w-[345px]" viewBox="0 0 360 270" role="img" aria-label="예시 그래프. 해결 가치가 가장 높고 비즈니스 모델은 추가 점검이 필요합니다.">
                {[100, 80, 60, 40, 20].map(r => <polygon key={r} points={example.map((_, i) => point(i, r)).join(' ')} fill="#f7f9ff" stroke="#dbe1f5" />)}
                {example.map(([name], i) => {
                    const [x, y] = point(i, 100)
                    const [tx, ty] = point(i, i === 5 || i === 2 ? 137 : 122)
                    return <g key={name}>
                        <line x1={180} y1={135} x2={x} y2={y} stroke="#dbe1f5" />
                        <text x={tx} y={ty + 5} fontSize={14} textAnchor="middle" fontWeight={650} fill={i === 5 ? '#4338ca' : '#475569'}>{name}</text>
                    </g>
                })}
                <polygon points={example.map(([, value], i) => point(i, value)).join(' ')} fill="#6366f12e" stroke="#4f46e5" strokeWidth={2.5} />
                {example.map(([name, value], i) => {
                    const [x, y] = point(i, value)
                    return <circle key={name} cx={x} cy={y} r={5} fill="#4f46e5" stroke="white" strokeWidth={2} />
                })}
            </svg>
            <div className="rounded-xl bg-indigo-50 px-4 pb-1 pt-3 text-sm leading-relaxed">
                <strong className="text-indigo-700">비즈니스 모델 · 유료 전환</strong>
                <p className="mt-1 text-base font-bold text-slate-900">“시범 도입 후 왜 유료 계약으로 이어지지 않을까요?”</p>
                <a href="#example" className="mt-1 inline-flex min-h-11 items-center gap-2 font-bold text-indigo-700 hover:underline">상담 예시 보기 <ArrowRight size={16} aria-hidden /></a>
            </div>
        </figure>
    )
}

export default function Hero({ member, ai = false }: { member: boolean; ai?: boolean }) {
    return (
        <section aria-labelledby="service-title" className="border-b border-indigo-100 bg-gradient-to-br from-white via-slate-50 to-indigo-100/80">
            <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-10 sm:px-8 sm:py-14 lg:grid-cols-[1.2fr_1fr] lg:py-16">
                <div>
                    <h1 id="service-title" className="text-[min(9.5vw,3.75rem)] font-bold leading-[1.23] tracking-[-0.055em] text-slate-950 lg:text-[min(4.6vw,3.75rem)]">
                        우리 회사, <span className="block text-indigo-700">지금 무엇부터 할까요?</span>
                    </h1>
                    <p className="mt-6 max-w-[550px] text-base leading-relaxed text-slate-700 sm:text-xl sm:leading-relaxed">
                        비즈다이브는 기업 대표와 예비창업자를 위한{' '}
                        <span className="block"><strong className="text-slate-900">AI 경영컨설팅 &amp; 창업멘토링 서비스</strong>입니다.</span>{' '}
                        <span className="block text-balance">사업의 현황을 진단하고, 무엇부터 실행할지 함께 정합니다.</span>
                    </p>
                    <div className="mt-7 flex flex-col gap-3 min-[440px]:flex-row">
                        <Link href={member ? '/dashboard' : '/onboarding'} prefetch={false} className="inline-flex min-h-14 items-center justify-center gap-3 rounded-xl bg-indigo-700 px-5 font-bold text-white shadow-md hover:bg-indigo-800">
                            {member ? 'MY BizDive 이어가기' : '무료 기업진단 시작'} <ArrowRight size={18} aria-hidden />
                        </Link>
                        <a href={ai ? "/ai-mentor" : "#services"} className="inline-flex min-h-14 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 font-bold text-slate-800 hover:border-indigo-600">{ai ? "AI 상담 시작하기" : "컨설팅 알아보기"}</a>
                    </div>
                    <p className="mt-4 text-sm leading-relaxed text-slate-600">
                        {ai ? "클로즈베타에서 영업과 첫 고객 확보를 상담할 수 있습니다. " : "AI 상담은 출시 준비 중입니다. 지금은 "}<Link href="/consultation/apply" prefetch={false} className="font-bold text-indigo-700 underline underline-offset-4">전문가 상담</Link>을 신청할 수 있습니다.
                    </p>
                    <Link href="/enterprise-diagnosis" prefetch={false} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700 hover:text-indigo-700">
                        <ClipboardList size={16} aria-hidden />지원사업 배정 진단 바로가기<ArrowRight size={14} aria-hidden />
                    </Link>
                </div>
                <ReportSample />
            </div>
        </section>
    )
}
