'use client'

import React, { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { businessAges, businessSectors, diagnosisFocus, optionLabel, specificSector } from '@/lib/business-profile'
import { auth } from '@/lib/firebase'
import { createUserWithEmailAndPassword, onAuthStateChanged } from 'firebase/auth'
import { confirmServerSession, recordRecentLogin } from '@/lib/auth-session-bridge'
import { submitPersonal } from '@/app/diagnosis/save-personal'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DiagnosisRadarChart from '@/components/report/RadarChart'
import { DiagnosisReview } from '@/components/report/DiagnosisReview'
import { reviewQuestions, type ReviewQuestion } from '@/utils/diagnosisReview'
import { getGradeInfo } from '@/data/feedback'
import { getPrescription } from '@/utils/roadmapEngine'
import { validScore } from '@/utils/diagnosisInterpretation'
import { PERSONAL_SCORING_VERSION, PERSONAL_DIMENSIONS, personalSelectionCount } from '@/lib/scoring-utils'
import { CheckCircle2, ArrowLeft, Loader2, Lock, Phone, X, User, Mail, Building2 } from 'lucide-react'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter
} from '@/components/ui/dialog'

interface PreviewData {
    questions?: ReviewQuestion[]
    answers: Record<string, boolean>
    totalScore: number
    sectionScores: Record<string, number>
    sectionMaxScores: Record<string, number>
    profile: {
        email?: string
        user_name?: string
        company_name?: string
        stage?: string
        industry?: string
        business_sector?: string
        user_title?: string
        [key: string]: unknown
    }
    isGuest: boolean
    userId: string
    round: number
    projectId: string | null
    scoringVersion?: string
    esgCount?: number
    sectorVersion?: string
    campaignId?: string
    templateVersionId?: string
    recordId?: string | null
    source?: string
    attempt?: string
    registration?: { user_name: string, user_title: string, company_name: string, business_sector?: string }
    saveError?: string
    login?: boolean
}

const DIMENSION_KR: Record<string, string> = {
    D1: '시장 기회', D2: '문제 정의', D3: '해결 가치', D4: '실행 역량', D5: '기술/구현', D6: '비즈니스 모델', D7: '성장 전략'
}

