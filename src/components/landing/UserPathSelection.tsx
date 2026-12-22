import Link from 'next/link'
import { ArrowUpRight, ChartNoAxesCombined, FileText, Sprout, MessageSquare } from 'lucide-react'

export default function UserPathSelection({ member }: { member: boolean }) {
    const paths = [
        { icon: ChartNoAxesCombined, title: '우리 기업을 점검하고 싶어요', description: '업력과 업종에 맞춰 진단하고, 결과를 MY BizDive에 저장해 다시 확인하세요.', href: member ? '/diagnosis' : '/onboarding', action: '7D 기업진단 시작' },
        { icon: MessageSquare, title: '영업과 고객 확보가 고민이에요', description: '고객을 찾는 단계부터 견적을 보낸 뒤까지, 영업 과정에서 막히는 지점을 함께 살펴봅니다.', href: '/consultation/apply?purpose=sales', action: '영업 상담 문의' },
        { icon: FileText, title: '사업계획서·IR 검토가 필요해요', description: '투자 유치나 지원사업 신청 등 검토 목적을 알려주세요. 신청할 때 자료를 첨부할 필요는 없습니다.', href: '/consultation/apply?purpose=document', action: '자료 검토 상담 신청' },
        { icon: Sprout, title: '창업 아이디어를 검증하고 싶어요', description: '예상 고객과 해결하려는 문제를 중심으로 창업 준비 과정에서 막히는 부분을 상담하세요.', href: '/consultation/apply?purpose=startup', action: '창업 멘토링 문의' },
    ]
    return (
        <section id="services" className="scroll-mt-20 bg-white">
            <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-24">
                <h2 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">어떤 고민이 있으신가요?</h2>
                <p className="mt-4 leading-relaxed text-slate-600">어디부터 점검할지 막막하면 7D 기업진단을 시작하세요. 고민이 분명하면 진단 없이도 전문가 상담을 신청할 수 있습니다.</p>
                <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {paths.map(({ icon: Icon, href, title, description, action }) => (
                        <Link key={href} href={href} prefetch={false} className="group flex flex-col rounded-2xl border border-slate-200 p-6 transition hover:border-indigo-400 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-700">
                            <Icon className="mb-6 text-indigo-700" size={28} aria-hidden />
                            <h3 className="text-xl font-bold leading-snug sm:min-h-[2.75em] tracking-tight text-slate-900">{title}</h3>
                            <p className="mb-7 mt-3 leading-relaxed text-slate-600">{description}</p>
                            <span className="mt-auto flex items-center gap-2 font-bold text-indigo-700">{action}<ArrowUpRight size={18} aria-hidden /></span>
                        </Link>
                    ))}
                </div>
            </div>
        </section>
    )
}
