// A return address never grants access. Each destination verifies its own session and ownership.
const fixed = new Set(['/dashboard', '/dashboard#history', '/report/preview', '/diagnosis', '/enterprise-diagnosis', '/onboarding?from=dashboard'])
const identifier = /^[A-Za-z0-9_-]{1,256}$/

export function serviceReturn(value: string | null): string {
    const fallback = '/dashboard'
    if (!value || value.length > 1024) return fallback
    if (fixed.has(value) || /^\/report\/[A-Za-z0-9_-]{1,256}$/.test(value)) return value
    const [path, query, extra] = value.split('?')
    if (!query || extra !== undefined || !['/diagnosis', '/diagnosis/expert'].includes(path)) return fallback
    const params = new URLSearchParams(query)
    const expert = path === '/diagnosis/expert'
    const allowed = expert ? ['assignmentId'] : ['projectId', 'round', 'assignmentId']
    if (!params.has(expert ? 'assignmentId' : 'projectId')) return fallback
    for (const [key, item] of params) {
        if (!allowed.includes(key) || params.getAll(key).length !== 1) return fallback
        if (!(key === 'round' ? /^[1-9]\d{0,5}$/ : identifier).test(item)) return fallback
    }
    return path + '?' + params.toString()
}

// Only reopen the provider selection. A return path never starts a link or grants consent.
export function loginReturn(value: string | null): string {
    if (value && /^\/login\?social=link-(google|kakao|naver)$/.test(value)) return value
    return serviceReturn(value)
}

export function afterSignup(next: string): string {
    const route = serviceReturn(next)
    if (route === '/enterprise-diagnosis' || route.startsWith('/diagnosis?')) {
        return '/onboarding?next=' + encodeURIComponent(route)
    }
    return '/onboarding'
}
