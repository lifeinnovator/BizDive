import { createHash } from 'node:crypto'
import { FieldValue } from 'firebase-admin/firestore'
import nodemailer from 'nodemailer'
import { createClient } from '@/lib/supabase-server'
import { adminDb } from '@/lib/firebase-server'
import { consultationRequest, TOPICS } from '@/lib/consultation'

// Best effort per instance. No raw addresses are kept in the limiter.
const recent = new Map<string, number>()

function reserve(email: string, address?: string) {
    const now = Date.now()
    for (const [key, expires] of recent) if (expires <= now) recent.delete(key)
    const keys = ['email:' + email, ...(address ? ['ip:' + address] : [])]
        .map(value => createHash('sha256').update(value).digest('hex'))
    if (keys.some(key => recent.has(key)) || recent.size >= 10000) return null
    for (const key of keys) recent.set(key, now + 60_000)
    return keys
}

async function notify(company: string, topics: string[]) {
    const user = process.env.SMTP_USERNAME
    const pass = process.env.SMTP_PASSWORD
    if (!user || !pass) return false
    const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOSTNAME || 'smtps.hiworks.com',
        port: Number(process.env.SMTP_PORT || 465),
        secure: true,
        auth: { user, pass },
        connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
    })
    const result = await transport.sendMail({
        from: user, to: 'admin@bizdive.kr',
        subject: '[BizDive] 신규 전문가 상담 신청',
        text: `${company}의 상담 신청이 접수되었습니다.\n${topics.join(', ')}\nhttps://admin.bizdive.kr/ops/consultations`,
    })
    return result.accepted.length > 0
}

export async function POST(request: Request) {
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
        return Response.json({ error: '신청 형식을 확인해 주세요.' }, { status: 415 })
    }
    const body = await request.json().catch(() => null)
    const parsed = consultationRequest.safeParse(body)
    if (!parsed.success) return Response.json({ error: '신청 정보를 확인해 주세요.' }, { status: 400 })
    const data = parsed.data
    const email = data.contactEmail.toLowerCase()
    const address = request.headers.get('x-forwarded-for')?.split(',')[0].trim()
    let keys: string[] | null = null
    try {
        const client = await createClient()
        const { data: { user }, error } = await client.auth.getUser()
        if (error) return Response.json({ error: '로그인 상태를 다시 확인해 주세요.' }, { status: 401 })
        keys = reserve(email, address)
        if (!keys) return Response.json({ error: '잠시 후 다시 시도해 주세요.' }, { status: 429 })
        const ref = adminDb.collection('consultations').doc()
        await ref.create({
            id: ref.id, user_id: user?.id ?? null, status: 'pending', created_at: FieldValue.serverTimestamp(),
            privacy_consented_at: FieldValue.serverTimestamp(),
            company_name: data.companyName, contact_name: data.contactName,
            contact_phone: data.contactPhone, contact_email: email,
            message: data.message ?? '', topics: data.topics, purpose: data.purpose, source: data.source,
        })
    } catch {
        if (keys) for (const key of keys) recent.delete(key)
        return Response.json({ error: '신청 저장을 확인하지 못했습니다.' }, { status: 503 })
    }
    const topics = TOPICS.filter(topic => data.topics.includes(topic.id)).map(topic => topic.label)
    const notified = await notify(data.companyName, topics).catch(() => false)
    if (!notified) console.warn('상담 신청 저장 완료 · 알림 미발송')
    return Response.json({ saved: true, notified, ...(notified ? {} : { message: '알림 미발송' }) }, { status: 201 })
}
