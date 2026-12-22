import { createClient } from '@/lib/supabase-server'
import typography from './service-font.module.css'
import { faqs } from '@/data/faqs';

// Import Landing Components
import NavigationBar from '@/components/landing/NavigationBar';
import Hero from '@/components/landing/Hero';
import UserPathSelection from '@/components/landing/UserPathSelection';
import FounderExperience from '@/components/landing/FounderExperience';
import InstitutionExperience from '@/components/landing/InstitutionExperience';
import BannerSection from '@/components/landing/BannerSection';
import FAQSection from '@/components/landing/FAQSection';
import Footer from '@/components/landing/Footer';

export const metadata = { alternates: { canonical: 'https://www.bizdive.kr/' } }

export default async function Home() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  const member = Boolean(user)
  // FAQ Schema for SEO/GEO
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": faqs.map(faq => ({
      "@type": "Question",
      "name": faq.q,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": faq.a
      }
    }))
  };

  return (
    <div className={typography.service + " min-h-screen bg-slate-50 break-keep selection:bg-indigo-900 selection:text-white"}>
      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      
      {/* Navigation */}
      <NavigationBar member={member} />
      
      {/* Main Content Sections (Server Composed) */}
      <main>
        <Hero member={member} />
        <UserPathSelection member={member} />
        <FounderExperience />
        <BannerSection member={member} />
        <InstitutionExperience />
        <FAQSection />
      </main>
      
      {/* Footer */}
      <Footer />
    </div>
  );
}
