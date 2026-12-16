'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChartColumn, FileSearch, Globe, MapPin, Search, Users, Copy } from 'lucide-react';

const tools = [
  { name: 'Search analytics', path: '/seo/analytics', icon: ChartColumn, detail: 'Review traffic from Search Console and Google Analytics.' },
  { name: 'On-page analysis', path: '/seo/on-page', icon: FileSearch, detail: 'Check a page and prepare a content brief.' },
  { name: 'Site audits', path: '/seo/audits', icon: Globe, detail: 'Scan a website for technical issues.' },
  { name: 'Keyword rankings', path: '/seo/keywords', icon: Search, detail: 'Track keywords and search positions.' },
  { name: 'Competitors', path: '/seo/competitors', icon: Users, detail: 'Compare websites and review competitors.' },
  { name: 'Local SEO', path: '/seo/local', icon: MapPin, detail: 'Check business names, addresses and phone numbers.' },
];

function campaignLink(values: Record<string, string>) {
  if (Object.values(values).some(value => !value.trim())) return '';
  try {
    const url = new URL(values.destination);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    for (const key of ['source', 'medium', 'campaign']) {
      url.searchParams.set('utm_' + key, values[key].trim());
    }
    return url.href;
  } catch {
    return '';
  }
}

export default function SeoHubPage() {
  const [values, setValues] = useState({ destination: '', source: '', medium: '', campaign: '' });
  const [message, setMessage] = useState('');
  const link = campaignLink(values);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied.');
    } catch {
      setMessage('Select and copy the link above.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1>SEO tools</h1>
        <p>Check your website and track how customers find it.</p>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr] items-start">
        <nav aria-label="SEO tools" className="glass-panel divide-y divide-black/10 dark:divide-white/10">
          {tools.map(({name, path, icon: Icon, detail}) => (
            <Link key={path} href={path} className="flex items-center gap-3 p-4 sm:p-5 hover:bg-emerald-500/5">
              <span className="rounded-xl p-2.5 bg-[#dff5df] text-[#206743]"><Icon size={19} aria-hidden /></span>
              <div className="flex-1">
                <h2>{name}</h2>
                <p className="text-sm mt-1 text-[var(--text-secondary)]">{detail}</p>
              </div>
              <ArrowUpRight size={17} aria-hidden />
            </Link>
          ))}
        </nav>
        <section className="glass-panel p-5 space-y-4">
          <h2>Campaign link builder</h2>
          {([
            ['destination', 'Destination URL', 'https://example.com/trips'],
            ['source', 'Source', 'facebook'],
            ['medium', 'Medium', 'social'],
            ['campaign', 'Campaign name', 'summer-trips'],
          ] as const).map(([key, label, example]) => (
            <label key={key} className="block space-y-1.5">
              <span>{label}</span>
              <input type={key === 'destination' ? 'url' : 'text'} placeholder={example}
                className="erp-input w-full px-3" value={values[key]}
                onChange={event => {
                  setValues({ ...values, [key]: event.target.value });
                  setMessage('');
                }} />
            </label>
          ))}
          {link ? (
            <>
              <output className="block break-all rounded-xl p-3 bg-emerald-500/10">{link}</output>
              <button type="button" className="erp-btn-primary w-full" onClick={copyLink}>
                <Copy size={16} aria-hidden /> Copy campaign link
              </button>
              <p role="status">{message}</p>
            </>
          ) : <p className="text-sm text-[var(--text-secondary)]">Enter a full web address and all three campaign details to generate a tracking link.</p>}
        </section>
      </div>
    </div>
  );
}
