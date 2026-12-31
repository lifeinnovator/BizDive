'use client'

import React, { useEffect, useState, useMemo, useRef } from 'react'
import { submitPersonal } from '@/app/diagnosis/save-personal'
import { businessSectors, optionLabel, specificSector } from '@/lib/business-profile'
import { questionFingerprint } from '@/lib/question-fingerprint'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Database } from '@/types/database'
import QuestionSection from './QuestionSection'
import { Button } from '@/components/ui/button'
import { CheckCircle2, X } from 'lucide-react'
import { PERSONAL_SCORING_VERSION, scorePersonal7D, computeSectionScore } from '@/lib/scoring-utils'
import type { CampaignDiagnosisContext, CampaignQuestion } from '@/lib/campaign-diagnosis'

type Question = Database['public']['Tables']['questions']['Row'] | CampaignQuestion

export interface ProfileData {
    email?: string;
    user_name?: string;
    name?: string;
    company_name?: string;
    stage?: string;
    industry?: string;
    business_sector?: string;
    user_title?: string;
    [key: string]: unknown;
}

interface DiagnosisFormProps {
    personalSource?: string
    questions: Question[]
    userId: string
    profile: ProfileData
    isGuest?: boolean
    round?: number
    projectId?: string | null
    campaignContext?: CampaignDiagnosisContext | null
}

