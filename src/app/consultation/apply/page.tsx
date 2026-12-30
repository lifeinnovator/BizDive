'use client'

import React, { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import Link from 'next/link'

import { Button } from '@/components/ui/button'
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { consultationForm as formSchema, CONSULTATION_PRIVACY_NOTICE, TOPICS } from '@/lib/consultation'

export default function ConsultationApplyPage() {
    return <React.Suspense fallback={<p role="status">상담 신청서를 준비하고 있습니다.</p>}><Application /></React.Suspense>
}

function Application() {
    const params = useSearchParams()
    const from = params.get('from')
    const back = from === 'report' ? '/dashboard#history' : from === 'dashboard' ? '/dashboard' : '/'
    const backText = from === 'report' ? '내 진단 이력으로 돌아가기' : from === 'dashboard' ? 'MY BizDive로 돌아가기' : '서비스 소개로 돌아가기'
    const purpose = params.get('purpose')
    const preset: { topic: typeof TOPICS[number]['id']; message: string } | null = purpose === 'document' ? { topic: 'other', message: '사업계획서 또는 IR 자료 검토를 상담하고 싶습니다.' }
        : purpose === 'startup' ? { topic: 'business_strategy', message: '창업 아이디어를 구체화하는 멘토링을 받고 싶습니다.' }
        : purpose === 'sales' ? { topic: 'marketing', message: '영업 과정에서 구매 결정으로 이어지지 않는 이유를 상담하고 싶습니다.' }
        : null
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [result, setResult] = useState<'notified' | 'stored' | null>(null)

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            companyName: '',
            contactName: '',
            contactPhone: '',
            contactEmail: '',
            topics: preset ? [preset.topic] : [],
            message: preset?.message ?? '',
            privacyConsent: false,
        },
    })

    async function onSubmit(values: z.infer<typeof formSchema>) {
        setIsSubmitting(true)
        try {
            const response = await fetch('/api/consultation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...values, purpose: preset ? purpose : null,
                    source: from === 'report' || from === 'dashboard' ? from : 'landing',
                }),
            })
            const body = await response.json()
            if (!response.ok || !body.saved) {
                alert(body.error || '신청 저장을 확인하지 못했습니다.')
                return
            }
            setResult(body.notified ? 'notified' : 'stored')
        } catch {
            alert('신청 상태를 확인하지 못했습니다. 다시 신청하기 전에 접수 여부를 확인해 주세요.')
        } finally {
            setIsSubmitting(false)
        }
    }

    if (result) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-100 p-8 text-center"
                >
                    <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6 text-emerald-600">
                        <CheckCircle2 size={32} />
                    </div>
                    <h2 className="text-2xl font-bold text-slate-800 mb-4">신청이 완료되었습니다</h2>
                    <p className="text-slate-500 mb-8 leading-relaxed">
                        전문가 매칭 신청이 성공적으로 접수되었습니다. <br />
                        {result === 'notified' ? '남겨주신 연락처로 1~2영업일 내에 담당 컨설턴트가 연락드릴 예정입니다.' : '신청은 저장되었지만 담당자에게 알림을 보내지 못했습니다. 다시 신청하지 않으셔도 됩니다.'}
                    </p>
                    <Link href={back} className="flex min-h-12 w-full items-center justify-center rounded-lg bg-indigo-600 font-bold text-white hover:bg-indigo-700">{backText}
                    </Link>
                </motion.div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mx-auto">
                <Link href={back} className="inline-flex items-center text-sm font-medium text-slate-500 hover:text-slate-800 mb-8 transition-colors">
                    <ArrowLeft size={16} className="mr-2" />
                    {backText}
                </Link>

                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="bg-indigo-950 p-8 sm:p-10 text-white">
                        <h1 className="text-2xl sm:text-3xl font-bold mb-3">전문가 1:1 맞춤 컨설팅 신청</h1>
                        <p className="text-indigo-200 text-sm sm:text-base">
                            {from === 'report' ? '진단 결과는 자동 첨부되지 않습니다. 상담받고 싶은 영역과 질문만 적어주세요.' : preset ? '선택하신 목적에 맞춰 관심 분야와 상담 내용을 채워 두었습니다. 자유롭게 수정하세요.' : '진단 없이도 신청할 수 있습니다. 지금 가장 궁금한 점을 알려주세요.'}
                        </p>
                    </div>

                    <div className="p-8 sm:p-10">
                        <Form {...form}>
                            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">

                                {/* 기업 정보 */}
                                <div className="space-y-4">
                                    <h3 className="text-lg font-bold text-slate-800 border-b pb-2">기본 정보</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <FormField
                                            control={form.control}
                                            name="companyName"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="font-bold text-slate-700">기업명</FormLabel>
                                                    <FormControl>
                                                        <Input placeholder="예: 비즈다이브 주식회사" {...field} className="h-12 bg-slate-50" />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="contactName"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="font-bold text-slate-700">담당자 성함/직급</FormLabel>
                                                    <FormControl>
                                                        <Input placeholder="예: 홍길동 대표" {...field} className="h-12 bg-slate-50" />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <FormField
                                            control={form.control}
                                            name="contactEmail"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="font-bold text-slate-700">이메일</FormLabel>
                                                    <FormControl>
                                                        <Input type="email" placeholder="example@bizdive.com" {...field} className="h-12 bg-slate-50" />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="contactPhone"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel className="font-bold text-slate-700">연락처</FormLabel>
                                                    <FormControl>
                                                        <Input placeholder="010-0000-0000" {...field} className="h-12 bg-slate-50" />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                </div>

                                {/* 상담 내용 */}
                                <div className="space-y-4 pt-4 border-t">
                                    <h3 className="text-lg font-bold text-slate-800 pb-2">상담 희망 내용</h3>

                                    <FormField
                                        control={form.control}
                                        name="topics"
                                        render={() => (
                                            <FormItem>
                                                <FormLabel className="font-bold text-slate-700 mb-3 block">어떤 분야의 상담이 필요하신가요? (다중 선택 가능)</FormLabel>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    {TOPICS.map((topic) => (
                                                        <FormField
                                                            key={topic.id}
                                                            control={form.control}
                                                            name="topics"
                                                            render={({ field }) => {
                                                                return (
                                                                    <FormItem
                                                                        key={topic.id}
                                                                        className="flex flex-row items-start space-x-3 space-y-0 rounded-md border border-slate-200 p-3 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
                                                                    >
                                                                        <FormControl>
                                                                            <Checkbox
                                                                                checked={field.value?.includes(topic.id)}
                                                                                onCheckedChange={(checked) => {
                                                                                    return checked
                                                                                        ? field.onChange([...field.value, topic.id])
                                                                                        : field.onChange(
                                                                                            field.value?.filter(
                                                                                                (value) => value !== topic.id
                                                                                            )
                                                                                        )
                                                                                }}
                                                                            />
                                                                        </FormControl>
                                                                        <FormLabel className="font-normal cursor-pointer w-full text-[14px]">
                                                                            {topic.label}
                                                                        </FormLabel>
                                                                    </FormItem>
                                                                )
                                                            }}
                                                        />
                                                    ))}
                                                </div>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="message"
                                        render={({ field }) => (
                                            <FormItem className="pt-4">
                                                <FormLabel className="font-bold text-slate-700">추가 전달 사항 (선택)</FormLabel>
                                                <FormControl>
                                                    <Textarea
                                                        placeholder="기업이 현재 겪고 있는 가장 주된 고민이나 컨설턴트에게 미리 알려주고 싶은 내용을 자유롭게 작성해주세요."
                                                        className="min-h-[120px] bg-slate-50 resize-y"
                                                        {...field}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>

                                <FormField
                                    control={form.control}
                                    name="privacyConsent"
                                    render={({ field }) => (
                                        <FormItem className="border-t pt-4">
                                            <div className="flex items-start gap-3">
                                                <FormControl>
                                                    <Checkbox
                                                        checked={field.value}
                                                        onCheckedChange={value => field.onChange(value === true)}
                                                        disabled={isSubmitting}
                                                        aria-required="true"
                                                    />
                                                </FormControl>
                                                <FormLabel className="cursor-pointer whitespace-pre-line break-keep text-sm leading-6 text-slate-700">
                                                    {CONSULTATION_PRIVACY_NOTICE}
                                                </FormLabel>
                                            </div>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <Button
                                    type="submit"
                                    className="w-full h-14 text-lg font-bold bg-indigo-900 hover:bg-indigo-800 text-white rounded-xl shadow-md transition-all mt-4"
                                    disabled={isSubmitting || !form.watch('privacyConsent')}
                                >
                                    {isSubmitting ? '신청 처리 중...' : '전문가 매칭 신청하기'}
                                </Button>
                            </form>
                        </Form>
                    </div>
                </div>
            </div>
        </div>
    )
}
