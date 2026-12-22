import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function AboutService() {
    return (
        <div className="min-h-screen bg-slate-50 py-20 px-6 md:px-12 selection:bg-indigo-900 selection:text-white">
            <div className="max-w-4xl mx-auto bg-white border border-slate-200 break-keep p-5 sm:p-10 md:p-16 shadow-sm">
                <Link href="/" className="inline-flex items-center gap-2 text-indigo-600 font-bold mb-10 hover:text-indigo-800 transition-colors">
                    <ArrowLeft className="w-4 h-4" />
                    돌아가기
                </Link>

                <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900 mb-4">
                    BizDive 소개
                </h1>
                <p className="text-slate-500 text-sm mb-12">Cube Inspiration Group., Co., Ltd.</p>

                <div className="prose prose-slate max-w-none text-slate-700 space-y-8">
                    <section>
                        <h2 className="text-xl font-bold text-slate-900 mb-3">회사 소개</h2>
                        <p>
                            (주)큐브인스피레이션그룹은 혁신적인 아이디어를 발굴하고, 데이터 기반의 객관적인 진단을 통해 스타트업과 예비 창업자들의 비즈니스 성장을 지원하는 액셀러레이팅 파트너입니다.
                        </p>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-slate-900 mb-3">AI 경영컨설팅 &amp; 창업멘토링</h2>
                        <p>비즈다이브는 기업 대표와 예비창업자가 경영과 창업 과정에서 내릴 결정을 돕습니다. AI 상담은 출시 준비 중으로, 현재는 무료 기업진단을 시작하거나 전문가 상담을 신청할 수 있습니다.</p>
                        <ul className="list-disc pl-5 mt-2 space-y-2">
                            <li>7D 기업경영진단으로 우리 기업의 강점과 보완할 영역을 확인합니다.</li>
                            <li>영업, 사업계획서 검토, 창업 아이디어 검증 등 필요한 주제로 전문가 상담을 신청합니다.</li>
                            <li>MY BizDive에서 저장한 진단 리포트를 다시 확인하고 기업정보를 관리합니다.</li>
                            <li>지원기관은 별도 관리 화면에서 참여기업의 진단과 멘토링을 관리합니다.</li>
                        </ul>
                        <Link href="/#services" className="mt-4 inline-block font-bold text-indigo-700 underline underline-offset-4">고민별 서비스 살펴보기</Link>
                    </section>

                    <section>
                        <h2 className="text-xl font-bold text-slate-900 mb-3">연락처 및 소재지</h2>
                        <ul className="list-disc pl-5 mt-2 space-y-1">
                            <li><strong>상호명:</strong> (주)큐브인스피레이션그룹 (Cube Inspiration Group., Co., Ltd)</li>
                            <li><strong>대표이메일:</strong> admin@bizdive.kr</li>

                            <li><strong>고객센터:</strong> 평일 10:00 - 17:00 (주말 및 공휴일 휴무)</li>
                        </ul>
                    </section>
                </div>
            </div>
        </div>
    );
}
