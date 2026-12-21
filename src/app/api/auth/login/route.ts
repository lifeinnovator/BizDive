import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase-server';

export async function POST(request: NextRequest) {
  try {
    const { idToken } = await request.json();
    if (!idToken) {
      return NextResponse.json({ error: 'Missing ID token' }, { status: 400 });
    }

    const expiresIn = 60 * 60 * 24 * 5 * 1000; // 5 days
    const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn });

    const response = NextResponse.json({ success: true });
    
    response.cookies.set('bizdive-session', sessionCookie, {
      maxAge: expiresIn / 1000,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });

    return response;
  } catch {
    console.error('Login API: session issuance failed.');
    return NextResponse.json({ error: '로그인 세션을 확인하지 못했습니다.' }, { status: 500 });
  }
}
