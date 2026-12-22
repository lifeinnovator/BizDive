import { Plus } from 'lucide-react'
import { faqs } from '@/data/faqs'

export default function FAQSection({ items = faqs }: { items?: typeof faqs }) {
    return (
        <section id="faq" className="scroll-mt-20 border-b border-indigo-50 bg-slate-50 px-5 py-16 sm:px-8 sm:py-20">
            <div className="mx-auto max-w-4xl">
                <h2 className="mb-8 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">자주 묻는 질문</h2>
                <div className="divide-y divide-slate-200 border-y border-slate-200">
                    {items.map(item => (
                        <details key={item.q} className="group">
                            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-5 py-5 font-bold text-slate-900 marker:hidden hover:text-indigo-700 sm:text-lg">
                                {item.q}
                                <Plus size={20} aria-hidden className="shrink-0 text-indigo-700 group-open:rotate-45" />
                            </summary>
                            <p className="max-w-3xl pb-6 leading-7 text-slate-700">{item.a}</p>
                        </details>
                    ))}
                </div>
            </div>
        </section>
    )
}
