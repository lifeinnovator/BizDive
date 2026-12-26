'use client'

import React, { useEffect, useState } from 'react'
import DiagnosisForm, { ProfileData } from '@/components/diagnosis/DiagnosisForm'
import { Database } from '@/types/database'
import { getGuestQuestions } from '@/app/diagnosis/actions'
import { useRouter, useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import type { CampaignDiagnosisContext, CampaignQuestion } from '@/lib/campaign-diagnosis'

type Question = Database['public']['Tables']['questions']['Row'] | CampaignQuestion

interface DiagnosisWrapperProps {
    initialQuestions?: Question[]
    personalSource?: string
    user?: { id: string } | null
    profile?: ProfileData | null
    isGuest?: boolean
    campaignContext?: CampaignDiagnosisContext | null
}

export default function DiagnosisWrapper({ initialQuestions, personalSource, user, profile, isGuest, campaignContext }: DiagnosisWrapperProps) {
    const [guestSource, setGuestSource] = useState<string>()
    const router = useRouter()
    const searchParams = useSearchParams()
    const round = parseInt(searchParams.get('round') || '1')
    const projectIdString = campaignContext?.projectId || searchParams.get('projectId') || (profile?.project_id as string | undefined) || null

    const [questions, setQuestions] = useState<Question[]>(initialQuestions || [])
    const [guestProfile, setGuestProfile] = useState<ProfileData | null>(null)
    const [loading, setLoading] = useState(isGuest)

    useEffect(() => {
        if (isGuest) {
            void Promise.resolve().then(async () => {
            // Load Guest Data from Session
            const guestDataStr = sessionStorage.getItem('bizdive_guest')
            if (!guestDataStr) {
                // No guest data found, redirect to onboarding
                router.replace('/onboarding')
                return
            }

            const guestData = JSON.parse(guestDataStr)

            setGuestProfile({
                company_name: guestData.company_name,
                user_name: guestData.username,
                email: guestData.email,
                stage: guestData.stage,
                industry: guestData.industry,
                business_sector: guestData.business_sector,
                // Add dummy ID/Metadata to mimic profile structure for form
                id: 'guest',
                role: 'guest'
            })

            // Fetch Questions based on Guest Choice
            const fetchQuestions = async () => {
                const { data, source } = await getGuestQuestions(guestData.stage, guestData.industry, guestData.business_sector)
                if (data) {
                    setGuestSource(source)
                    setQuestions(data)
                } else {
                    alert('진단 문항을 불러오는데 실패했습니다.')
                }
                setLoading(false)
            }

            await fetchQuestions()
            })
        }
    }, [isGuest, router])

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[var(--bd-base)]">
                <div role="status" className="flex flex-col items-center gap-4">
                    <Loader2 className="h-8 w-8 motion-safe:animate-spin text-[var(--bd-action)]" />
                    <p className="text-[var(--bd-text)]">진단 문항을 준비 중입니다...</p>
                </div>
            </div>
        )
    }

    if (!questions.length) {
        return <div role="alert" className="mx-auto my-12 max-w-md break-keep rounded-[18px] border border-[var(--bd-edge)] bg-white p-6 text-center text-[var(--bd-ink)]">문항 구성을 확인하지 못했습니다. 기업 정보를 확인한 뒤 다시 시도해 주세요.</div>
    }

    return (
        <DiagnosisForm
            key={personalSource || guestSource || campaignContext?.assignmentId}
            personalSource={personalSource || guestSource}
            questions={questions}
            userId={user?.id || 'guest'}
            profile={profile || guestProfile || {}}
            isGuest={isGuest}
            round={round}
            projectId={projectIdString}
            campaignContext={campaignContext}
        />
    )
}
