// Only format text at render time. The question bank and its fingerprint use the original.
export function questionDisplay(content: string) {
    return content.replace(/\s*\(케빈쌤 강조\)/g, '').replace(/\*\*([^*]+)\*\*/g, '$1')
}
