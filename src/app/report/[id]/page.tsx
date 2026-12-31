export const dynamic = 'force-dynamic'
export const revalidate = 0

import { businessAges, businessSectors, diagnosisFocus, optionLabel } from '@/lib/business-profile'
import { createClient } from '@/lib/supabase-server'
import { notFound, redirect, unstable_rethrow } from 'next/navigation'
import { getGradeInfo, ITEMIZED_DIMENSION_KR } from '@/data/feedback'
import { PrintButton, ExpertRequestButton, ReportHeaderActions } from '@/components/report/ReportActions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import GrowthAnalysis, { type DiagnosisRecord } from '@/components/report/GrowthAnalysis'
import { History, ArrowLeft, CheckCircle2, MessageSquare, Target } from 'lucide-react'
import ConsultantBanner from '@/components/report/ConsultantBanner'
import Link from 'next/link'
import DiagnosisRadarChart from '@/components/report/RadarChart'
import { DiagnosisReview } from '@/components/report/DiagnosisReview'
import { getDiagnosisQuestions } from '@/lib/diagnosis-logic'
import { verifiedReview } from '@/utils/diagnosisReview'
import { comparableScores, savedGrade, scoreBasis, personalSelectionCount, STAGE_MAX_SCORES, type SavedDiagnosis, type Stage, type Dimension } from '@/lib/scoring-utils'
import { getPrescription, generateGrowthRoadmap, type DiagnosisScores } from '@/utils/roadmapEngine'
import { validScore } from '@/utils/diagnosisInterpretation'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

interface ReportPageProps {
    params: Promise<{ id: string }>
}

type Memo = {
    id: string
    diagnosis_id?: string | null
    visibility?: string | null
    content?: string
    created_at?: string
    profiles?: { user_name?: string; user_title?: string }
}

function memoDate(createdAt: string | undefined, diagnosisDate: Date | null) {
    const date = new Date(createdAt || '')
    if (!Number.isFinite(date.getTime())) return '작성일 미기록'
    const label = date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' })
    if (!diagnosisDate || !Number.isFinite(diagnosisDate.getTime())) return label
    const difference = date.getTime() - diagnosisDate.getTime()
    return label + (difference < 0 ? ' · 이 진단 이전에 작성' : difference > 0 ? ' · 이 진단 이후에 작성' : ' · 진단과 같은 시각에 작성')
}

