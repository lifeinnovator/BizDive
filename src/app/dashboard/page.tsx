import { memberMentor } from '@/lib/ai-mentor/member-access'
export const dynamic = 'force-dynamic'
export const revalidate = 0

import { createClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import DiagnosisHistoryList from '@/components/dashboard/DiagnosisHistoryList'
import { STAGE_LABELS, INDUSTRY_LABELS } from '@/data/feedback'
import LogoutButton from './LogoutButton'
import { savedGrade, scoreBasis, type SavedDiagnosis } from '@/lib/scoring-utils'
import { prepareHistory } from './history'
import typography from '../service-font.module.css'
import styles from './dashboard.module.css'

export default async function DashboardPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return redirect('/login')
    const [profileRes, recordsRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('diagnosis_records').select('*').eq('user_id', user.id),
    ])
    const profile = profileRes.data
    const business = [profile?.company_name, STAGE_LABELS[profile?.stage], INDUSTRY_LABELS[profile?.industry]].filter(Boolean).join(' · ')
    const history = prepareHistory((recordsRes.data ?? []).map((record: SavedDiagnosis & { id: string }) => ({
        ...record, scoreBasis: scoreBasis(record), savedGrade: savedGrade(record),
    })))
    const latest = history.latest
    const mentor = await memberMentor(user.id)
    const recent = mentor ? await mentor.service.listConsultations(user.id, { limit: 3 }).catch(() => null) : null

    return <div className={[styles.page, typography.service].join(" ")}>
        <header className={styles.header}><div className={styles.headerInner}>
            <Link href="/dashboard" className={styles.logo}><img src="/BizDive_Logo_Confirm.png" alt="BizDive" /></Link>
            <nav aria-label="서비스 탐색" className={styles.navigation}>
                <Link href="/">서비스 소개</Link><a href="#history">내 진단 이력</a><LogoutButton />
            </nav>
        </div></header>
        <main className={styles.main}>
            <section className={styles.welcome} aria-labelledby="home-title">
                <div><h1 id="home-title">MY BizDive</h1>
                    <p>진단 결과를 확인하고 필요한 다음 작업을 이어가세요.</p>
                    {profileRes.error ? <p role="status">기업 정보를 불러오지 못했습니다. 새로고침하여 다시 확인해 주세요.</p> : business ? <p className={styles.company}>{business}</p> : null}
                </div>
                <div className={styles.summary}>
                    <h2>최근 진단</h2>
                    {recordsRes.error ? <p role="alert">진단 이력을 불러오지 못했습니다. 새로고침하여 다시 확인해 주세요.</p>
                    : latest ? <><p>{history.hasUndated ? '날짜가 확인된 최근 진단' : '최근 저장된 진단'}</p><p className={styles.score}>{latest.scoreText}</p><p>{latest.scoreBasis}</p><p>{latest.dateText}</p><Link className={styles.primary} href={`/report/${encodeURIComponent(latest.id)}`}>저장 결과 이어보기</Link></>
                    : history.hasUndated ? <><p>날짜가 확인되지 않은 진단이 있습니다.</p><a className={styles.primary} href="#history">진단 이력 보기</a></>
                    : <><p>아직 저장된 진단이 없습니다.</p><Link className={styles.primary} href="/diagnosis">첫 진단 시작</Link><Link className={styles.secondary} href="/consultation/apply?from=dashboard">전문가 상담 신청</Link></>}
                </div>
            </section>
            <section aria-labelledby="tasks-title" className={styles.tasks}><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>QUICK ACCESS</p><h2 id="tasks-title">무엇을 진행하시겠어요?</h2></div></div>
                <div className={styles.grid}>
                    <Link href="/diagnosis"><strong>기본 자가진단</strong><span>기업의 현재 상황을 스스로 점검합니다.</span><b aria-hidden="true">→</b></Link>
                    <Link href="/enterprise-diagnosis"><strong>지원사업 배정 진단</strong><span>지원사업에서 안내받은 진단을 진행합니다.</span><b aria-hidden="true">→</b></Link>
                    <Link href="/onboarding?from=dashboard"><strong>기업정보 관리</strong><span>기업의 기본 정보를 확인하고 수정합니다.</span><b aria-hidden="true">→</b></Link>
                    <Link href="/consultation/apply?from=dashboard"><strong>전문가 상담 신청</strong><span>검토가 필요한 내용을 상담으로 연결합니다.</span><b aria-hidden="true">→</b></Link>
                </div>
            </section>
            {mentor && <section className={styles.tasks} aria-labelledby="ai-history-title">
                <div className={styles.sectionHeading}><h2 id="ai-history-title">내 AI 상담</h2></div>
                <div className={styles.grid}>
                    <Link href="/ai-mentor" prefetch={false}><strong>{mentor.ai ? 'AI 상담 시작하기' : '내 상담 열기'}</strong><span>상담 화면의 ‘내 상담’에서 전체 이력을 확인하세요.</span><b aria-hidden="true">→</b></Link>
                    {recent?.items.map(item => <Link key={item.consultationId} prefetch={false} href={'/ai-mentor?from=history&consultation=' + encodeURIComponent(item.consultationId)}>
                        <strong>{item.serviceId === 'sales' ? '영업 상담' : item.serviceId === 'startup' ? '창업 상담' : '저장한 상담'} · {item.consultationId.slice(0, 6)}</strong>
                        <span>{new Date(item.lastOwnerActionAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                        <b>저장본 보기 →</b></Link>)}
                </div>
                {!recent && <p>상담 내역을 불러오지 못했습니다. 내 상담에서 저장 동의 상태를 확인해 주세요.</p>}
            </section>}
            <section id="history" className={styles.history} aria-labelledby="history-title"><p className={styles.eyebrow}>RECENT ACTIVITY</p><h2 id="history-title">내 진단 이력</h2><p>저장된 진단 결과를 다시 확인할 수 있습니다.</p>
                {recordsRes.error ? <p role="alert">이력을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</p> : <>
                    <DiagnosisHistoryList records={history.items} profileName={profile?.user_name} profileCompany={profile?.company_name} />
                </>}
            </section>
        </main>
    </div>
}
