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
                <strong className="text-base tracking-tight text-indigo-950 sm:text-lg">7D 기업진단 리포트</strong>
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">가상 기업 예시</span>
            </figcaption>
            <svg className="mx-auto block w-full max-w-[370px]" viewBox="0 0 360 270" role="img" aria-label="예시 그래프. 해결 가치가 가장 높고 비즈니스 모델은 추가 점검이 필요합니다.">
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
            <div className="rounded-xl bg-indigo-50 px-4 py-3 text-sm leading-relaxed">
                <strong className="text-indigo-700">우선 점검할 영역 · 비즈니스 모델</strong>
                <p className="mt-1 text-slate-800">관심을 보인 고객이 구매를 결정하는 조건을 확인해 보세요.</p>
            </div>
        </figure>
    )
}

export default function Hero({ member }: { member: boolean }) {
    return (
        <section className="border-b border-indigo-100 bg-gradient-to-br from-white via-slate-50 to-indigo-100/80">
            <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:py-20">
                <div>
                    <p className="mb-5 flex items-center gap-3 text-sm font-bold text-indigo-700"><span className="h-0.5 w-8 bg-indigo-600" />기업진단과 경영 컨설팅</p>
                    <h1 className="text-[clamp(1.68rem,6vw,3.6rem)] font-extrabold leading-[1.24] tracking-[-0.055em] text-slate-950 lg:text-[clamp(2.5rem,4vw,3.6rem)]">
                        우리 기업의 현재를<br />파악하고, <span className="text-indigo-700">다음 성장<br />전략을 찾으세요.</span>
                    </h1>
                    <p className="mt-6 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
                        7가지 경영 영역에서 강점과 보완점을 확인하세요.<br className="hidden sm:block" /> 고민이 뚜렷하다면 전문가 상담부터 신청할 수 있습니다.
                    </p>
                    <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                        <Link href={member ? '/dashboard' : '/onboarding'} prefetch={false} className="inline-flex min-h-14 items-center justify-center gap-3 rounded-xl bg-indigo-700 px-6 font-bold text-white shadow-md hover:bg-indigo-800">
                            {member ? 'MY BizDive 이어가기' : '무료 기업진단 시작'} <ArrowRight size={18} aria-hidden />
                        </Link>
                        <Link href="/consultation/apply" prefetch={false} className="inline-flex min-h-14 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 font-bold text-slate-800 hover:border-indigo-600">전문가 상담 신청</Link>
                    </div>
                    <Link href="/enterprise-diagnosis" prefetch={false} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700 underline underline-offset-4 hover:text-indigo-700"><ClipboardList size={16} aria-hidden />지원사업 배정 진단 바로가기</Link>
                </div>
                <ReportSample />
            </div>
        </section>
    )
}
