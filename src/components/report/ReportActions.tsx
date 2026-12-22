'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Printer, MessageSquare, LogOut, Home, ClipboardCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export function PrintButton() {
    return (
        <Button
            variant="outline"
            onClick={() => window.print()}
            className="flex-1 sm:flex-none gap-2 px-3 sm:px-4 h-10 text-[13px] sm:text-sm"
        >
            <Printer className="h-4 w-4 shrink-0" />
            <span className="truncate">리포트 인쇄 / PDF 저장</span>
        </Button>
    )
}

export function ExpertRequestButton() {
    return (
        <Link href="/consultation/apply?from=report" className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-700 px-3 text-[13px] font-semibold text-white hover:bg-indigo-800 sm:flex-none sm:px-4 sm:text-sm">
            <MessageSquare className="h-4 w-4 shrink-0" />
            <span className="truncate">전문가 상담 신청</span>
        </Link>
    )
}

export function ReportHeaderActions() {
    const router = useRouter()
    const supabase = createClient()

    const handleLogout = async () => {
        await supabase.auth.signOut()
        window.location.replace('/login')
    }

    return (
        <div className="flex items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="sm" aria-label="지원사업 참여기업 진단" onClick={() => router.push('/enterprise-diagnosis')} className="px-2 sm:px-3">
                <ClipboardCheck className="h-5 w-5 sm:h-4 sm:w-4 sm:mr-2" />
                <span className="hidden sm:inline">지원사업 참여기업 진단</span>
            </Button>
            <Button variant="ghost" size="sm" aria-label="MY BizDive" onClick={() => router.push('/dashboard')} className="px-2 sm:px-3">
                <Home className="h-5 w-5 sm:h-4 sm:w-4 sm:mr-2" />
                <span className="hidden sm:inline">MY BizDive</span>
            </Button>
            <Button variant="ghost" size="sm" aria-label="로그아웃" onClick={handleLogout} className="px-2 sm:px-3 text-red-500 hover:text-red-600 hover:bg-red-50">
                <LogOut className="h-5 w-5 sm:h-4 sm:w-4 sm:mr-2" />
                <span className="hidden sm:inline">로그아웃</span>
            </Button>
        </div>
    )
}
