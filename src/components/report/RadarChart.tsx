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
        <div className="w-full h-[320px] pb-7">
            <ResponsiveContainer width="100%" height="100%" onResize={width => setCompact(width < 360)}>
                <RadarChart cx="50%" cy="50%" outerRadius={compact ? "50%" : "70%"} data={chartData}>
                    <PolarGrid stroke="var(--bd-edge)" />
                    <PolarAngleAxis
                        dataKey="subject"
                        tick={{ fill: 'var(--bd-text)', fontSize: compact ? 10 : 12, fontWeight: 'bold' }}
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
                            stroke="var(--bd-text)"
                            strokeDasharray="5 4"
                            strokeWidth={2}
                            fill="var(--bd-field)"
                            fillOpacity={0.1}
                        />
                    )}

                    {/* Current Diagnosis (Blue/Primary) */}
                    <Radar
                        name="현재 진단"
                        dataKey="A"
                        stroke="var(--bd-action)"
                        fill="var(--bd-action)"
                        strokeWidth={2.5}
                        fillOpacity={0.18}
                    />

                    {/* Legend-like custom rendering if needed, or rely on tooltip */}
                </RadarChart>
            </ResponsiveContainer>
            {previousScores && (
                <div className="flex justify-center gap-4 mt-2 text-xs">
                    <div className="flex items-center gap-1">
                        <div className="w-5 border-t-2 border-dashed border-slate-600"></div>
                        <span className="text-slate-500">이전 진단</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <div className="w-5 border-t-2 border-indigo-700"></div>
                        <span className="text-indigo-700 font-medium">현재 진단</span>
                    </div>
                </div>
            )}
        </div>
    )
}
