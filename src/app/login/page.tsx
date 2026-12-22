
'use client'

import React, { useState } from 'react';
import { serviceReturn } from '@/lib/service-return';
import Link from 'next/link';
import { signInEmail } from '@/lib/email-login';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Mail, Lock, AlertCircle, Loader2, Eye, EyeOff, CheckCircle, ArrowLeft } from 'lucide-react';
import styles from './login.module.css';
import { readRecentLogin, recordRecentLogin, type LoginMethod } from '@/lib/auth-session-bridge';
import SocialProduction from './SocialProduction';

export default function LoginPage() {

    // Mode: 'login' (returning, default), 'guest' (new), or 'reset' (password reset)
    const [mode, setMode] = useState<'guest' | 'login' | 'reset'>('login');

    // Form States
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [rememberEmail, setRememberEmail] = useState(false);

    // UI States
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [credentialFailure, setCredentialFailure] = useState(false);
    const [resetSuccess, setResetSuccess] = useState<string | null>(null);
    const [recentLogin, setRecentLogin] = useState<LoginMethod | null>(null);

    const [hasSocial, setHasSocial] = useState(false);
    const [showEmail, setShowEmail] = useState(false);
    const [loginTitle, setLoginTitle] = useState('로그인');

    // Load preferences only when browser storage is available
    React.useEffect(() => {
        const route = new URLSearchParams(window.location.search).get('next');
        if (route && route !== '/login?social=connect') {
            const target = serviceReturn(route);
            setLoginTitle(target.startsWith('/report/') ? '진단 결과 확인을 위한 로그인'
                : target === '/enterprise-diagnosis' || target.startsWith('/diagnosis?') ? '지원사업 진단 로그인'
                : target.startsWith('/diagnosis/expert?') ? '진단위원 로그인' : 'MY BizDive 로그인');
        }
        try {
            const savedEmail = localStorage.getItem('bizdive_remembered_email');
            if (savedEmail) { setEmail(savedEmail); setRememberEmail(true); }
            const recent = readRecentLogin(localStorage);
            setRecentLogin(recent);
            if (recent === 'email' || route === '/login?social=connect') setShowEmail(true);
        } catch { /* Browser storage is optional. */ }
    }, []);

    const handlePasswordReset = async () => {
        if (!email.trim()) {
            setError('가입 이메일을 입력해주세요.');
            setResetSuccess(null);
            return;
        }

        setLoading(true);
        setError(null);
        setResetSuccess(null);

        try {
            const response = await fetch('/api/auth/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: email.trim() }),
            });

            const result = await response.json();

            if (!response.ok) {
                setError(result.error || '비밀번호 재설정에 실패했습니다.');
            } else {
                setResetSuccess('가입된 계정이라면 비밀번호 재설정 이메일이 발송됩니다.');
                setError(null);
            }
        } catch {
            setError('비밀번호 재설정 중 오류가 발생했습니다.');
        } finally {
            setLoading(false);
        }
    };

    const handleLogin = async () => {
        setCredentialFailure(false);
        if (!email || !password) {
            setError('이메일과 비밀번호를 입력해주세요.');
            return;
        }

        setLoading(true);
        setError(null);
        setResetSuccess(null);

        try {
            const { data, error: signInError } = await signInEmail(email, password);

            if (signInError) {
                const code = typeof signInError.code === 'string' ? signInError.code : '';
                if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(code)) {
                    setCredentialFailure(true);
                    setError('이메일 또는 비밀번호가 일치하지 않습니다.');
                } else if (code === 'auth/too-many-requests') {
                    setError('로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.');
                } else if (code === 'auth/network-request-failed') {
                    setError('네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
                } else if (code === 'auth/session-unavailable') {
                    setError('서버 로그인 상태를 확인하지 못했습니다. 다시 로그인해 주세요.');
                } else {
                    setError('로그인할 수 없습니다. 잠시 후 다시 시도해 주세요.');
                }
            } else {
                if (!data.user) { setError('서버 로그인 상태를 확인하지 못했습니다. 다시 로그인해 주세요.'); return; }
                // Save or clear email in localStorage
                try {
                    if (rememberEmail) localStorage.setItem('bizdive_remembered_email', email);
                    else localStorage.removeItem('bizdive_remembered_email');
                    recordRecentLogin(localStorage, 'email');
                } catch { /* Browser storage is optional. */ }

                const requestedPath = new URLSearchParams(window.location.search).get('next');
                const safePath = requestedPath === '/login?social=connect' ? requestedPath : serviceReturn(requestedPath);
                window.location.replace(safePath);
            }
        } catch {
            setError('로그인 중 오류가 발생했습니다.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className={`flex min-h-screen items-center justify-center bg-slate-50 p-4 ${styles.page}`}>
            <Card className={`w-full max-w-md mx-auto ${styles.card}`}>
                <CardHeader className="px-4 pt-6 pb-4 sm:px-8 sm:pt-8">
                    <Link href="/" className="hover:opacity-80 transition-opacity flex justify-center">
                        <img
                            src="/BizDive_Logo_Confirm.png"
                            alt="BizDive Logo"
                            className="h-11 sm:h-14 max-w-full w-auto object-contain mb-1"
                            onError={(e) => (e.currentTarget.style.display = 'none')}
                        />
                    </Link>
                    <div className={`text-center ${styles.loginIntro}`}>
                        <h1 className="text-2xl font-bold leading-snug tracking-tight text-[var(--bd-ink)]">
                            {mode === 'reset' ? '비밀번호 재설정' : loginTitle}
                        </h1>
                        <CardDescription className="mt-2 break-keep text-balance text-sm leading-relaxed text-[var(--bd-text)]">
                            {mode === 'reset' 
                                ? '가입할 때 사용한 이메일을 입력해 주세요.'
                                : recentLogin ? '이전에 사용한 로그인 방법을 선택해 주세요.' : '기업진단과 상담 기록을 한곳에서 확인하세요.'}
                        </CardDescription>
                    </div>
                </CardHeader>

                <CardContent className="space-y-5 px-4 pt-1 pb-6 sm:px-8 sm:pb-8">
                    {mode !== 'reset' && <SocialProduction recentLogin={recentLogin} onAvailable={setHasSocial} />}
                    {mode !== 'reset' ? (
                        <div className={styles.emailArea}>
                            {hasSocial && <div className={styles.divider}>또는</div>}
                            <div className={styles.emailHeading}>
                                {hasSocial ? <button type="button" aria-expanded={showEmail} aria-controls="email-fields" onClick={() => setShowEmail(!showEmail)}>
                                    <Mail size={18} aria-hidden="true" />이메일로 로그인
                                </button> : <h2>이메일로 로그인</h2>}{recentLogin === 'email' && <span className={styles.socialRecent}>최근 로그인</span>}</div>
                            <div className={styles.emailFields} id="email-fields" hidden={hasSocial && !showEmail}>
                            <label htmlFor="login-email" className={styles.label}>이메일</label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--bd-text)]" />
                                <Input
                                    id="login-email"
                                    type="email"
                                    placeholder="이메일"
                                    value={email}
                                    onChange={(e) => { setEmail(e.target.value); setCredentialFailure(false); setError(null); }}
                                    className="pl-10 h-11"
                                    onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                                    disabled={loading}
                                />
                            </div>
                            <label htmlFor="login-password" className={styles.label}>비밀번호</label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--bd-text)]" />
                                <Input
                                    id="login-password"
                                    type={showPassword ? 'text' : 'password'}
                                    placeholder="비밀번호"
                                    value={password}
                                    onChange={(e) => { setPassword(e.target.value); setCredentialFailure(false); setError(null); }}
                                    className="pl-10 pr-12 h-11"
                                    onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                                    disabled={loading}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[var(--bd-text)] transition-colors hover:text-foreground"
                                    aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                    aria-pressed={showPassword}
                                >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>

                            <div className={`flex items-center justify-between px-1 ${styles.rememberRow}`}>
                                <div className="flex items-center space-x-2">
                                    <input
                                        type="checkbox"
                                        id="rememberEmail"
                                        checked={rememberEmail}
                                        onChange={(e) => setRememberEmail(e.target.checked)}
                                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                    />
                                    <label
                                        htmlFor="rememberEmail"
                                        className="text-sm font-medium text-slate-500 cursor-pointer select-none"
                                    >
                                        이메일 기억하기
                                    </label>
                                </div>
                                {!credentialFailure && <button
                                    type="button"
                                    onClick={() => { setMode('reset'); setError(null); setCredentialFailure(false); setResetSuccess(null); }}
                                    className="min-h-11 px-2 text-sm font-medium text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer select-none"
                                    disabled={loading}
                                >
                                    비밀번호 재설정
                                </button>}
                            </div>

                            {error && (
                                <div role="alert" className="flex items-start gap-2 text-destructive text-sm bg-destructive/10 p-3 rounded-lg">
                                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                                    <div><span>{error}</span>{credentialFailure && <><p className={styles.errorHint}>기존 회원은 최초 로그인 시 비밀번호 재설정이 필요할 수 있습니다.</p><button type="button" className={styles.resetLink} onClick={() => { setMode('reset'); setError(null); setCredentialFailure(false); setResetSuccess(null); }}>비밀번호 재설정</button></>}</div>
                                </div>
                            )}

                            {resetSuccess && (
                                <div className="flex items-center gap-2 text-emerald-800 text-sm bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                                    <CheckCircle className="h-4 w-4 flex-shrink-0" />
                                    <span>{resetSuccess}</span>
                                </div>
                            )}

                            <Button
                                onClick={handleLogin}
                                aria-label="로그인"
                                className={`w-full h-12 ${styles.primary}`}
                                disabled={loading}
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        로그인 중...
                                    </>
                                ) : '로그인'}
                            </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <label htmlFor="reset-email" className={styles.label}>가입 이메일</label><div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--bd-text)]" />
                                <Input
                                    id="reset-email"
                                    type="email"
                                    placeholder="가입 이메일"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="pl-10 h-11"
                                    disabled={loading}
                                />
                            </div>

                            <p className="rounded-xl border border-[var(--bd-edge)] bg-[var(--bd-base)] p-3 text-sm leading-relaxed text-[var(--bd-text)]">
                                가입한 주소로만 재설정 링크가 발송됩니다. 이메일을 받으면 링크를 열어 새 비밀번호를 설정해 주세요.
                            </p>

                            {error && (
                                <div role="alert" className="flex items-center gap-2 text-destructive text-sm bg-destructive/10 p-3 rounded-lg">
                                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {resetSuccess && (
                                <div role="status" className="flex items-center gap-2 text-emerald-800 text-sm bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                                    <CheckCircle className="h-4 w-4 flex-shrink-0" />
                                    <span>{resetSuccess}</span>
                                </div>
                            )}

                            <div className="flex flex-col gap-2 pt-2">
                                <Button
                                    onClick={handlePasswordReset}
                                    className={`w-full h-12 ${styles.primary}`}
                                    disabled={loading}
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            이메일 발송 중...
                                        </>
                                    ) : '비밀번호 재설정 이메일 발송'}
                                </Button>
                                <Button
                                    variant="ghost"
                                    onClick={() => { setMode('login'); setError(null); setResetSuccess(null); }}
                                    className="w-full min-h-11 h-auto rounded-xl whitespace-normal font-semibold text-slate-600 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-2"
                                    disabled={loading}
                                >
                                    <ArrowLeft size={16} />
                                    로그인 화면으로 돌아가기
                                </Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div >
    );
}
