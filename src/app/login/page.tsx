import { headers } from 'next/headers';
import { configuredSocialProviders } from '@/lib/social-providers-server';
import { loginReturn, serviceReturn } from '@/lib/service-return';
import LoginForm from './LoginForm';

function loginTitle(next: string | undefined) {
    if (!next || next === '/login?social=connect') return '로그인';
    if (loginReturn(next).startsWith('/login?social=link-')) return '기존 계정으로 다시 로그인';
    const target = serviceReturn(next);
    if (target.startsWith('/report/')) return '진단 결과 확인을 위한 로그인';
    if (target === '/enterprise-diagnosis' || target.startsWith('/diagnosis?')) return '지원사업 진단 로그인';
    if (target.startsWith('/diagnosis/expert?')) return '진단위원 로그인';
    return 'MY BizDive 로그인';
}

export default async function LoginPage({ searchParams }: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const [requestHeaders, query] = await Promise.all([headers(), searchParams]);
    const providers = configuredSocialProviders(requestHeaders.get('host')) ?? [];
    const next = Array.isArray(query.next) ? query.next[0] : query.next;
    const value = Array.isArray(query.social) ? query.social[0] : query.social;
    const stage = value && ['connect-needed', 'connect', 'link-google', 'link-kakao', 'link-naver', 'failed', 'cancelled', 'finish'].includes(value)
        ? value : undefined;
    const emailConnect = next === '/login?social=connect';
    return <LoginForm key={emailConnect ? 'email-connect' : stage} providers={providers}
        loginTitle={loginTitle(next)} emailConnect={emailConnect} stage={stage} />;
}
