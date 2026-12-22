import React from 'react'
import { TrendingUp, TrendingDown, Minus } from 'lucide-react'

import { ITEMIZED_DIMENSION_KR } from '@/data/feedback'

export interface DiagnosisRecord {
    total_score: number
    dimension_scores: Record<string, number>
    created_at: string
}

interface GrowthAnalysisProps {
    current: DiagnosisRecord
    previous: DiagnosisRecord | null
}

export default function GrowthAnalysis({ current, previous }: GrowthAnalysisProps) {
    if (!previous) return null

    const scoreDiff = current.total_score - previous.total_score
    const isPositive = scoreDiff > 0
    // Formatting helper
    const fmt = (num: number) => Math.abs(num).toFixed(1)

    const dimDiffs = Object.keys(ITEMIZED_DIMENSION_KR).map(key => ({
        key,
        name: ITEMIZED_DIMENSION_KR[key],
        current: current.dimension_scores[key],
        previous: previous.dimension_scores[key],
        diff: current.dimension_scores[key] - previous.dimension_scores[key],
    }))

    // Count stats
    const improvedCount = dimDiffs.filter(d => d.diff > 0).length
    const declinedCount = dimDiffs.filter(d => d.diff < 0).length

    // Date formatting
    const prevDate = new Date(previous.created_at).toLocaleDateString('ko-KR')

    return (
        <div className="mb-0 bg-white rounded-2xl shadow-lg border border-indigo-50/50 overflow-hidden print:break-inside-avoid">
            {/* Header */}
            <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-3 bg-white">
                <div className="p-1 bg-indigo-50 rounded-lg text-indigo-600">
                    <TrendingUp className="h-4 w-4" />
                </div>
                <h3 className="text-[15px] font-bold text-slate-800">이전 진단과의 점수 변화</h3>
            </div>

            <div className="p-5 space-y-4">
                {/* 1. Total Score Change Card */}
                <div className={`rounded-xl px-5 py-4 border ${scoreDiff === 0 ? 'bg-slate-50 border-slate-200' : isPositive ? 'bg-emerald-50/60 border-emerald-100/50' : 'bg-rose-50/60 border-rose-100/50'}`}>
                    <div className="flex items-start gap-3">
                        <div className="mt-0.5">
                            {scoreDiff === 0 ? <Minus className="w-5 h-5 text-slate-500" /> : isPositive ? <TrendingUp className="w-5 h-5 text-emerald-600" /> : <TrendingDown className="w-5 h-5 text-rose-500" />}
                        </div>
                        <div>
                            <h4 className="text-[15px] font-bold text-slate-800 mb-1 leading-snug">
                                {prevDate} 대비 {scoreDiff === 0 ? '총점 변동 없음' : fmt(scoreDiff) + (isPositive ? '점 상승' : '점 하락')}
                            </h4>
                            <p className="text-slate-500 font-medium text-[12px]">
                                {improvedCount}개 영역 상승 · {declinedCount}개 영역 하락
                            </p>
                        </div>
                    </div>
                </div>

                {/* 4. Breakdown List (Simple Grid) */}
                <div className="pt-4 border-t border-gray-50 mt-1">
                    <h5 className="text-[12px] font-semibold text-slate-400 mb-3">영역별 변화</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5">
                        {dimDiffs.map(item => (
                            <div key={item.key} className="flex justify-between items-center text-[12.5px]">
                                <span className="text-slate-500 font-medium">{item.name}</span>
                                <span className="text-slate-600">{item.previous.toFixed(1)} → {item.current.toFixed(1)}점</span>
                                <span className={`font-bold ${item.diff > 0 ? 'text-emerald-600' :
                                    item.diff < 0 ? 'text-rose-500' : 'text-slate-600'
                                    }`}>
                                    {item.diff > 0 ? '+' : ''}{item.diff.toFixed(1)}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}
