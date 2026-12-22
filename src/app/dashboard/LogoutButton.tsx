'use client'
import { createClient } from '@/lib/supabase'

export default function LogoutButton() {
    const logout = async () => { await createClient().auth.signOut(); window.location.replace('/login') }
    return <button type="button" onClick={logout}>로그아웃</button>
}
