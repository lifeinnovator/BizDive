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
import { businessAges, businessSectors, diagnosisFocus, knownCode } from '@/lib/business-profile'
import typography from '../service-font.module.css'

function choiceStyle(selected: boolean) {
    const colors = selected
        ? 'border-[var(--bd-action)] bg-[var(--bd-selected)] text-[var(--bd-hover)] ring-1 ring-inset ring-[var(--bd-action)]'
        : 'border-[var(--bd-field)] hover:bg-[var(--bd-base)]'
    return `flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2.5 text-sm font-bold focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--bd-action)] ${colors}`
}

export default function OnboardingPage() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [editing, setEditing] = useState(false)
    const [ready, setReady] = useState(false)
    const [owner, setOwner] = useState<string | null>(null)
    const [formData, setFormData] = useState({
        company_name: '',
        stage: '',
        business_sector: '',
        industry: '',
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
                const { data: profile, error } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .maybeSingle()
                if (error) throw error

                if (profile) {
                    setFormData(prev => ({
                        ...prev,
                        company_name: profile.company_name || '',
                        user_name: profile.user_name || '',
                        user_title: profile.user_title || '',
                        stage: knownCode(businessAges, profile.stage),
                        business_sector: knownCode(businessSectors, profile.business_sector),
                        industry: knownCode(diagnosisFocus, profile.industry),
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

    const canSubmit = ready && !loading && formData.company_name.trim() &&
        knownCode(businessAges, formData.stage) && knownCode(businessSectors, formData.business_sector) &&
        knownCode(diagnosisFocus, formData.industry)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!canSubmit) return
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
                        company_name: formData.company_name.trim(), stage: formData.stage,
                        business_sector: formData.business_sector,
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
                    company_name: formData.company_name.trim(),
                    business_sector: formData.business_sector,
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
        <div className={`${typography.service} min-h-screen bg-[var(--bd-base)] text-[var(--bd-ink)] px-3 py-6 sm:px-6 sm:py-10 break-keep [overflow-wrap:anywhere]`}>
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
                        기업 정보
                    </h1>
                    <p className="text-sm leading-relaxed text-[var(--bd-text)]">
                        {editing ? '저장 후 MY BizDive로 돌아갑니다. 이전 진단 점수는 유지됩니다.' : '창업을 준비 중이라면 임시 기업명을 적어도 됩니다.'}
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
                                disabled={!ready || loading}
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
                                disabled={!ready || loading}
                                value={formData.user_title}
                                onChange={handleChange}
                                placeholder="예: 대표이사"
                                className="block w-full min-h-12 rounded-xl border border-[var(--bd-field)] bg-white text-base px-4 py-2.5 placeholder:text-[var(--bd-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bd-action)]"
                            />
                        </div>

                        <div className="h-px bg-[var(--bd-edge)] w-full" />

                        <fieldset className="min-w-0" disabled={!ready || loading}>
                            <legend className="mb-2 text-sm font-bold">창업한 지 얼마나 됐나요? <span className="text-[var(--bd-action)]">*</span></legend>
                            <div className="grid grid-cols-2 gap-2">
                                {Object.entries(businessAges).map(([code, label]) => (
                                    <label key={code} className={choiceStyle(formData.stage === code)}>
                                        <input type="radio" name="stage" value={code} required checked={formData.stage === code} onChange={handleChange} className="h-4 w-4 shrink-0 accent-[var(--bd-action)]" />
                                        {label}
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <div>
                            <label htmlFor="business_sector" className="mb-2 block text-sm font-bold">주요 업종 <span className="text-[var(--bd-action)]">*</span></label>
                            <select id="business_sector" name="business_sector" required disabled={!ready || loading}
                                value={formData.business_sector} onChange={handleChange}
                                className="block w-full min-h-12 rounded-xl border border-[var(--bd-field)] bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-[var(--bd-action)]">
                                <option value="" disabled>주요 업종을 선택해 주세요</option>
                                {Object.entries(businessSectors).map(([code, label]) => (
                                    <option key={code} value={code}>{label}</option>
                                ))}
                            </select>
                        </div>

                        <fieldset className="min-w-0" disabled={!ready || loading}>
                            <legend className="text-sm font-bold">어떤 사업을 진단할까요? <span className="text-[var(--bd-action)]">*</span></legend>
                            <p className="mt-1 mb-3 text-sm leading-relaxed text-[var(--bd-text)]">
                                7D 문항은 업종과 진단 분야에 따라 달라집니다. 교육업이라도 학습 앱은 소프트웨어, 강의는 교육을 선택하세요. 기타·미정은 기본 문항으로 진행합니다.
                            </p>
                            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
                                {Object.entries(diagnosisFocus).map(([code, label]) => (
                                    <label key={code} className={choiceStyle(formData.industry === code)}>
                                        <input type="radio" name="industry" value={code} required checked={formData.industry === code} onChange={handleChange} className="h-4 w-4 shrink-0 accent-[var(--bd-action)]" />
                                        {label}
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <div className="pt-2">
                            <button
                                type="submit"
                                disabled={!canSubmit}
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
