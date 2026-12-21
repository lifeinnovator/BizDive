export async function questionFingerprint(questions: {id: string, dimension: string, content: string}[]) {
    const rows = questions.map(q => [q.id, q.dimension, q.content])
    rows.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows)))
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
