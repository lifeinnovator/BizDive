type RecordInput = { id?: unknown; total_score?: unknown; created_at?: unknown; stage_result?: unknown; company_name?: unknown; scoreBasis?: unknown; savedGrade?: unknown; score_basis?: unknown; saved_grade?: unknown }
type DisplayRecord = { id: string; total_score: number | null; created_at: string | null; stage_result: string; company_name?: string; scoreBasis?: string; savedGrade?: string }
export function historyBasisLabel(basis?: string) {
    return basis === '7영역 평균' ? basis : '이전 기준'
}

export function prepareHistory(input: RecordInput[]) {
    const parsed = input.flatMap(record => {
        if (typeof record.id !== 'string' || !record.id) return []
        const score = typeof record.total_score === 'number' && Number.isFinite(record.total_score) ? record.total_score : null
        const date = typeof record.created_at === 'string' && Number.isFinite(Date.parse(record.created_at)) ? record.created_at : null
        return [{ id: record.id, score, date, scoreText: score === null ? '점수 미확인' : `${score.toFixed(1)}점`,
            dateText: date ? new Date(date).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }) : '날짜 미확인',
            stage_result: typeof record.stage_result === 'string' ? record.stage_result : '',
            company_name: typeof record.company_name === 'string' ? record.company_name : undefined,
            scoreBasis: typeof record.scoreBasis === 'string' ? record.scoreBasis : typeof record.score_basis === 'string' ? record.score_basis : undefined,
            savedGrade: typeof record.savedGrade === 'string' ? record.savedGrade : typeof record.saved_grade === 'string' ? record.saved_grade : undefined }]
    })
    const dated = parsed.filter(record => record.date !== null).sort((a, b) => Date.parse(b.date!) - Date.parse(a.date!))
    const complete: DisplayRecord[] = dated.filter(record => record.score !== null).map(record => ({ id: record.id, total_score: record.score!, created_at: record.date!, stage_result: record.stage_result, company_name: record.company_name, scoreBasis: record.scoreBasis, savedGrade: record.savedGrade }))
    return { latest: dated[0] ?? null, hasUndated: parsed.some(record => record.date === null), complete,
        items: [...dated, ...parsed.filter(record => record.date === null)].map(record => ({ id: record.id, total_score: record.score, created_at: record.date, stage_result: record.stage_result, company_name: record.company_name, scoreBasis: record.scoreBasis, savedGrade: record.savedGrade })),
        incomplete: parsed.filter(record => record.date === null || record.score === null) }
}
