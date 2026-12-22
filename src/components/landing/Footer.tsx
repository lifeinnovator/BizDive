import Link from 'next/link';
import Image from 'next/image';

const Footer = () => {
    return (
        <footer className="bg-white py-16 sm:py-24 px-6 md:px-12 border-t border-slate-200">
            <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start gap-12">
                <div className="flex flex-col items-start gap-4 max-w-sm">
                    <Link href="/" className="mb-2">
                        <Image
                            src="/BizDive_Logo_Confirm.png"
                            alt="BizDive"
                            width={165}
                            height={44}
                            className="h-9 sm:h-11 w-auto"
                        />
                    </Link>
                    <p className="text-[14px] text-slate-500 font-medium leading-relaxed break-keep">
                        <strong className="mb-1 block font-bold text-indigo-950">AI 경영컨설팅 &amp; 창업멘토링</strong>
                        비즈니스의 고민을 깊이 들여다보고, 성장의 해답을 찾습니다.
                    </p>
                    <div className="flex flex-col gap-1 mt-2">
                        <p className="text-[13px] text-slate-400">
                             문의 <a href="mailto:admin@bizdive.kr" className="text-indigo-600 hover:underline">admin@bizdive.kr</a>
                        </p>
                        <p className="text-[12px] text-slate-400 mt-2 font-medium tracking-wide">
                            © 2026 Cube Inspiration Group., Co., Ltd. All rights reserved.
                        </p>
                    </div>
                </div>
                
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-8 xl:gap-16">
                    <div className="flex flex-col gap-4">
                        <h4 className="text-slate-900 font-bold text-sm">서비스</h4>
                        <div className="flex flex-col gap-3 text-[13px] text-slate-500 font-medium">
                            <Link href="/#services" prefetch={false} className="hover:text-indigo-600 transition-colors">서비스 안내</Link>
                            <Link href="/about" className="hover:text-indigo-600 transition-colors">BizDive 소개</Link>
                            <Link href="/consultation/apply" prefetch={false} className="hover:text-indigo-600 transition-colors">전문가 상담</Link>
                        </div>
                    </div>
                    
                    <div className="flex flex-col gap-4">
                        <h4 className="text-slate-900 font-bold text-sm">법적 고지</h4>
                        <div className="flex flex-col gap-3 text-[13px] text-slate-500 font-medium">
                            <Link href="/terms" className="hover:text-indigo-600 transition-colors">이용약관</Link>
                            <Link href="/privacy" className="hover:text-indigo-600 transition-colors">개인정보처리방침</Link>
                        </div>
                    </div>
                    <div className="flex flex-col gap-4">
                        <h4 className="text-slate-900 font-bold text-sm">기관·사업 운영</h4>
                        <div className="flex flex-col gap-3 text-[13px] text-slate-500 font-medium">
                            <a href="https://admin.bizdive.kr" className="hover:text-indigo-600 transition-colors">기관 담당자 로그인</a>
                            <a href="https://admin.bizdive.kr/institution-inquiry" className="hover:text-indigo-600 transition-colors">기관 도입 문의</a>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
};

export default Footer;
