import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(path, dependencies = {}) {
    const source = readFileSync(path, 'utf8')
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    const result = {}
    new Function('exports', 'require', outputText)(result, name => dependencies[name] ?? require(name))
    return result
}

const input = {
    privacyConsent: true,
    companyName: '시험 기업', contactName: '담당자', contactPhone: '010-0000-0000',
    contactEmail: 'test@example.invalid', topics: ['marketing'], purpose: 'sales', source: 'landing',
}
function api({ user = null, error = null, mail = true, fail = false, failSave = false } = {}) {
    const records = [], mails = []
    const { POST } = load('src/app/api/consultation/route.ts', {
        '@/lib/consultation': load('src/lib/consultation.ts'),
        '@/lib/supabase-server': { createClient: () => ({ auth: { getUser: () => ({ data: { user }, error }) } }) },
        '@/lib/firebase-server': { adminDb: { collection: name => {
            assert.equal(name, 'consultations')
            return { doc: () => ({ id: 'record', create: record => {
                if (failSave) throw Error('offline')
                records.push(record)
            } }) }
        } } },
        'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'timestamp' } },
        nodemailer: { createTransport: () => ({ sendMail: message => {
            if (fail) throw Error('offline')
            mails.push(message)
            return { accepted: ['admin'] }
        } }) },
    })
    return { records, mails, async submit(body = input, ip = '192.0.2.1') {
        const env = { SMTP_USERNAME: mail ? 'test@example.invalid' : '', SMTP_PASSWORD: mail ? 'test' : '' }
        const original = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]))
        Object.assign(process.env, env)
        try {
            const response = await POST(new Request('http://localhost/api/consultation', {
                method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
                body: JSON.stringify(body),
            }))
            return [response.status, await response.json()]
        } finally {
            for (const [key, value] of Object.entries(original)) {
                if (value === undefined) delete process.env[key]
                else process.env[key] = value
            }
        }
    } }
}

test('guest and member requests persist the server identity and source before notification', async () => {
    for (const user of [null, { id: 'member' }]) {
        const { submit, records, mails } = api({ user })
        assert.deepEqual(await submit(), [201, { saved: true, notified: true }])
        assert.equal(records[0].user_id, user?.id ?? null)
        assert.equal(records[0].source, 'landing')
        assert.equal(records[0].purpose, 'sales')
        assert.equal(records[0].created_at, 'timestamp')
        assert.equal(records[0].privacy_consented_at, 'timestamp')
        assert.equal(mails.length, 1)
    }
})
test('invalid fields and client identity cannot create a record', async () => {
    const { submit, records } = api()
    for (const patch of [{ companyName: '' }, { contactName: undefined }, { contactPhone: 'not a phone' },
        { contactEmail: 'invalid' }, { topics: [] }, { message: 'a'.repeat(3001) }, { user_id: 'forged' },
        { purpose: 'unknown' }, { source: 'unknown' }]) {
        assert.equal((await submit({ ...input, ...patch }))[0], 400)
    }
    assert.equal(records.length, 0)
})
test('a failed session cookie check saves a guest request and notifies once', async () => {
    for (const user of [null, { id: 'unverified' }]) {
        const { submit, records, mails } = api({ user, error: Error('expired') })
        assert.deepEqual(await submit(), [201, { saved: true, notified: true }])
        assert.equal(records.length, 1)
        assert.equal(records[0].user_id, null)
        assert.equal(records[0].privacy_consented_at, 'timestamp')
        assert.equal(mails.length, 1)
    }
})
test('consent is mandatory and the server alone sets the timestamp', async () => {
    const { submit, records, mails } = api()
    for (const privacyConsent of [undefined, false, null, 'true', 1]) {
        assert.equal((await submit({ ...input, privacyConsent }))[0], 400)
    }
    assert.equal((await submit({ ...input, privacy_consented_at: 'forged' }))[0], 400)
    assert.equal(records.length, 0)
    assert.equal(mails.length, 0)
    assert.equal((await submit())[0], 201)
})
test('repeat requests are limited by either email or address', async () => {
    const { submit, records } = api()
    assert.equal((await submit())[0], 201)
    assert.equal((await submit({ ...input, contactEmail: 'TEST@example.invalid' }, '192.0.2.2'))[0], 429)
    assert.equal((await submit({ ...input, contactEmail: 'other@example.invalid' }))[0], 429)
    assert.equal(records.length, 1)
})
test('missing SMTP and mail failure retain the application without claiming notification', async () => {
    for (const config of [{ mail: false }, { fail: true }]) {
        const { submit, records } = api(config)
        assert.deepEqual(await submit({ ...input, purpose: null, source: 'report' }),
            [201, { saved: true, notified: false, message: '알림 미발송' }])
        assert.equal(records.length, 1)
    }
    const { submit, mails } = api({ failSave: true })
    assert.equal((await submit())[0], 503)
    assert.equal(mails.length, 0)
})
