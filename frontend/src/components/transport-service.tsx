import { useLocale } from '../lib/locale.ts';
import SectionHeader from './section-header.tsx';

const copy = {
  en: {
    label: 'Professional work',
    intro:
      'I design, build, and operate the production software suite for logistics and internal workflows at Transport-Service AS. Alongside Pallescanner, the suite covers invoice handling, meeting-room workflows, and supporting infrastructure.',
    indexing:
      'Pallescanner handles nearly 5,000 package updates a day. It keeps a recoverable index so a restart does not mean starting from scratch. In controlled restarts, six months of history (about 140,000 package records) became available in under a second.',
    limits:
      'Synchronisation runs in bounded batches. Limiting the work in each pass makes it easier to reason about recovery and maintain the service. Over the seven-day observation window from November 21 to 28, the observed peak container RSS was 56 MB.',
  },
  no: {
    label: 'Arbeidsliv',
    intro:
      'Jeg har ansvar for arkitektur, utvikling og drift av programvaren Transport-Service AS bruker til logistikk og interne arbeidsflyter. I tillegg til Pallescanner omfatter løsningen fakturahåndtering, møteromsrutiner og tilhørende infrastruktur.',
    indexing:
      'Pallescanner håndterer nær 5 000 pakkeoppdateringer daglig. En varig indeks kan gjenopprettes, slik at tjenesten ikke må begynne på nytt etter en omstart. Ved kontrollerte omstarter var seks måneders historikk (omtrent 140 000 pakkeposter) tilgjengelig på under ett sekund.',
    limits:
      'Synkroniseringen behandler en avgrenset mengde arbeid om gangen. Det gjør det lettere å forstå hvordan tjenesten henter seg inn igjen, og enklere å vedlikeholde den. I observasjonsperioden på sju dager fra 21. til 28. november var høyeste observerte minnebruk for containeren (RSS) 56 MB.',
  },
};

export default function TransportService() {
  const text = copy[useLocale()()];
  return (
    <section
      id='transport-service'
      class='mb-16 scroll-mt-24 [&_h2]:whitespace-nowrap [&_h2]:text-[clamp(1.5rem,8vw,3rem)] md:[&_h2]:text-[clamp(1.5rem,3.6vw,3rem)]'
    >
      <SectionHeader eyebrow={text.label} title='Transport-Service AS' description={text.intro} />
      <h3 class='mb-4 text-2xl font-bold'>Pallescanner</h3>
      <div class='grid gap-5 text-base leading-7 text-muted-foreground md:grid-cols-2'>
        <p>{text.indexing}</p>
        <p>{text.limits}</p>
      </div>
    </section>
  );
}
