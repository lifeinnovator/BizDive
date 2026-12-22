'use client'

import { useState, useSyncExternalStore } from 'react'
import {
    Radar,
    RadarChart,
    PolarGrid,
    PolarAngleAxis,
    PolarRadiusAxis,
    ResponsiveContainer,
} from 'recharts'

import { assessDimensions } from '@/utils/diagnosisInterpretation'
import { ITEMIZED_DIMENSION_KR } from '@/data/feedback'

interface RadarChartProps {
    sectionScores: Record<string, number>;
    previousScores?: Record<string, number>;
}

const SECTIONS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

const subscribe = () => () => {}

export default function DiagnosisRadarChart({ sectionScores, previousScores }: RadarChartProps) {
    const [compact, setCompact] = useState(true)
    const mounted = useSyncExternalStore(subscribe, () => true, () => false)

    if (!assessDimensions(sectionScores).complete) {
        return <p className="p-4 text-sm text-slate-600">일곱 영역의 점수가 모두 확인될 때 방사형 그래프를 표시합니다.</p>
    }
    const chartData = SECTIONS.map((key) => ({
        subject: ITEMIZED_DIMENSION_KR[key] || key,
        A: sectionScores[key],
        B: previousScores?.[key],
        fullMark: 100,
    }))

    if (!mounted) {
        return <div className="w-full h-[320px] bg-slate-50/50 animate-pulse rounded-xl" />
    }

    return (
        <div className="w-full h-[320px]">
            <ResponsiveContainer width="100%" height="100%" onResize={width => setCompact(width < 360)}>
                <RadarChart cx="50%" cy="50%" outerRadius={compact ? "50%" : "70%"} data={chartData}>
                    <PolarGrid stroke="hsl(210, 40%, 90%)" />
                    <PolarAngleAxis
                        dataKey="subject"
                        tick={{ fill: 'hsl(215, 25%, 27%)', fontSize: compact ? 10 : 12, fontWeight: 'bold' }}
                    />
                    <PolarRadiusAxis
                        angle={30}
                        domain={[0, 100]}
                        tick={false}
                        axisLine={false}
                    />

                    {/* Previous Diagnosis (Gray) */}
                    {previousScores && (
                        <Radar
                            name="이전 진단"
                            dataKey="B"
                            stroke="#64748b"
                            fill="#94a3b8"
                            fillOpacity={0.3}
                        />
                    )}

                    {/* Current Diagnosis (Blue/Primary) */}
                    <Radar
                        name="현재 진단"
                        dataKey="A"
                        stroke="hsl(238, 55%, 50%)"
                        fill="hsl(238, 55%, 50%)"
                        fillOpacity={0.4}
                    />

                    {/* Legend-like custom rendering if needed, or rely on tooltip */}
                </RadarChart>
            </ResponsiveContainer>
            {previousScores && (
                <div className="flex justify-center gap-4 mt-2 text-xs">
                    <div className="flex items-center gap-1">
                        <div className="w-3 h-3 bg-slate-400/20 border border-slate-400 rounded-full"></div>
                        <span className="text-slate-500">이전 진단</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <div className="w-3 h-3 bg-indigo-600/40 border border-indigo-600 rounded-full"></div>
                        <span className="text-indigo-700 font-medium">현재 진단</span>
                    </div>
                </div>
            )}
        </div>
    )
}
