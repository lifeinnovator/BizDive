'use client'

import { useState, useEffect } from 'react'
import { serviceReturn } from '@/lib/service-return'
import { createClient } from '@/lib/supabase'
import { auth, db } from '@/lib/firebase'
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function OnboardingPage() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [editing, setEditing] = useState(false)
    const [ready, setReady] = useState(false)
    const [owner, setOwner] = useState<string | null>(null)
    const [formData, setFormData] = useState({
        company_name: '',
        stage: 'P',
        industry: 'I',
        user_name: '',
        user_title: '',
        email: ''
    })

    useEffect(() => {
        const init = async () => {
            await auth.authStateReady()
            const supabase = createClient()
            const { data: { user } } = await supabase.auth.getUser()

            const edit = new URLSearchParams(window.location.search).get('from') === 'dashboard'
            if (edit && !user) {
                window.location.replace('/login?next=%2Fonboarding%3Ffrom%3Ddashboard')
                return
            }
            setEditing(edit)
            if (user) {
                setOwner(user.id)
                // Fetch profile
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .single()

                if (profile) {
                    setFormData(prev => ({
                        ...prev,
                        company_name: profile.company_name || '',
                        user_name: profile.user_name || '',
                        user_title: profile.user_title || '',
                        stage: profile.stage || 'P',
                        industry: profile.industry || 'I',
                        email: user.email || ''
                    }))
                } else {
                    setFormData(prev => ({
                        ...prev,
                        email: user.email || ''
                    }))
                }
            } else {
                // Check Session Storage for Guest Info from Login Page
                const guestDataStr = sessionStorage.getItem('bizdive_guest')
                if (guestDataStr) {
                    const guestData = JSON.parse(guestDataStr)
                    setFormData(prev => ({
                        ...prev,
                        user_name: guestData.username || '',
                        email: guestData.email || ''
                    }))
                }
            }
        }
        init().then(() => setReady(true)).catch(() => alert('로그인 상태를 확인하지 못했습니다. 새로고침해 주세요.'))
    }, [])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setFormData({ ...formData, [e.target.name]: e.target.value })
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setLoading(true)

        try {
            const current = auth.currentUser
            if (!ready || (current?.uid ?? null) !== owner) {
                alert('로그인 상태가 변경됐습니다. 새로고침 후 다시 시도해 주세요.')
                return
            }
            if (current) {
                const ref = doc(db, 'profiles', current.uid)
                await runTransaction(db, async tx => {
                    const previous = await tx.get(ref)
                    const fields = {
                        company_name: formData.company_name, stage: formData.stage,
                        industry: formData.industry, user_name: formData.user_name,
                        user_title: formData.user_title, updated_at: new Date().toISOString(),
                        ...(current.email ? { email: current.email } : {}),
                    }
                    if (previous.exists()) tx.update(ref, fields)
                    else tx.set(ref, { ...fields, id: current.uid, role: 'user', group_id: null, project_id: null, created_at: serverTimestamp() })
                })
                const next = serviceReturn(new URLSearchParams(window.location.search).get('next'))
                const assigned = next === '/enterprise-diagnosis' || next.startsWith('/diagnosis?')
                window.location.href = editing ? '/dashboard' : assigned ? next : '/diagnosis'
            } else {
                // Guest User -> Save to Session -> Diagnosis
                sessionStorage.setItem('bizdive_guest', JSON.stringify({
                    username: formData.user_name,
                    email: formData.email,
                    company_name: formData.company_name,
                    user_title: formData.user_title,
                    stage: formData.stage,
                    industry: formData.industry,
                    timestamp: new Date().toISOString()
                }))

                router.refresh()
                // Use hard reload to ensure server-side data is picked up correctly
                window.location.href = '/diagnosis'
            }
        } catch {
            alert('기업정보를 저장하지 못했습니다. 로그인 상태를 확인한 후 다시 시도해 주세요.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-[var(--bd-base)] text-[var(--bd-ink)] px-3 py-6 sm:px-6 sm:py-10 break-keep [overflow-wrap:anywhere]">
            <div className="mx-auto w-full max-w-lg relative">
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => editing ? router.push('/dashboard') : router.back()}
                    className="absolute top-0 left-0 h-11 w-11 hover:bg-[var(--bd-selected)] rounded-xl focus-visible:ring-2 focus-visible:ring-[var(--bd-action)]"
                    aria-label="이전 화면으로 돌아가기"
                >
                    <ArrowLeft className="h-5 w-5 text-slate-500" />
                </Button>

                <div className="flex flex-col items-center text-center mb-5">
                    <div className="relative w-36 h-11 mb-4">
                        <Image
                            src="/BizDive_Logo_Confirm.png"
                            alt="BizDive"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <h1 className="text-2xl font-bold leading-snug tracking-tight mb-2">
                        기업 정보를 확인해주세요.
                    </h1>
                    <p className="text-sm leading-relaxed text-[var(--bd-text)]">
                        {editing ? '저장 후 MY BizDive로 돌아갑니다. 이전 진단 점수는 유지됩니다.' : '진단에 사용할 기업 정보를 선택해 주세요.'}
                    </p>
                </div>
            </div>

            <div className="mx-auto w-full max-w-lg">
                <div className="bg-[var(--bd-paper)] py-6 px-4 sm:p-8 rounded-[18px] shadow-[var(--bd-shadow)] border border-[var(--bd-edge)]">
                    <form className="space-y-5" onSubmit={handleSubmit}>

                        {/* Company Name */}
                        <div className="space-y-2">
                            <label htmlFor="company_name" className="block text-sm font-bold text-[var(--bd-ink)]">
                                기업명 <span className="text-[var(--bd-action)] ml-1">*</span>
                            </label>
                            <input
                                type="text"
                                name="company_name"
                                id="company_name"
                                required
                                value={formData.company_name}
                                onChange={handleChange}
                                placeholder="예: (주)비즈다이브"
                                className="block w-full min-h-12 rounded-xl border border-[var(--bd-field)] bg-white text-base px-4 py-2.5 placeholder:text-[var(--bd-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bd-action)]"
                            />
                        </div>

                        {/* Optional Job Title */}
                        <div className="space-y-2">
                            <label htmlFor="user_title" className="text-sm font-bold text-[var(--bd-ink)] flex items-center justify-between">
                                직함 <span className="text-[var(--bd-text)] font-normal text-sm">선택</span>
                            </label>
                            <input
                                type="text"
                                name="user_title"
                                id="user_title"
                                value={formData.user_title}
                                onChange={handleChange}
                                placeholder="예: 대표이사"
                                className="block w-full min-h-12 rounded-xl border border-[var(--bd-field)] bg-white text-base px-4 py-2.5 placeholder:text-[var(--bd-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bd-action)]"
                            />
                        </div>

                        <div className="h-px bg-[var(--bd-edge)] w-full" />

                        {/* Growth Stage - Card Grid */}
                        <fieldset className="min-w-0">
                            <legend className="mb-2 text-sm font-bold text-[var(--bd-ink)]">
                                성장 단계 <span className="text-[var(--bd-action)] ml-1">*</span>
                            </legend>
                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    { id: 'P', label: '예비창업', sub: 'Pre-Startup' },
                                    { id: 'E', label: '초기창업', sub: '3년 이내' },
                                    { id: 'V', label: '도약/벤처', sub: '7년 이내' },
                                    { id: 'M', label: '중소/중견', sub: '8년 이상' },
                                ].map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setFormData({ ...formData, stage: item.id })}
                                        aria-pressed={formData.stage === item.id}
                                        className="flex min-h-12 flex-col items-center justify-center rounded-xl border border-[var(--bd-field)] py-2.5 px-1 text-sm hover:bg-[var(--bd-base)] aria-pressed:border-[var(--bd-action)] aria-pressed:bg-[var(--bd-selected)] aria-pressed:text-[var(--bd-hover)] aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-[var(--bd-action)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bd-action)]"
                                    >
                                        <span className="font-bold">
                                            {item.label}
                                        </span>
                                        <span className="mt-0.5 text-[13px] text-[var(--bd-text)]">
                                            {item.sub}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </fieldset>

                        {/* Industry - Card Grid */}
                        <fieldset className="min-w-0">
                            <legend className="mb-2 text-sm font-bold text-[var(--bd-ink)]">
                                산업 분야 <span className="text-[var(--bd-action)] ml-1">*</span>
                            </legend>
                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    { id: 'I', label: 'IT/SW/SaaS' },
                                    { id: 'H', label: '제조/하드웨어' },
                                    { id: 'L', label: '로컬/서비스/F&B' },
                                    { id: 'CT', label: '콘텐츠/IP' },
                                ].map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setFormData({ ...formData, industry: item.id })}
                                        aria-pressed={formData.industry === item.id}
                                        className="flex min-h-12 flex-col items-center justify-center rounded-xl border border-[var(--bd-field)] py-2.5 px-1 text-sm hover:bg-[var(--bd-base)] aria-pressed:border-[var(--bd-action)] aria-pressed:bg-[var(--bd-selected)] aria-pressed:text-[var(--bd-hover)] aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-[var(--bd-action)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bd-action)]"
                                    >
                                        <span className="font-bold">
                                            {item.label}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </fieldset>

                        <div className="pt-2">
                            <button
                                type="submit"
                                disabled={!ready || loading || !formData.company_name || !formData.stage || !formData.industry}
                                className="flex w-full min-h-12 justify-center items-center rounded-xl bg-[var(--bd-action)] py-3 px-4 text-base font-bold text-white enabled:hover:bg-[var(--bd-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bd-action)] disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        처리 중...
                                    </>
                                ) : (
                                    editing ? '기업정보 저장' : '진단 시작하기'
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
            
            <div className="mt-6 text-center">
                 <p className="text-xs text-[var(--bd-text)] font-medium">© 2026 BizDive. All rights reserved.</p>
            </div>
        </div>
    )
}
