import Link from 'next/link'
import Image from 'next/image'
import { ArrowUpRight } from 'lucide-react'

export default function NavigationBar({ member }: { member: boolean }) {
    return (
        <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur">
            <nav aria-label="주 메뉴" className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:h-20 sm:px-8">
                <Link href="/" aria-label="BizDive 홈">
                    <Image src="/BizDive_Logo_Confirm.png" alt="BizDive" width={180} height={48} priority className="w-28 sm:w-40" />
                </Link>
                <div className="hidden gap-9 text-[15px] font-semibold text-slate-700 lg:flex">
                    <a className="hover:text-indigo-700" href="#services">고민별 서비스</a>
                    <a className="hover:text-indigo-700" href="#example">AI 상담 예시</a>
                    <a className="hover:text-indigo-700" href="#institutions">지원기관 안내</a>
                    <a className="hover:text-indigo-700" href="#faq">자주 묻는 질문</a>
                </div>
                <Link href="/dashboard" prefetch={false} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-indigo-950 px-3 text-[13px] font-bold text-white hover:bg-indigo-800 sm:px-5 sm:text-sm">
                    {member ? 'MY BizDive' : 'MY BizDive 로그인'} <ArrowUpRight size={16} aria-hidden />
                </Link>
            </nav>
        </header>
    )
}
