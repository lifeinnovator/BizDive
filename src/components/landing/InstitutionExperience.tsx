export default function InstitutionExperience() {
    return (
        <div id="institutions" className="scroll-mt-20 flex flex-col gap-4">
            <h4 className="text-slate-900 font-bold text-sm">지원기관·참여기업</h4>
            <div className="flex flex-col gap-3 text-[13px] text-slate-500 font-medium">
                <a href="/enterprise-diagnosis" className="hover:text-indigo-600 transition-colors">지원사업 참여기업 진단</a>
                <a href="https://admin.bizdive.kr" className="hover:text-indigo-600 transition-colors">기관 담당자 로그인</a>
                <a href="/admin/demo" className="hover:text-indigo-600 transition-colors">기관용 서비스 둘러보기</a>
                <a href="https://admin.bizdive.kr/institution-inquiry" className="hover:text-indigo-600 transition-colors">기관 도입 문의</a>
            </div>
        </div>
    )
}