export default function ReportPreviewPage() {
    const router = useRouter()
    const [data, setData] = useState<PreviewData | null>(null)
    const [isSaving, setIsSaving] = useState(false)

    // Registration modal state (for guest users)
    const [showRegisterModal, setShowRegisterModal] = useState(false)
    const [regPassword, setRegPassword] = useState('')
    const [regContact, setRegContact] = useState('')
    const [regName, setRegName] = useState('')
    const [regEmail, setRegEmail] = useState('')
    const [regCompany, setRegCompany] = useState('')
    const [regLoading, setRegLoading] = useState(false)
    const [regError, setRegError] = useState<string | null>(null)

    const registering = useRef(false)
    const pending = useRef(false)
    useEffect(() => {
        return onAuthStateChanged(auth, user => {
            if (registering.current) return
            try {
                const preview: PreviewData = JSON.parse(sessionStorage.getItem('bizdive_report_preview') || 'null')
                if (preview && (preview.isGuest ? !user : user && preview.userId === user.uid)) {
                    setData(preview)
                    return
                }
            } catch { /* Do not show a damaged or unrelated preview. */ }
            setData(null)
            router.replace('/diagnosis')
        })
    }, [router])

    if (!data) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
                    <p className="text-slate-500 font-medium">리포트를 불러오는 중...</p>
                </div>
            </div>
        )
    }

    const { totalScore, sectionScores, sectionMaxScores, profile, isGuest } = data
    const assigned = Boolean(data.campaignId || data.templateVersionId)
    const isMean = !assigned && data.scoringVersion === PERSONAL_SCORING_VERSION
    const esgCount = data.esgCount
    const stageInfo = getGradeInfo(
        totalScore, 
        sectionScores, 
        profile.stage || '',
        profile.industry || ''
    )
    const sectorLabel = !data.campaignId && data.sectorVersion === 'sector-v1' && optionLabel(businessSectors, specificSector(profile.business_sector))
    const profileStageLabel = optionLabel(businessAges, profile.stage) || profile.stage || '업력 미확인'
    const profileIndustryLabel = optionLabel(diagnosisFocus, profile.industry) || profile.industry || '분야 미확인'

    const updatePreview = (next: PreviewData) => {
        setData(next)
        sessionStorage.setItem('bizdive_report_preview', JSON.stringify(next))
    }

    const handleSaveResult = async (preview: PreviewData) => {
        if (pending.current || !auth.currentUser || auth.currentUser.uid !== preview.userId) return
        pending.current = true
        setIsSaving(true)
        try {
            if (!preview.recordId) {
                if (!preview.attempt || !preview.source || preview.scoringVersion !== PERSONAL_SCORING_VERSION) {
                    updatePreview({ ...preview, saveError: '이전 버전의 미리보기입니다. 새 진단을 시작하거나 MY BizDive에서 저장 내역을 확인해 주세요.' })
                    return
                }
                const result = await submitPersonal({
                    scoringVersion: preview.scoringVersion,
                    expectedUid: preview.userId, answers: preview.answers, round: preview.round,
                    attempt: preview.attempt, source: preview.source, registration: preview.registration,
                    stage: preview.profile.stage || '', industry: preview.profile.industry || '',
                })
                if (!result.recordId) {
                    updatePreview({ ...preview, saveError: result.error, login: result.login })
                    return
                }
            }
            sessionStorage.removeItem('bizdive_report_preview')
            sessionStorage.removeItem('bizdive_guest')
            // Discard the pre-login route cache after registration and the confirmed save.
            window.location.replace('/dashboard')
        } catch {
            setData({ ...preview, saveError: '저장 완료를 확인하지 못했습니다. 같은 화면에서 다시 저장해 주세요.' })
        } finally {
            setIsSaving(false)
            pending.current = false
        }
    }

    const handleRegisterAndSave = async () => {
        if (registering.current || auth.currentUser) return
        if (!data.attempt || !data.source || !data.isGuest) {
            setRegError('이전 버전의 미리보기입니다. 새 진단을 진행해 주세요.')
            return
        }
        if (regPassword.length < 6) {
            setRegError('비밀번호는 6자 이상이어야 합니다.')
            return
        }
        if (!regContact || !regCompany.trim() || !regEmail.trim()) {
            setRegError('회사명과 이메일, 연락처를 확인해 주세요.')
            return
        }
        registering.current = true
        setRegLoading(true)
        setRegError(null)
        let member: PreviewData | undefined
        try {
            const { user } = await createUserWithEmailAndPassword(auth, regEmail.trim(), regPassword)
            member = {
                ...data, isGuest: false, userId: user.uid,
                registration: {
                    user_name: regName, company_name: regCompany, user_title: profile.user_title || '',
                    ...(profile.business_sector ? { business_sector: profile.business_sector } : {}),
                },
            }
            updatePreview(member)
            setShowRegisterModal(false)
            setRegPassword('')
            await confirmServerSession(await user.getIdToken())
            try { recordRecentLogin(localStorage, 'email') } catch { /* Optional. */ }
            await handleSaveResult(member)
        } catch {
            if (member) {
                updatePreview({ ...member, login: true, saveError: '가입된 계정으로 다시 로그인한 뒤 이 결과를 저장해 주세요.' })
            } else {
                setRegError('가입을 확인하지 못했습니다. 입력 내용을 확인하고 이미 가입한 경우 기존 계정으로 로그인해 주세요.')
            }
        } finally {
            registering.current = false
            setRegLoading(false)
        }
    }

    const handleSaveClick = () => {
        if (isGuest) {
            // Initialize editable fields with current profile values
            setRegName(profile.user_name || '')
            setRegEmail(profile.email || '')
            setRegCompany(profile.company_name || '')
            setShowRegisterModal(true)
        } else {
            void handleSaveResult(data)
        }
    }

    return (
        <div className="min-h-screen bg-slate-50 pb-12 print:bg-white print:pb-0">
            {/* Nav Header — identical to report/[id]/page.tsx */}
            <header className="bg-white/80 backdrop-blur-md border-b sticky top-0 z-50 print:hidden">
                <div className="max-w-7xl mx-auto min-h-16 py-2 px-4 sm:px-6 lg:px-8 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <button onClick={() => router.back()} className="p-2 -ml-2 rounded-xl hover:bg-slate-100 transition-colors">
                            <ArrowLeft className="h-5 w-5 text-slate-600" />
                        </button>
                        <Link prefetch={false} href={isGuest ? "/" : "/dashboard"} className="min-w-0 flex flex-col hover:opacity-80 transition-opacity">
                            <h1 className="text-[16px] sm:text-[17px] font-bold text-slate-900 leading-tight flex items-center gap-2 sm:gap-3">
                                <img src="/BizDive_Logo_Confirm.png" alt="BizDive" className="h-6 sm:h-8 w-auto" />
                                <span className="sr-only sm:not-sr-only sm:border-l sm:border-gray-300 sm:pl-3">상세 진단 결과</span>
                            </h1>
                            <span className="text-[11px] text-slate-600 font-medium mt-0.5">
                                {profile.company_name} | {profile.user_name} | {new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}
                            </span>
                        </Link>
                    </div>
                </div>
            </header>

            {/* Registration Modal for Guest */}
            <Dialog open={showRegisterModal} onOpenChange={open => { if (!registering.current) setShowRegisterModal(open) }}>
                <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto border-slate-200 shadow-elevated rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-bold">진단 결과 저장 및 회원가입</DialogTitle>
                        <DialogDescription className="text-xs font-normal text-slate-500">
                            진단 결과를 저장하고 MY BizDive에서 관리하기 위해 정보를 확인해주세요.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-2">
                        <div className="space-y-2">
                            <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-500">성함</label>
                                <div className="relative">
                                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                    <Input
                                        type="text"
                                        placeholder="성함을 입력해주세요"
                                        className="pl-10 text-base font-medium"
                                        value={regName}
                                        onChange={(e) => setRegName(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-500">이메일</label>
                                <div className="relative">
                                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                    <Input
                                        type="email"
                                        placeholder="이메일 주소"
                                        className="pl-10 text-base font-medium"
                                        value={regEmail}
                                        onChange={(e) => setRegEmail(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-500">기업명</label>
                                <div className="relative">
                                    <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                    <Input
                                        type="text"
                                        placeholder="기업명을 입력해주세요"
                                        className="pl-10 text-base font-medium"
                                        value={regCompany}
                                        onChange={(e) => setRegCompany(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="border-t border-slate-100 pt-3 space-y-2">
                            <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-500">비밀번호 설정</label>
                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                    <Input
                                        type="password"
                                        placeholder="6자 이상 입력"
                                        className="pl-10 text-base font-medium"
                                        value={regPassword}
                                        onChange={(e) => setRegPassword(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="text-[11px] font-medium text-slate-500">연락처</label>
                                <div className="relative">
                                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                    <Input
                                        type="text"
                                        placeholder="010-0000-0000"
                                        className="pl-10 text-base font-medium"
                                        value={regContact}
                                        onChange={(e) => setRegContact(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>

                        {regError && (
                            <div className="text-destructive text-xs font-bold bg-destructive/5 p-3 rounded-xl flex items-center gap-2 border border-destructive/10">
                                <X className="h-4 w-4" />
                                {regError}
                            </div>
                        )}
                    </div>

                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="ghost" disabled={regLoading} onClick={() => setShowRegisterModal(false)} className="rounded-xl font-medium">취소</Button>
                        <Button
                            onClick={handleRegisterAndSave}
                            disabled={regLoading}
                            className="bg-indigo-700 text-white hover:bg-indigo-800 rounded-xl font-semibold h-11 px-6 shadow-lg shadow-slate-200"
                        >
                            {regLoading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    저장 중...
                                </>
                            ) : '회원가입 및 결과 저장'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 print:p-0 print:max-w-none">

                {/* Top Overview Card — exact copy from deployed version */}
                <div className="bg-white shadow rounded-xl overflow-hidden mb-8 border border-gray-100">
                    <div className="bg-gradient-to-r from-slate-900 to-slate-800 p-8 text-white">
                        <div className="md:flex md:items-start md:justify-between">
                            <div>
                                <div className="flex items-center gap-3 mb-2">
                                    <Badge variant="secondary" className="bg-white/20 text-white hover:bg-white/30 border-none text-xs">
                                        {assigned ? '기관 배점' : isMean ? '7영역 평균' : '저장 당시 기준'}
                                    </Badge>
                                    <Badge variant="outline" className="border-white/30 text-white hover:bg-white/10 text-xs">
                                        {profileStageLabel} | {sectorLabel && sectorLabel + ' | '}진단 분야 · {profileIndustryLabel}
                                    </Badge>
                                </div>
                                <h2 className="text-2xl font-bold tracking-tight mb-2">
                                    {stageInfo.stageName}
                                </h2>
                                <p className="text-slate-300 max-w-2xl text-[15px] opacity-90">
                                    {isMean ? '각 영역은 9문항, 100점 만점입니다. 총점은 일곱 영역의 평균으로 소수 첫째 자리까지 표시합니다.' : stageInfo.shortDesc}
                                </p>
                            </div>
                            <div className="mt-6 md:mt-0 text-right">
                                <span className="block text-xs text-slate-600 font-medium uppercase tracking-wider">종합 점수</span>
                                <div className="flex items-baseline justify-end gap-2">
                                    <span className="text-4xl font-extrabold text-white tracking-tight">{totalScore.toFixed(1)}</span>
                                    <span className="text-lg text-slate-600 font-medium">{isMean ? '/ 100.0' : ''}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="bg-slate-900 px-5 sm:px-8 py-8 text-slate-300 border-t">
                        <div className="flex items-center gap-2 text-white font-bold text-[16px] mb-6">
                            <CheckCircle2 className="w-5 h-5 text-indigo-200 print:text-indigo-800" />
                            상세 진단 결과
                        </div>

                        <div className="mb-6">
                            <h3 className="text-[14.5px] font-semibold text-indigo-200 print:text-indigo-800 mb-2">
                                현황 진단
                            </h3>
                            <p className="leading-relaxed text-[14px]">
                                {stageInfo.diagnosis}
                                    {isMean && esgCount != null && Number.isInteger(esgCount) && esgCount >= 0 && esgCount <= 7 &&
                                        <span className="mt-3 block text-sm text-slate-300 print:text-slate-700">지속가능경영 점검 {esgCount}/7 · 점수와 등급에 반영하지 않습니다.</span>}
                                    {isMean && <span className="mt-3 block text-sm text-slate-300 print:text-slate-700">S 90점 이상 · A 80점대 · B 70점대 · C 60점대 · D 60점 미만</span>}
                            </p>
                        </div>

                        <DiagnosisReview
                            review={isMean && data.questions ? reviewQuestions(data.questions, data.answers, sectionScores) : null}
                            fallback={stageInfo.suggestion}
                        />

                        {stageInfo.terms && stageInfo.terms.length > 0 && (
                            <>
                                <hr className="border-slate-700/60 my-5" />
                                <div className="space-y-1.5">
                                    {stageInfo.terms.map((term: string, idx: number) => (
                                        <p key={idx} className="text-[13px] text-slate-400">
                                            {term}
                                        </p>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">

                    {/* Left Column: Radar Chart */}
                    <div className="space-y-8 lg:space-y-10">
                        {/* Radar Chart */}
                        <Card className="shadow-lg border-gray-100/50 rounded-2xl h-fit overflow-hidden bg-white">
                            <CardHeader className="pb-4 border-b border-gray-50 bg-slate-50/30">
                                <CardTitle className="flex items-center justify-between">
                                    <div className="flex items-center gap-3 text-slate-800">
                                        <div className="p-2 bg-white rounded-xl shadow-sm border border-indigo-100 text-indigo-600">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z"></path></svg>
                                        </div>
                                        <span className="text-xl font-bold tracking-tight">7개 영역별 점수</span>
                                    </div>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="flex justify-center px-2 sm:px-6 py-10">
                                <DiagnosisRadarChart sectionScores={sectionScores} />
                            </CardContent>
                        </Card>
                    </div>

                    {/* Right Column: Detailed Feedback List */}
                    <Card className="shadow-lg border-gray-100/50 rounded-2xl h-fit bg-white">
                        <CardHeader className="pb-5 border-b border-gray-50 bg-slate-50/30">
                            <CardTitle className="flex items-center gap-2.5 text-slate-800">
                                <div className="p-1.5 bg-white rounded-lg shadow-sm border border-indigo-100 text-indigo-600">
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"></path></svg>
                                </div>
                                <span className="text-[16px] font-bold tracking-tight">항목별 정밀 분석</span>
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-6 space-y-7">
                            {PERSONAL_DIMENSIONS.map((dim, idx) => {
                                const score = sectionScores?.[dim]
                                const count = isMean ? personalSelectionCount(score) : null
                                if (!validScore(score)) return <p key={dim}>{DIMENSION_KR[dim]} · 점수 미확인</p>
                                const maxScore = isMean ? 100 : sectionMaxScores?.[dim] || 100
                                const rawScore = (score / 100) * maxScore

                                const feedback = getPrescription(dim, score)

                                return (
                                    <div key={dim} className="group">
                                        {/* Header: Title & Score */}
                                        <div className="flex justify-between items-end mb-2.5">
                                            <h4 className="text-[14.5px] font-bold text-gray-900 flex items-center gap-2">
                                                <span className="text-indigo-600 font-bold text-[13px]">{idx + 1}.</span>
                                                {DIMENSION_KR[dim] || dim}
                                            </h4>
                                            <div className="text-right">
                                                <span className="text-[18px] font-extrabold text-slate-800">
                                                    {rawScore.toFixed(1)}
                                                </span>
                                                <span className="text-slate-600 font-medium text-[12.5px] ml-1">/ {maxScore}</span>
                                            </div>
                                        </div>

                                        {/* Progress Bar */}
                                        <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden mb-3 border border-gray-100">
                                            <div
                                                className="h-full rounded-full transition-all duration-1000 ease-out shadow-sm bg-amber-400"
                                                style={{ width: `${score}%` }}
                                            ></div>
                                        </div>

                                        {/* Feedback Box */}
                                        <div className="relative bg-amber-50/60 border border-amber-200 rounded-lg p-3.5 sm:p-4 flex gap-3.5 text-[13.5px] text-slate-700 leading-relaxed hover:bg-amber-50 hover:shadow-sm transition-all">
                                            <div className="flex-shrink-0 mt-0.5 text-amber-500">
                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"></path></svg>
                                            </div>
                                            <p className="font-medium opacity-90">{count !== null && <span className="block font-semibold mb-1">9개 중 {count}개 선택</span>}{feedback}</p>
                                        </div>
                                    </div>
                                )
                            })}
                        </CardContent>
                    </Card>
                </div>

                {/* Bottom CTA Banner — preview-specific */}
                <div className="mt-8">
                    <div className="bg-slate-900 rounded-2xl p-8 text-center text-white relative overflow-hidden group">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/20 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-700"></div>
                        <div className="relative z-10">
                            <h3 className="text-xl font-bold mb-3 tracking-tight">진단이 완료되었습니다</h3>
                            <p className="text-slate-300 text-sm mb-6 opacity-90 font-medium">
                                {data.recordId ? '내 계정에 진단 결과가 저장되었습니다.' : isGuest ? '가입 후 내 계정에서 진단 결과를 다시 볼 수 있습니다.' : '아직 저장 완료를 확인하지 못했습니다.'}
                            </p>
                            {!isMean && !assigned && !data.recordId && <p className="mb-4 text-amber-200">이전 기준으로 계산한 미리보기입니다. 새 결과를 저장하려면 진단을 다시 진행해 주세요.</p>}
                            {data.saveError && <p role="alert" className="mb-4 text-amber-200">{data.saveError}</p>}
                            {data.login && <Link className="mb-4 block text-white underline" href="/login?next=%2Freport%2Fpreview">다시 로그인하기</Link>}
                            <Button
                                onClick={handleSaveClick}
                                disabled={isSaving || regLoading}
                                className="bg-white text-slate-900 hover:bg-slate-100 font-bold h-11 px-8 rounded-xl border-none shadow-lg text-sm"
                            >
                                {isSaving ? "저장 중..." : data.recordId ? "MY BizDive에서 보기" : "진단 결과 저장하기"}
                            </Button>
                            {isGuest && <>
                                <Link href="/consultation/apply?from=report" prefetch={false}
                                    className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl border border-white/60 px-5 text-sm font-bold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:ml-3">
                                    전문가 상담 신청
                                </Link>
                                <p className="mt-4 text-sm text-slate-300">진단 결과는 자동으로 첨부되지 않습니다.</p>
                            </>}
                        </div>
                    </div>
                </div>
            </main>
        </div>
    )
}
