import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function groupChanges(changes) {
    const groups = new Map()
    for (const { id, field, before, after } of changes) {
        if (typeof id !== 'string' || !id || id.includes('/') ||
            !['content', 'caption'].includes(field) || typeof before !== 'string' ||
            typeof after !== 'string' || !after.trim() || before === after) {
            throw Error('Invalid question change')
        }
        if (!groups.has(id)) groups.set(id, new Map())
        const fields = groups.get(id)
        if (fields.has(field)) throw Error('Duplicate question field')
        fields.set(field, { before, after })
    }
    return groups
}

export async function applyQuestions(db, changes, { apply = false } = {}) {
    const results = []
    for (const [id, fields] of groupChanges(changes)) {
        const ref = db.collection('questions').doc(id)
        const inspect = async transaction => {
            const doc = transaction ? await transaction.get(ref) : await ref.get()
            if (!doc.exists) return { id, status: 'missing' }
            const update = {}
            for (const [field, { before, after }] of fields) {
                if (doc.get(field) !== before) return { id, status: 'mismatch', field }
                update[field] = after
            }
            if (transaction) transaction.update(ref, update)
            return { id, status: transaction ? 'updated' : 'preview', fields: Object.keys(update) }
        }
        results.push(apply === true ? await db.runTransaction(inspect) : await inspect())
    }
    return results
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2)
    if (args.length && (args.length !== 1 || args[0] !== '--apply')) {
        throw Error('Use no arguments for dry-run or --apply to write')
    }
    const { version, changes } = JSON.parse(readFileSync(new URL('./questions-v2-changes.json', import.meta.url), 'utf8'))
    if (version !== 'questions-v2' || changes.length !== 59 || groupChanges(changes).size !== 54) {
        throw Error('Unexpected question set')
    }
    const { initializeApp, applicationDefault, deleteApp } = await import('firebase-admin/app')
    const { getFirestore } = await import('firebase-admin/firestore')
    const app = initializeApp({ projectId: 'bizdive', credential: applicationDefault() })
    try {
        const results = await applyQuestions(getFirestore(app), changes, { apply: args[0] === '--apply' })
        for (const result of results) console.log(JSON.stringify(result))
        const skipped = results.filter(r => r.status === 'missing' || r.status === 'mismatch').length
        console.log({ total: results.length, skipped })
        if (skipped) process.exitCode = 1
    } finally {
        await deleteApp(app)
    }
}