export default function DiagnosisForm({
    questions,
    personalSource,
    userId,
    profile,
    isGuest = false,
    round = 1,
    projectId = null,
    campaignContext = null
}: DiagnosisFormProps) {
    const router = useRouter()
    const [answers, setAnswers] = useState<Record<string, boolean | number>>({})
    const [currentStep, setCurrentStep] = useState(0)
    const [draftReady, setDraftReady] = useState(false)

    const submitting = useRef(false)
    const [saving, setSaving] = useState(false)

    // Group questions by dimension
    const sections = useMemo(() => {
        const groups: Record<string, Question[]> = {}
        questions.forEach(q => {
            if (!groups[q.dimension]) groups[q.dimension] = []
            groups[q.dimension].push(q)
        })

        const sectionOrder = [...new Set(questions.map((question) => question.dimension))].sort((a, b) => {
            const aNumber = Number(a.replace(/^D/, ''))
            const bNumber = Number(b.replace(/^D/, ''))
            return Number.isFinite(aNumber) && Number.isFinite(bNumber) ? aNumber - bNumber : a.localeCompare(b)
        })
        return sectionOrder.map(key => {
            const firstQuestion = groups[key]?.[0]
            const sectionTitle = firstQuestion && 'section_title' in firstQuestion && typeof firstQuestion.section_title === 'string' ? firstQuestion.section_title : null
            return {
                id: key,
                title: sectionTitle || getDimensionTitle(key),
                desc: getDimensionDesc(key),
                maxScore: !campaignContext ? 100 : groups[key]?.reduce((sum, q) => sum + ('max_score' in q && typeof q.max_score === 'number' ? q.max_score : q.score_weight || 1), 0) || 0,
                questions: groups[key] || []
            }
        }).filter(s => s.questions.length > 0)
    }, [questions, campaignContext])

    const sector = !campaignContext && specificSector(profile.business_sector)
    const draftKey = useMemo(
        () => `bizdive_diagnosis_draft:${userId || profile.email || 'guest'}:${campaignContext?.assignmentId || projectId || 'individual'}:${round}${personalSource ? ':' + personalSource : ''}`,
        [campaignContext?.assignmentId, profile.email, projectId, round, userId, personalSource]
    )

    useEffect(() => {
        try {
            const savedDraft = sessionStorage.getItem(draftKey)
            if (savedDraft) {
                const parsed = JSON.parse(savedDraft) as { answers?: Record<string, unknown>; currentStep?: number }
                const restoredAnswers = Object.fromEntries(Object.entries(parsed.answers || {}).filter((entry): entry is [string, boolean | number] => typeof entry[1] === 'boolean' || typeof entry[1] === 'number'))
                setAnswers(restoredAnswers)
                if (Number.isInteger(parsed.currentStep) && sections.length > 0) {
                    setCurrentStep(Math.min(Math.max(parsed.currentStep || 0, 0), sections.length - 1))
                }
            }
        } catch {
            sessionStorage.removeItem(draftKey)
        } finally {
            setDraftReady(true)
        }
    }, [draftKey, sections.length])

    useEffect(() => {
        if (!draftReady) return
        sessionStorage.setItem(draftKey, JSON.stringify({ answers, currentStep }))
    }, [answers, currentStep, draftKey, draftReady])

    // Calculate scores
    const calculation = useMemo(() => {
        if (!campaignContext) return scorePersonal7D(questions, answers)
        const calculatedSectionScores: Record<string, number> = {}
        const maxScores: Record<string, number> = {}
        let scoreSum = 0

        sections.forEach(sec => {
            if (campaignContext?.scoringType === 'rubric_scale_v1') {
                const earned = sec.questions.reduce((sum, question) => sum + (typeof answers[question.id] === 'number' ? Number(answers[question.id]) : 0), 0)
                const maximum = sec.questions.reduce((sum, question) => sum + ('max_score' in question && typeof question.max_score === 'number' ? question.max_score : 0), 0)
                calculatedSectionScores[sec.id] = maximum > 0 ? Math.round((earned / maximum) * 1000) / 10 : 0
                maxScores[sec.id] = maximum
                scoreSum += calculatedSectionScores[sec.id]
                return
            }

            const items = sec.questions.map((q) => {
                const questionKey = q.id
                const checked = answers[questionKey] === true
                return { points: q.score_weight, checked }
            })

            const result = computeSectionScore(items)

            // Section Score for Radar Chart (0-100%)
            calculatedSectionScores[sec.id] = result.score

            // Raw Scores for Detailed Breakdown
            maxScores[sec.id] = result.total

            // Total Score for Result (Sum of all Earned Points)
            scoreSum += result.earned
        })

        return {
            totalScore: campaignContext?.scoringType === 'rubric_scale_v1' && sections.length ? Math.round((scoreSum / sections.length) * 10) / 10 : Math.round(scoreSum * 10) / 10,
            sectionScores: calculatedSectionScores,
            sectionMaxScores: maxScores
        }
    }, [answers, sections, questions, campaignContext])

    const handleAnswerChange = (questionId: string, value: boolean | number) => {
        setAnswers(prev => ({
            ...prev,
            [questionId]: value,
        }))
    }

    const handleNextStep = () => {
        if (currentStep < sections.length - 1) {
            setCurrentStep(prev => prev + 1)
            window.scrollTo({ top: 0, behavior: 'smooth' })
        }
    }

    const handlePrevStep = () => {
        if (currentStep > 0) {
            setCurrentStep(prev => prev - 1)
            window.scrollTo({ top: 0, behavior: 'smooth' })
        }
    }

    const handleViewReport = async () => {
        if (campaignContext?.scoringType === 'rubric_scale_v1' && questions.some((question) => typeof answers[question.id] !== 'number')) {
            alert('모든 문항의 평가 기준을 선택해주세요.')
            return
        }
        if (!calculation) {
            alert('문항이나 답변 구성이 달라졌습니다. 진단 문항을 다시 확인해 주세요.')
            return
        }
        const { totalScore, sectionScores, sectionMaxScores } = calculation
        if (!campaignContext && !Object.values(answers).includes(true)) {
            alert('최소 1개 이상의 문항에 응답해주세요.')
            return
        }

        if (!draftReady || submitting.current) return
        submitting.current = true
        setSaving(true)
        try {
            if (campaignContext) {
                const response = await fetch('/api/diagnosis/submit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ assignmentId: campaignContext.assignmentId, responses: answers }),
                })
                const payload = await response.json()
                if (!response.ok) throw new Error(payload.error || '진단을 저장하지 못했습니다.')
                if (!payload.recordId) throw new Error('저장 결과를 확인하지 못했습니다.')
                const previewData = {
                    answers: payload.normalizedResponses,
                    totalScore: payload.totalScore,
                    sectionScores: payload.dimensionScores,
                    sectionMaxScores: payload.dimensionMaxScores,
                    profile, isGuest, userId, round, projectId, recordId: payload.recordId,
                    campaignId: campaignContext.campaignId,
                    templateVersionId: campaignContext.templateVersionId,
                }
                sessionStorage.setItem('bizdive_report_preview', JSON.stringify(previewData))
                sessionStorage.removeItem(draftKey)
                router.push('/report/preview')
                return
            }
            const source = await questionFingerprint(questions)
            const attemptKey = draftKey + ':attempt'
            const attempt = sessionStorage.getItem(attemptKey) || crypto.randomUUID()
            sessionStorage.setItem(attemptKey, attempt)
            const preview = {
                answers, totalScore, sectionScores, sectionMaxScores, profile, isGuest,
                esgCount: 'esgCount' in calculation ? calculation.esgCount : undefined,
                questions: questions.map(q => ({
                    id: q.id, dimension: q.dimension, content: q.content,
                    category: 'category' in q ? q.category : '',
                })),
                scoringVersion: PERSONAL_SCORING_VERSION,
                ...(sector ? { sectorVersion: 'sector-v1' } : {}),
                userId, round, projectId, attempt, source,
            }
            sessionStorage.setItem('bizdive_report_preview', JSON.stringify(preview))
            if (!isGuest) {
                const result = await submitPersonal({
                    scoringVersion: PERSONAL_SCORING_VERSION,
                    expectedUid: userId, round, answers, attempt, source,
                    stage: profile.stage || '', industry: profile.industry || '',
                }).catch(() => null)
                sessionStorage.setItem('bizdive_report_preview', JSON.stringify({
                    ...preview, recordId: result?.recordId, saveError: result?.error, login: result?.login,
                }))
            }
            sessionStorage.removeItem(attemptKey)
            sessionStorage.removeItem(draftKey)
            router.push('/report/preview')
        } catch (err) {
            alert(campaignContext && err instanceof Error ? err.message : '결과를 준비하지 못했습니다. 같은 화면에서 다시 시도해 주세요.')
        } finally {
            submitting.current = false
            setSaving(false)
        }
    }

    const today = new Date();
    const dateStr = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;

    const currentSection = sections[currentStep]
    const isLastStep = currentStep === sections.length - 1

    return (
        <div className="min-h-screen flex flex-col bg-[var(--bd-base)] text-[var(--bd-ink)] break-keep [overflow-wrap:anywhere]">

            {/* Focus Header */}
            <header className="bg-white border-b border-[var(--bd-edge)] sticky top-0 z-50">
                <div className="max-w-5xl mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
                    <Link href={isGuest ? "/" : "/dashboard"} className="flex items-center min-h-11 min-w-0 gap-2 sm:gap-4 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--bd-action)]">
                        <img src="/BizDive_Logo_Confirm.png" alt="BizDive" className="h-8 w-16 sm:w-28 sm:h-10 shrink-0 object-contain" />
                        <div className="border-l border-[var(--bd-edge)] pl-2 sm:pl-4 min-w-0">
                            <h1 className="text-[13px] sm:text-base font-bold tracking-tight leading-tight mb-0.5">
                                7D 기업경영 심층자가진단
                            </h1>
                            <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--bd-text)]">
                                <span className="truncate">{profile.company_name}</span>
                                <span className="opacity-30">|</span>
                                <span className="truncate">{profile.user_name || profile.name}</span>
                                <span className="opacity-30 hidden sm:inline">|</span>
                                <span className="hidden sm:inline">{dateStr}</span>
                            </div>
                        </div>
                    </Link>
                    <div className="flex items-center gap-4">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                                if (confirm('진단을 중단하고 메인으로 돌아가시겠습니까? 진행 내용은 현재 브라우저 탭에 임시 저장됩니다.')) {
                                    router.push(isGuest ? '/' : '/dashboard')
                                }
                            }}
                            className="h-11 w-11 rounded-xl hover:bg-[var(--bd-selected)] focus-visible:ring-2 focus-visible:ring-[var(--bd-action)]"
                            aria-label="진단을 중단하고 메인으로 돌아가기"
                        >
                            <X className="h-5 w-5 text-[var(--bd-text)]" />
                        </Button>
                    </div>
                </div>
            </header>

            {/* Progress Indicator */}
            <div className="bg-white border-b border-[var(--bd-edge)]">
                <div className="max-w-3xl mx-auto px-4 py-4">
                    <p className="mb-3 text-left sm:text-center text-[13px] leading-relaxed text-[var(--bd-text)]" aria-live="polite">
                        {!campaignContext && <span className="block text-sm text-[var(--bd-ink)] mb-1">영역마다 윤리·지속가능경영 문항 1개를 제외한 9문항으로 점수를 계산합니다.</span>}
                        {sector && <span className="block mb-1 text-[var(--bd-hover)]">{optionLabel(businessSectors, sector)} · 각 영역에 업종 문항 2개와 진단 분야 문항 1개가 포함됩니다.</span>}
                        {!campaignContext && !sector && <span className="block mb-1">현재 기본 문항으로 진행합니다. <Link href={isGuest ? '/onboarding' : '/onboarding?from=dashboard'} className="font-bold underline">주요 업종 선택하기</Link></span>}
                        진행 내용이 현재 브라우저에 자동 저장됩니다.
                    </p>
                    <div className="flex items-center justify-between gap-2">
                        {sections.map((sec, idx) => (
                            <div key={sec.id} aria-current={idx === currentStep ? 'step' : undefined} className="min-w-0 flex-1 flex flex-col items-center gap-1">
                                <div className={`w-full h-1.5 rounded-full ${
                                    idx < currentStep ? 'bg-[var(--bd-field)]' :
                                    idx === currentStep ? 'bg-[var(--bd-action)]' : 'bg-[var(--bd-edge)]'
                                }`} />
                                <span className={`text-xs sm:text-sm ${
                                    idx === currentStep ? 'font-bold text-[var(--bd-hover)] underline underline-offset-2' : 'text-[var(--bd-text)]'
                                }`}>
                                    {sec.id}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <main className="flex-1 max-w-3xl w-full mx-auto px-3 sm:px-4 pt-5 sm:pt-8 pb-12">
                {campaignContext && (
                    <div className="mb-4 rounded-[18px] border border-[var(--bd-edge)] bg-[var(--bd-selected)] px-4 py-3">
                        <p className="text-sm font-bold text-[var(--bd-hover)]">{campaignContext.assessmentType === 'expert' ? '진단위원 진단' : '기업 자가진단'} · {campaignContext.round}차{campaignContext.roundTitle ? ` · ${campaignContext.roundTitle}` : ''}</p>
                        <p className="mt-1 font-semibold text-slate-900">{campaignContext.campaignName}</p>
                    </div>
                )}
                <div className="space-y-5" key={currentStep}>
                        {/* Questions */}
                        <div>
                            <QuestionSection
                                section={currentSection}
                                sectionIndex={currentStep}
                                answers={answers}
                                onAnswerChange={handleAnswerChange}
                            />
                        </div>

                        {/* Navigation Actions */}
                        <div className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:justify-between">
                            <Button
                                variant="outline"
                                onClick={handlePrevStep}
                                disabled={currentStep === 0}
                                className="h-12 rounded-xl px-5 font-bold border-[var(--bd-field)] bg-white text-[var(--bd-hover)] hover:bg-[var(--bd-selected)] focus-visible:ring-2 focus-visible:ring-[var(--bd-action)]"
                            >
                                이전 단계
                            </Button>

                            {!isLastStep ? (
                                <Button
                                    onClick={handleNextStep}
                                    className="h-auto min-h-12 whitespace-normal rounded-xl px-6 bg-[var(--bd-action)] text-white font-bold hover:bg-[var(--bd-hover)] shadow-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--bd-action)]"
                                >
                                    다음 단계로
                                </Button>
                            ) : (
                                <Button
                                    onClick={handleViewReport}
                                    disabled={saving || !draftReady || (campaignContext ? Object.keys(answers).length === 0 : !Object.values(answers).includes(true))}
                                    className="h-auto min-h-12 whitespace-normal rounded-xl px-6 bg-[var(--bd-action)] text-white font-bold hover:bg-[var(--bd-hover)] shadow-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--bd-action)]"
                                >
                                    <div className="flex items-center gap-2">
                                        <CheckCircle2 size={20} />
                                        {saving ? '결과 확인 중…' : '진단 완료 & 리포트 확인'}
                                    </div>
                                </Button>
                            )}
                        </div>
                </div>
            </main>
        </div>
    )
}


// Helpers for Dimension Info (Mock/Static for now)
function getDimensionTitle(key: string) {
    const titles: Record<string, string> = {
        D1: '시장 기회',
        D2: '문제 정의',
        D3: '해결 가치',
        D4: '실행 역량',
        D5: '기술/구현',
        D6: '비즈니스 모델',
        D7: '성장 전략'
    }
    return titles[key] || key
}

function getDimensionDesc(key: string) {
    const descs: Record<string, string> = {
        D1: '시장의 크기와 트렌드, 외부 환경 기회를 분석하는 첫 번째 단계',
        D2: '고객이 겪는 실제 불편함과 해결 과제를 정의하는 핵심 단계',
        D3: '우리만이 제공할 수 있는 독보적인 가치(UVP)를 설계하는 단계',
        D4: '팀의 구성, 전문성, 실행 의지 등 인적 자원을 평가하는 단계',
        D5: '솔루션을 실제로 만들어낼 수 있는 기술적 실체와 공정을 점검하는 단계',
        D6: '수익 구조, 가격 전략 등 경제적 지속 가능성을 확인하는 단계',
        D7: '확장성, 마케팅 로드맵, 그리고 ESG 기반의 지속성을 평가하는 단계'
    }
    return descs[key] || ''
}
