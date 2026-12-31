
import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { questionDisplay } from '@/utils/questionDisplay';

// Adapted to match DB Question type + frontend needs
interface Question {
    id: string;
    content: string; // Mapped from DB 'content' to UI 'text'
    score_weight: number;
    caption?: string | null;
    rubrics?: Array<{ score: number; description: string }>;
}

interface SectionData {
    id: string;
    title: string;
    desc: string;
    maxScore: number;
    questions: Question[];
}

interface QuestionSectionProps {
    section: SectionData;
    sectionIndex: number;
    answers: Record<string, boolean | number>;
    onAnswerChange: (questionId: string, value: boolean | number) => void;
}

const QuestionSection: React.FC<QuestionSectionProps> = ({
    section,
    sectionIndex,
    answers,
    onAnswerChange,
}) => {
    return (
        <section className="rounded-2xl border border-[var(--bd-edge)] bg-[var(--bd-paper)] shadow-card break-keep [overflow-wrap:anywhere]">
            <div className="border-b border-[var(--bd-edge)] px-4 py-5 sm:px-7 sm:py-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold tabular-nums">
                    <span className="text-[var(--bd-action)]">{sectionIndex + 1}번째 영역</span>
                    <span className="text-[var(--bd-text)]">배점 합계 <strong className="ml-1 text-[var(--bd-ink)]">{section.maxScore}점</strong></span>
                </div>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">{section.title}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[var(--bd-text)]">{section.desc}</p>
            </div>

            <div className="space-y-2 p-2.5 sm:p-5">
                {section.questions.map((question) => {
                    const questionId = question.id;
                    const isChecked = answers[questionId] === true;
                    const caption = question.caption && questionDisplay(question.caption);

                    if (question.rubrics?.length) {
                        return (
                            <fieldset key={questionId} className="min-w-0 scroll-mt-20 rounded-xl border border-[var(--bd-edge)] p-3 sm:p-4">
                                <legend className="max-w-full px-1 text-base font-bold leading-relaxed">{questionDisplay(question.content)}</legend>
                                <div className="mt-2 space-y-2">
                                    {question.rubrics.map((rubric) => {
                                        const selected = answers[questionId] === rubric.score
                                        return (
                                            <label key={rubric.score} className={cn(
                                                "flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--bd-action)]",
                                                selected ? "border-[var(--bd-action)] bg-[var(--bd-selected)]" : "border-[var(--bd-edge)] hover:bg-[var(--bd-base)]"
                                            )}>
                                                <input type="radio" name={questionId} value={rubric.score} checked={selected}
                                                    onChange={() => onAnswerChange(questionId, rubric.score)}
                                                    className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--bd-action)]" />
                                                <span className="min-w-0 text-[15px] leading-6">
                                                    <strong className="mr-2 text-[var(--bd-hover)]">{rubric.score}점</strong>{rubric.description}
                                                </span>
                                            </label>
                                        )
                                    })}
                                </div>
                            </fieldset>
                        )
                    }

                    return (
                        <label
                            key={questionId}
                            className={cn(
                                "flex min-h-12 scroll-mt-20 items-start gap-3 p-3 sm:p-4 rounded-xl cursor-pointer border",
                                isChecked ? "bg-[var(--bd-selected)] border-[var(--bd-action)]" : "border-[var(--bd-edge)] hover:bg-[var(--bd-base)]"
                            )}
                        >
                            <div className="relative flex-shrink-0 mt-0.5">
                                <input
                                    type="checkbox"
                                    className="peer sr-only"
                                    checked={isChecked}
                                    onChange={(e) => onAnswerChange(questionId, e.target.checked)}
                                />
                                <div
                                    className={cn(
                                        "w-6 h-6 border-2 rounded-md flex items-center justify-center transition-all",
                                        "peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--bd-action)] peer-focus-visible:ring-offset-2",
                                        isChecked
                                            ? "bg-[var(--bd-action)] border-[var(--bd-action)]"
                                            : "bg-white border-[var(--bd-field)]"
                                    )}
                                >
                                    <Check
                                        className={cn(
                                            "w-4 h-4 text-white",
                                            isChecked ? "opacity-100" : "opacity-0"
                                        )}
                                        strokeWidth={3}
                                    />
                                </div>
                            </div>
                            <div className="min-w-0 flex-1">
                                {caption && (
                                    <p className="text-sm text-[var(--bd-hover)] font-semibold mb-1">
                                        {caption}
                                    </p>
                                )}
                                <span className="text-pretty text-[15px] sm:text-base font-medium leading-relaxed">
                                    {questionDisplay(question.content)}
                                </span>
                            </div>
                        </label>
                    );
                })}
            </div>
        </section>
    );
};

export default QuestionSection;