export default async function DynamicReportPage({ params }: ReportPageProps) {
    try {
        const { id } = await params
        const supabase = await createClient()

        // 1. Get current user
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return redirect('/login?next=' + encodeURIComponent('/report/' + encodeURIComponent(id)))

        // 2. Fetch record and current user's profile in parallel for security checks
        const [recordRes, currentUserRes] = await Promise.all([
            supabase
                .from('diagnosis_records')
                .select('*')
                .eq('id', id)
                .single(),
            supabase
                .from('profiles')
                .select('role, group_id')
                .eq('id', user.id)
                .maybeSingle()
        ])

        const { data: record, error } = recordRes
        const { data: currentUserProfile, error: profileError } = currentUserRes

        if (error || !record || typeof record.user_id !== 'string' || !record.user_id) return notFound()
        const isOwner = record.user_id === user.id
        if (profileError) return redirect('/dashboard?error=profile_not_found')
        const isAdmin = currentUserProfile?.role === 'super_admin'
        const isGroupAdmin = currentUserProfile?.role === 'group_admin' && !!currentUserProfile.group_id
        if (!isOwner && !isAdmin && !isGroupAdmin) return notFound()
        const owner = isOwner ? currentUserProfile : (await supabase.from('profiles').select('*')
            .eq('id', record.user_id).single()).data
        if (!isOwner && !isAdmin && (!currentUserProfile?.group_id || owner?.group_id !== currentUserProfile.group_id)) return notFound()

        const profile = {
            company_name: owner?.company_name, user_name: owner?.user_name,
            stage: record.diagnosis_stage || '',
            industry: record.diagnosis_industry || '',
        }
        const date = record.created_at ? new Date(record.created_at) : null
        const hasDate = date !== null && Number.isFinite(date.getTime())
        const reportDate = hasDate
            ? date.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) : '날짜 미상'

        // 3. Fetch previous record and mentoring memos in parallel
        const [previousRes, memosRes] = await Promise.all([
            hasDate ? supabase
                .from('diagnosis_records')
                .select('*')
                .eq('user_id', record.user_id)
                .lt('created_at', record.created_at)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle() : { data: null },
            supabase
                .from('mentoring_memos')
                .select(`
                    *,
                    profiles:author_id (
                        user_name,
                        user_title
                    )
                `)
                .eq('company_id', record.user_id)
                .order('created_at', { ascending: false })
        ])

        const memos: Memo[] = (memosRes.data ?? []).filter((memo: Memo) =>
            memo.visibility === 'company'
            && (memo.diagnosis_id == null || memo.diagnosis_id === '' || memo.diagnosis_id === id))
        const memoGroups = [
            { title: '이 진단의 메모', items: memos.filter(memo => memo.diagnosis_id === id) },
            { title: '기업 전체 메모', items: memos.filter(memo => memo.diagnosis_id !== id) },
        ].filter(group => group.items.length)
        const stored = record as unknown as SavedDiagnosis
        const prior = previousRes.data
        const previousRecord = comparableScores(stored, prior as unknown as SavedDiagnosis | null) ? prior : null
        const basis = scoreBasis(stored)
        const isMean = basis === '7영역 평균'
        const esgCount = stored.esg_count
        const dimensionScores = (record.dimension_scores ?? {}) as Record<string, number>
        const totalScore = record.total_score
        const stageInfo = getGradeInfo(totalScore, dimensionScores, profile.stage, profile.industry)
        // A changed question bank must never be presented as the original questionnaire.
        const review = isMean && stored.source_hash && record.responses
            ? await getDiagnosisQuestions({
                stage: profile.stage, industry: profile.industry, business_sector: stored.diagnosis_sector,
            }).then(questions => verifiedReview(questions, record.responses, dimensionScores, stored.source_hash!))
                .catch(() => null)
            : null

        const getProgressBarColor = (score: number) => {
            if (score >= 80) return 'bg-emerald-500'
            if (score >= 60) return 'bg-amber-400'
            return 'bg-rose-500'
        }

        const sectorLabel = optionLabel(businessSectors, stored.diagnosis_sector)
        const missingClassification = basis === '저장 당시 기준' ? '기록 없음(이전 기준)' : '미설정'
        const profileStageLabel = optionLabel(businessAges, profile.stage) || profile.stage || missingClassification
        const profileIndustryLabel = optionLabel(diagnosisFocus, profile.industry) || profile.industry || missingClassification

        return (
            <div className="min-h-screen bg-gray-50 pb-12 print:bg-white print:pb-0">
                {/* Header - Hidden on Print */}
                <header className="bg-white border-b sticky top-0 z-50 print:hidden">
                    <div className="max-w-7xl mx-auto min-h-16 py-2 px-4 sm:px-6 lg:px-8 flex justify-between items-center">
                        <div className="flex items-center gap-2 min-w-0">
                            <Link href="/dashboard" aria-label="대시보드로 돌아가기" className="p-2 -ml-2 rounded-full hover:bg-slate-100 transition-colors">
                                <ArrowLeft className="h-5 w-5 text-slate-600" />
                            </Link>
                            <Link href="/dashboard" className="min-w-0 flex flex-col hover:opacity-80 transition-opacity">
                                <h1 className="text-[16px] sm:text-[17px] font-bold text-gray-900 leading-tight flex items-center gap-2 sm:gap-3">
                                    <img src="/BizDive_Logo_Confirm.png" alt="BizDive" className="h-6 sm:h-8 w-auto" />
                                    <span className="sr-only sm:not-sr-only sm:border-l sm:border-gray-300 sm:pl-3">상세 진단 결과</span>
                                </h1>
                                <span className="text-xs text-slate-500 font-medium mt-0.5 truncate">
                                    {record.company_name || profile?.company_name || '회사명 미상'} | {profile?.user_name || '사용자'} | {reportDate}
                                </span>
                            </Link>
                        </div>
                        <ReportHeaderActions />
                    </div>
                </header>

                <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 print:p-0 print:max-w-none">

                    {/* Actions Bar - Hidden on Print */}
                    <div className="flex flex-wrap justify-end gap-3 mb-6 print:hidden">
                        <PrintButton />
                        <ExpertRequestButton />
                    </div>

                    {/* Print Only Header */}
                    <div className="hidden print:block mb-8 border-b pb-4">
                        <div className="flex justify-end mb-4">
                            <img src="/BizDive_Logo_Confirm.png" alt="BizDive" className="h-5 w-auto" />
                        </div>
                        <div className="text-center">
                            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">BizDive 기업경영 심층진단 리포트</h1>
                            <p className="text-slate-500 mt-3 font-medium">
                                {record.company_name || profile?.company_name || '회사명 미상'} | {profile?.user_name || '사용자'} | {reportDate}
                            </p>
                            <p className="text-slate-500 mt-1 font-medium text-sm">
                                [ {profileStageLabel} | {sectorLabel && sectorLabel + ' | '}진단 분야 · {profileIndustryLabel} ]
                            </p>
                        </div>
                    </div>

                    {/* Top Overview Card */}
                    <div className="bg-white shadow rounded-xl overflow-hidden mb-8 border border-gray-100 print:mb-4 print:shadow-none print:border">
                        <div className="bg-gradient-to-r from-slate-900 to-slate-800 p-8 print:p-5 text-white">
                            <div className="md:flex md:items-start md:justify-between">
                                <div>
                                    <div className="flex items-center gap-3 mb-2">
                                        <Badge variant="outline" className="border-white/30 text-white hover:bg-white/10 text-xs">
                                            {profileStageLabel} | {sectorLabel && sectorLabel + ' | '}진단 분야 · {profileIndustryLabel}
                                        </Badge>
                                    </div>
                                    <h2 className="text-2xl font-bold tracking-tight mb-2">
                                        {savedGrade(stored)}
                                    </h2>
                                    <p className="text-slate-300 max-w-2xl text-[15px] opacity-90">
                                        {isMean ? '각 영역은 9문항, 100점 만점입니다. 총점은 일곱 영역의 평균으로 소수 첫째 자리까지 표시합니다.'
                                            : basis === '기관 배점' ? '이 총점은 기관이 정한 배점으로 계산했습니다. 영역 점수의 단순 평균과 다를 수 있습니다.'
                                            : '이 총점은 이전 채점 방식으로 저장한 점수입니다. 단계별 가중치에 따라 아래 영역 점수의 단순 평균과 다를 수 있습니다.'}
                                    </p>
                                </div>
                                <div className="mt-6 md:mt-0 text-right">
                                    <span className="block text-xs text-slate-600 font-medium uppercase tracking-wider">{basis}</span>
                                    <div className="flex items-baseline justify-end gap-2">
                                        <span className="text-4xl font-extrabold text-white tracking-tight">{Number.isFinite(totalScore) ? totalScore.toFixed(1) : '미확인'}</span>
                                        <span className="text-lg text-slate-600 font-medium">{isMean ? '/ 100.0' : ''}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="bg-slate-900 px-5 sm:px-8 py-8 print:px-5 print:py-5 text-slate-300 print:bg-white print:text-slate-800 border-t print:border-slate-200">
                            {prior && !previousRecord && <p className="mb-4 text-sm text-slate-300">직전 진단과 문항·분류·채점 기준의 일치 여부를 확인할 수 없어 점수 증감을 표시하지 않습니다.</p>}
                            <div className="flex items-center gap-2 text-white font-bold text-[16px] mb-6 print:mb-4 print:text-slate-900">
                                <CheckCircle2 className="w-5 h-5 text-indigo-200 print:text-indigo-800" />
                                상세 진단 결과
                            </div>

                            <div className="mb-6">
                                <h3 className="text-[14.5px] font-semibold text-indigo-200 print:text-indigo-800 mb-2">
                                    현황 진단
                                </h3>
                                <p className="leading-relaxed text-[14px] whitespace-pre-wrap">
                                    {stageInfo.diagnosis}
                                    {isMean && esgCount != null && Number.isInteger(esgCount) && esgCount >= 0 && esgCount <= 7 &&
                                        <span className="mt-3 block text-sm text-slate-300 print:text-slate-700">지속가능경영 점검 {esgCount}/7 · 점수와 등급에 반영하지 않습니다.</span>}
                                    {isMean && <span className="mt-3 block text-sm text-slate-300 print:text-slate-700">S 90점 이상 · A 80점대 · B 70점대 · C 60점대 · D 60점 미만</span>}
                                </p>
                            </div>

                            <DiagnosisReview
                                review={review}
                                fallback={stageInfo.suggestion}
                                unavailable={basis === '저장 당시 기준'
                                    ? '이 결과는 이전 기준으로 저장되어 문항별 확인을 제공하지 않습니다.'
                                    : isMean && !review ? '저장 당시 문항을 확인할 수 없어 문항별 목록을 표시하지 않습니다.' : undefined}
                            />

                            {stageInfo.terms && stageInfo.terms.length > 0 && (
                                <>
                                    <hr className="border-slate-700/60 my-5 print:border-slate-200" />
                                    <div className="space-y-1.5">
                                        {stageInfo.terms.map((term: string, idx: number) => (
                                            <p key={idx} className="text-[13px] text-slate-400 print:text-slate-500">
                                                {term}
                                            </p>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Tabs Section */}
                    <Tabs defaultValue="report" className="w-full">
                        <TabsList className="grid w-full grid-cols-2 max-w-[400px] mb-8 bg-slate-100 p-1 rounded-xl">
                            <TabsTrigger value="report" className="rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm py-2.5 text-[14px] font-bold">
                                상세 리포트
                            </TabsTrigger>
                            <TabsTrigger value="memos" className="rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm py-2.5 text-[14px] font-bold">
                                멘토링 메모
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="report" className="mt-0 space-y-8">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 print:gap-4 print:grid-cols-1 print:break-inside-avoid">
                                {/* Left Column: Radar Chart & Growth Analysis */}
                                <div className="space-y-8 lg:space-y-10">
                                    {/* Radar Chart */}
                                    <Card className="shadow-lg border-gray-100/50 rounded-2xl print:shadow-none print:border h-fit overflow-hidden bg-white">
                                        <CardHeader className="pb-4 border-b border-gray-50 bg-slate-50/30">
                                            <CardTitle className="flex items-center justify-between">
                                                <div className="flex items-center gap-3 text-slate-800">
                                                    <div className="p-2 bg-white rounded-xl shadow-sm border border-indigo-100 text-indigo-600">
                                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z"></path></svg>
                                                    </div>
                                                    <span className="text-xl font-bold tracking-tight">7개 영역별 점수</span>
                                                </div>
                                                {previousRecord && (
                                                    <div className="px-3 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-600 flex items-center gap-1.5 border border-slate-200">
                                                        <History className="w-3.5 h-3.5" />
                                                        이전 진단과 비교
                                                    </div>
                                                )}
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="flex justify-center px-2 sm:px-6 py-10">
                                            <DiagnosisRadarChart
                                                sectionScores={dimensionScores}
                                                previousScores={previousRecord?.dimension_scores as Record<string, number> | undefined}
                                            />
                                        </CardContent>
                                    </Card>

                                    {/* Company Growth Roadmap (Replacing Overall Analysis) */}
                                    <Card className="shadow-lg border-gray-100/50 rounded-2xl print:shadow-none print:border h-fit overflow-hidden bg-white">
                                        <CardHeader className="pb-4 border-b border-gray-50 bg-slate-50/30">
                                            <CardTitle className="flex items-center gap-3 text-slate-800 text-xl font-bold tracking-tight">
                                                <div className="p-2 bg-white rounded-xl shadow-sm border border-indigo-100 text-indigo-600">
                                                    <Target size={20} />
                                                </div>
                                                다음에 확인할 사항
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="p-6 space-y-4">
                                            {(() => {
                                                const industry = profile.industry;
                                                const stage = profile.stage;
                                                const roadmapData = generateGrowthRoadmap(
                                                    dimensionScores as unknown as DiagnosisScores,
                                                    totalScore,
                                                    industry,
                                                    stage
                                                );

                                                return roadmapData.actions.map((action, idx) => (
                                                    <div key={idx} className="space-y-2 group p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white transition-colors">
                                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                                            <Badge variant="outline" className={`
                                                                ${action.priority === 1 ? 'border-rose-200 text-rose-600 bg-rose-50' : ''}
                                                                ${action.priority === 2 ? 'border-indigo-200 text-indigo-600 bg-indigo-50' : ''}
                                                                ${action.priority === 3 ? 'border-emerald-200 text-emerald-600 bg-emerald-50' : ''}
                                                            `}>
                                                                점검 {action.priority}
                                                            </Badge>
                                                            <span className="font-bold text-[14px] text-slate-800">{action.title}</span>
                                                        </div>
                                                        <p className="text-[13px] text-slate-600 leading-relaxed font-medium">
                                                            {action.description}
                                                        </p>
                                                    </div>
                                                ));
                                            })()}
                                        </CardContent>
                                    </Card>
                                </div>

                                {/* Right Column: Detailed Feedback List */}
                                <Card className="shadow-lg border-gray-100/50 rounded-2xl print:shadow-none print:border h-fit bg-white border-t border-slate-100">
                                    <CardHeader className="pb-5 border-b border-gray-50 bg-slate-50/30 print:pb-4">
                                        <CardTitle className="flex items-center justify-between">
                                            <div className="flex items-center gap-2.5 text-slate-800">
                                                <div className="p-1.5 bg-white rounded-lg shadow-sm border border-indigo-100 text-indigo-600">
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"></path></svg>
                                                </div>
                                                <span className="text-[16px] font-bold tracking-tight">항목별 정밀 분석</span>
                                            </div>
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="p-6 space-y-7">
                                        {/* Itemized analysis order: 1, 2, 3, 4, 5, 6, 7 */}
                                        {['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'].map((dim, idx) => {
                                            const score = dimensionScores[dim]
                                            const count = isMean ? personalSelectionCount(score) : null
                                            if (!validScore(score)) return <p key={dim}>{ITEMIZED_DIMENSION_KR[dim]} · 점수 미확인</p>
                                            const legacyMax = !record.scoring_version && record.submission_hash
                                                ? STAGE_MAX_SCORES[profile.stage as Stage]?.[dim as Dimension] : undefined
                                            const storedMax = record.dimension_max_scores?.[dim]
                                            const maxScore = isMean ? 100 : (Number.isFinite(storedMax) && storedMax > 0 ? storedMax : legacyMax ?? 100)
                                            const rawScore = score * maxScore / 100
                                            const feedback = getPrescription(dim, score)

                                            return (
                                                <div key={dim} className="space-y-3 group print:break-inside-avoid">
                                                    <div className="flex justify-between items-baseline">
                                                        <h4 className="text-[13px] font-bold text-slate-700 flex items-center gap-2">
                                                            <span className="w-5 h-5 rounded-md bg-indigo-50 text-indigo-500 flex items-center justify-center text-[11px] shrink-0">{idx + 1}</span>
                                                            {ITEMIZED_DIMENSION_KR[dim]}
                                                        </h4>
                                                        <div className="flex items-baseline gap-1">
                                                            <span className="text-[12px] font-black text-indigo-600">
                                                                {rawScore.toFixed(1)}
                                                            </span>
                                                            <span className="text-slate-400 text-[10px] font-bold">/ {maxScore.toFixed(1)}</span>
                                                        </div>
                                                    </div>

                                                    {/* Progress Bar */}
                                                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-50">
                                                        <div
                                                            className={`h-full rounded-full transition-all duration-1000 ease-out ${getProgressBarColor(score)} shadow-sm`}
                                                            style={{ width: `${score}%` }}
                                                        />
                                                    </div>

                                                    {/* Feedback Box */}
                                                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 text-[12px] text-slate-600 leading-relaxed flex gap-3 group-hover:bg-white transition-colors">
                                                        <span className="text-amber-500 shrink-0 mt-0.5">💡</span>
                                                        <p className="font-medium">{count !== null && <span className="block font-semibold mb-1">9개 중 {count}개 선택</span>}{feedback}</p>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </CardContent>
                                </Card>
                            </div>

                            {/* Growth Analysis (Bottom) */}
                            {previousRecord && (
                                <div className="mt-8">
                                    <GrowthAnalysis
                                        current={record as unknown as DiagnosisRecord}
                                        previous={previousRecord as unknown as DiagnosisRecord}
                                    />
                                </div>
                            )}
                        </TabsContent>

                        <TabsContent value="memos" className="mt-0">
                            <Card className="shadow-lg border-gray-100 shadow-slate-200/50 rounded-2xl overflow-hidden bg-white">
                                <CardHeader className="pb-5 border-b border-gray-50 bg-slate-50/50">
                                    <CardTitle className="flex items-center gap-3 text-slate-800">
                                        <div className="p-2 bg-white rounded-xl shadow-sm border border-emerald-100 text-emerald-600">
                                            <MessageSquare size={20} />
                                        </div>
                                        <div>
                                            <span className="text-xl font-bold tracking-tight block">멘토링 기록 및 메모</span>
                                            <p className="text-xs text-slate-500 font-medium mt-0.5">컨설턴트가 작성한 피드백을 확인하실 수 있습니다.</p>
                                        </div>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-0">
                                    {memosRes.error ? <p role="alert" className="p-6">메모를 불러오지 못했습니다. 다시 확인해 주세요.</p>
                                        : memoGroups.length > 0 ? memoGroups.map(group => (
                                        <section key={group.title} className="divide-y divide-gray-100">
                                            <h3 className="px-6 pt-6 font-bold text-slate-900">{group.title}</h3>
                                            {group.items.map(memo => (
                                                <div key={memo.id} className="p-6 hover:bg-slate-50/50 transition-colors">
                                                    <div className="flex justify-between items-start mb-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600 font-bold border border-indigo-100">
                                                                {memo.profiles?.user_name?.[0] || 'C'}
                                                            </div>
                                                            <div>
                                                                <p className="text-[14px] font-bold text-slate-900">{memo.profiles?.user_name || '컨설턴트'}</p>
                                                                <p className="text-[11px] text-slate-600 font-medium">{memo.profiles?.user_title || '전문 멘토'}</p>
                                                            </div>
                                                        </div>
                                                        <span className="text-[12px] text-slate-600 font-medium">
                                                            {memoDate(memo.created_at, date)}
                                                        </span>
                                                    </div>
                                                    <div className="bg-white border border-slate-200 rounded-xl p-5 text-[14px] text-slate-700 leading-relaxed shadow-sm">
                                                        {(memo.content || '').split('\n').map((line: string, i: number) => (
                                                            <p key={i} className={i > 0 ? 'mt-2' : ''}>{line}</p>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </section>
                                    )) : (
                                        <div className="py-20 text-center">
                                            <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-100">
                                                <MessageSquare className="w-8 h-8 text-slate-300" />
                                            </div>
                                            <h4 className="text-slate-900 font-bold">아직 공유된 멘토링 메모가 없습니다</h4>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        </TabsContent>
                    </Tabs>

                    <ConsultantBanner />
                </main>
            </div>
        )
    } catch (error) {
        unstable_rethrow(error)
        return <main className="p-8">진단 결과를 열지 못했습니다. <Link href="/dashboard">내 진단 내역으로 돌아가기</Link></main>
    }
}
