import { decisions, choicesFor, fieldName, matchesDecision, purposeName, type Decision } from '@/lib/ai-mentor/decision-guide';
import { PURPOSES, type Field } from '@/lib/ai-mentor/draft';
import styles from './MentorWorkspace.module.css';

type Choose = (id: string, question: string) => void;
const featured = [
  { title: '계약 정체', topics: ['영업·고객관리'], services: ['sales'] },
  { title: '첫 유료 고객', topics: ['첫 고객·판로'], services: ['startup'] },
  { title: '사업계획서·IR 검토', topics: ['사업계획·지원사업', '투자 준비·성장 전환'], services: ['plan', 'grant', 'ir'] },
];
const primary = [...decisions.consulting, ...decisions.mentoring];

function Guide({ item, select, include }: { item: Decision; select: Choose; include?: string[] }) {
  return <div className={styles.guideBody}>
    {include && <strong>{item.question}</strong>}
    <dl>
      <dt>검토 방법</dt><dd>{item.method}</dd>
      <dt>기대 산출물</dt><dd>{item.output}</dd>
    </dl>
    {choicesFor(item).filter(({ service }) => !include || include.includes(service.id)).map(({ service, label }) =>
      <button key={service.id} onClick={() => select(service.id, item.question)}>
        <b>{label}</b><span>{fieldName[service.field]} · {service.title} · {purposeName(service) ?? PURPOSES[service.purpose]}</span>
      </button>)}
  </div>;
}

export function FeaturedDecisions({ select }: { select: Choose }) {
  return <section className={styles.featured} aria-label="주요 상담 질문">
    {featured.map(({ title, topics, services }) => <details key={title} name="mentor-featured">
      <summary>{title}</summary>
      {primary.filter(item => topics.includes(item.topic)).map(item =>
        <Guide key={item.topic} item={item} select={select} include={services} />)}
    </details>)}
  </section>;
}

export function DecisionGuide({ field, query, select }: { field: Field; query: string; select: Choose }) {
  const matches = decisions[field].filter(item => matchesDecision(item, query));
  if (!matches.length) return null;
  return <section className={styles.decisionList} aria-label="문제별 탐색">
    {Array.from(new Set(matches.map(item => item.group))).map(group => <section key={group}>
      <h3>{group}</h3>
      {matches.filter(item => item.group === group).map(item => <details key={item.topic} name="mentor-topics">
        <summary><b>{item.topic}</b><span>{item.question}</span></summary>
        <Guide item={item} select={select} />
      </details>)}
    </section>)}
  </section>;
}
