import React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  ChevronRight,
  Users,
  Plane,
  Plus,
  ContactRound,
  ListChecks,
  FileText,
  Wallet,
  Receipt,
  Clock3,
  Landmark,
} from 'lucide-react';
import type { ErpOverviewSnapshot } from '@/lib/types/erp';
import type { WorkspaceRole } from '@/lib/types/crm';
import { roleHasPermission } from '@/lib/security/auth-context';

const panel = 'rounded-2xl border border-[#dfe7e2] bg-white dark:bg-[#16251d] dark:border-white/10';
const muted = 'text-[#56675e] dark:text-[#afc4b9]';
const row =
  'flex items-center gap-3 px-4 sm:px-5 py-3 hover:bg-emerald-50/60 dark:hover:bg-white/5';
const money = (value: number) => '৳' + value.toLocaleString('en-IN');
const date = (value: string, options: Intl.DateTimeFormatOptions) =>
  new Date(value).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', ...options });

function Heading({ title, href, action }: { title: string; href?: string; action?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 pt-5 pb-3">
      <h2 className="text-[17px] leading-6 font-semibold tracking-tight">{title}</h2>
      {href && (
        <Link
          href={href}
          className="flex items-center gap-1 text-sm font-medium text-emerald-800 dark:text-lime-300 hover:underline"
        >
          {action}
          <ChevronRight size={15} aria-hidden />
        </Link>
      )}
    </div>
  );
}

type Metric = { title: string; value: number; icon: typeof Users; href: string; color: string };

export function DashboardOverview({
  initialSnapshot: data,
  role,
}: {
  initialSnapshot: ErpOverviewSnapshot;
  role: WorkspaceRole;
}) {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const queue = [
    { label: 'Pending tasks', count: data.pendingTasksCount, href: '/tasks' },
    ...(can('visas:read') ? [{ label: 'Visas in progress', count: data.pendingVisaApplications, href: '/visas' }] : []),
    ...(can('invoices:read') ? [{ label: 'Open invoices', count: data.outstandingInvoicesCount, href: '/invoices' }] : []),
    ...(can('automations:read') ? [{ label: 'Failed runs', count: data.automationFailuresCount, href: '/automations' }] : []),
  ];
  const metrics: Metric[] = [
    {
      title: 'Customers',
      value: data.totalCustomers,
      icon: Users,
      href: '/customers',
      color: 'bg-[#dff5df] text-[#206743]',
    },
  ];
  if (can('crm:read'))
    metrics.push({
      title: 'Active leads',
      value: data.activeLeads,
      icon: ContactRound,
      href: '/leads',
      color: 'bg-[#e3efff] text-[#335eaa]',
    });
  if (can('bookings:read'))
    metrics.push({
      title: 'Confirmed bookings',
      value: data.confirmedBookings,
      icon: Plane,
      href: '/bookings',
      color: 'bg-[#eee9ff] text-[#6647a6]',
    });
  if (can('crm:read')) metrics.push({
    title: 'New enquiries',
    value: data.newEnquiries,
    icon: ListChecks,
    href: '/leads',
    color: 'bg-[#fff0d7] text-[#925312]',
  });
  const balances: [string, number, string, typeof Users][] = [];
  if (can('invoices:read')) {
    balances.push(
      ['Invoiced this month', data.monthlyRevenueBdt, '/invoices', Receipt],
      ['Payments due', data.outstandingInvoicesAmountBdt, '/invoices', FileText],
    );
  }
  if (can('expenses:read'))
    balances.push(['Expenses this month', data.monthlyExpensesBdt, '/expenses', Wallet]);
  if (can('suppliers:read'))
    balances.push(['Due to suppliers', data.accountsPayableBdt, '/suppliers', Landmark]);

  return (
    <div className="space-y-5 pb-6 sm:pb-8 text-sm leading-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[26px] sm:text-[30px] leading-tight font-semibold tracking-[-0.035em]">
            Operations dashboard
          </h1>
          <p className={`text-[13px] sm:text-sm mt-1.5 ${muted}`}>
            {date(data.refreshedAt, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>
        {can('bookings:write') && (
          <Link
            href="/bookings?new=1"
            className="inline-flex items-center gap-2 rounded-xl px-3 sm:px-4 h-11 bg-[#163d2b] hover:bg-[#255b41] text-white dark:bg-lime-300 dark:text-green-950 font-semibold"
          >
            <Plus size={18} aria-hidden />
            New booking
          </Link>
        )}
      </div>
      <section className="rounded-2xl bg-[#103B35] p-5 text-white sm:p-6" aria-label="Work queue">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Work queue</h2>
          <span className="text-xs text-emerald-100">Updated {new Date(data.refreshedAt).toLocaleTimeString('en-GB', {timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit'})} · Dhaka</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {queue.map(({ label, count, href }) => (
            <Link key={href} href={href} className="flex min-w-36 flex-1 items-center justify-between gap-3 rounded-xl bg-white/10 p-4 hover:bg-white/20 focus-visible:outline-2">
              <span>
                <span className="block text-xs text-emerald-50">{label}</span>
                <strong className={href === '/automations' && count ? 'text-2xl text-amber-300' : 'text-2xl'}>{count}</strong>
              </span>
              <ArrowUpRight size={17} aria-hidden />
            </Link>
          ))}
        </div>
      </section>
      <div
        className={`grid gap-3 sm:gap-4 ${metrics.length === 4 ? 'grid-cols-2 xl:grid-cols-4' : metrics.length === 3 ? 'min-[600px]:grid-cols-3' : 'grid-cols-2'}`}
      >
        {metrics.map(({ title, value, icon: Icon, href, color }) => (
          <Link
            key={title}
            href={href}
            className={`${panel} group p-4 sm:p-5 transition-colors hover:border-emerald-600`}
          >
            <div className="flex items-center justify-between">
              <span className={`grid place-items-center size-9 rounded-xl ${color}`}>
                <Icon size={19} aria-hidden />
              </span>
              <ArrowUpRight
                size={17}
                className="text-slate-400 group-hover:text-emerald-600"
                aria-hidden
              />
            </div>
            <p className="mt-3 text-[28px] sm:text-[32px] font-semibold tracking-tight leading-tight tabular-nums">
              {value.toLocaleString('en-US')}
            </p>
            <p className={`mt-1 font-medium ${muted}`}>{title}</p>
          </Link>
        ))}
      </div>
      <div
        className={`grid gap-5 ${can('bookings:read') && balances.length ? 'lg:grid-cols-[minmax(0,1.55fr)_minmax(19rem,1fr)]' : ''}`}
      >
        {can('bookings:read') && (
          <section className={`${panel} min-w-0`}>
            <Heading title="Upcoming trips" href="/bookings" action="All bookings" />
            {data.upcomingTravelDates.length === 0 ? (
              <div className="text-center px-4 py-6">
                <svg viewBox="0 0 260 100" className="mx-auto w-56 max-w-full" aria-hidden="true">
                  <circle cx="161" cy="44" r="32" fill="#e1f5bc" />
                  <path d="M12 85Q62 38 108 62L145 80Q199 34 248 85Z" fill="#c0e3cc" />
                  <path d="M9 85Q76 78 120 57T212 85Z" fill="#7bb79b" />
                  <path d="M69 85Q170 49 251 85Z" fill="#316c54" />
                  <path
                    d="M35 52C47 17 97 17 89 37S56 22 127 16"
                    stroke="#489371"
                    strokeWidth="2"
                    strokeDasharray="4 5"
                    fill="none"
                  />
                  <path d="M128 16l32-11-19 23-2-10z" fill="#184934" />
                  <path d="M139 18l21-13-17 16" fill="#8bce89" />
                </svg>
                <p className="font-semibold text-base mt-2">No upcoming trips</p>
                <p className={`mt-1 ${muted}`}>Bookings with a travel date will appear here.</p>
              </div>
            ) : (
              <ul className="divide-y divide-black/5 dark:divide-white/10 pb-2">
                {data.upcomingTravelDates.slice(0, 4).map((trip) => (
                  <li key={trip.bookingId} className="flex items-center gap-3 px-4 sm:px-5 py-3">
                    <time
                      dateTime={trip.travelStartDate}
                      className="shrink-0 rounded-xl bg-[#eef6ed] text-[#22583c] text-center w-12 py-1"
                    >
                      <span className="block text-xs font-medium">
                        {date(trip.travelStartDate, { month: 'short' })}
                      </span>
                      <span className="text-lg font-semibold">
                        {date(trip.travelStartDate, { day: '2-digit' })}
                      </span>
                    </time>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{trip.destination}</p>
                      <p className={`truncate text-[13px] ${muted}`}>
                        {trip.customerName} · {trip.bookingReference}
                      </p>
                    </div>
                    <span className="rounded-md bg-black/5 dark:bg-white/10 capitalize text-xs font-medium px-2 py-1">
                      {trip.status.replaceAll('_', ' ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {balances.length > 0 && (
          <section className={`${panel} pb-2`}>
            <Heading
              title="Finance"
              href={can('reports:read') ? '/reports' : undefined}
              action="Reports"
            />
            <div className="divide-y divide-black/5 dark:divide-white/10">
              {balances.map(([label, amount, href, Icon]) => (
                <Link key={label} href={href} className={`${row} flex-wrap min-h-14`}>
                  <Icon size={17} className={muted} aria-hidden />
                  <span className={muted}>{label}</span>
                  <span className="ml-auto tabular-nums font-semibold">{money(amount)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
        <section className={`${panel} col-span-full pb-2`}>
          <Heading title="Recent activity" />
          {data.recentActivities.length === 0 && (
            <p className={`flex items-center gap-2 px-5 pb-4 ${muted}`}>
              <Clock3 size={17} />
              No activity recorded yet.
            </p>
          )}
          <ul className="divide-y divide-black/5 dark:divide-white/10">
            {data.recentActivities.slice(0, 5).map((item) => (
              <li key={item.id} className="flex gap-3 items-center px-4 sm:px-5 py-3">
                <Clock3 size={16} className={`shrink-0 ${muted}`} aria-hidden />
                <span className="break-words min-w-0">{item.title}</span>
                <time
                  className={`ml-auto text-[13px] shrink-0 ${muted}`}
                  dateTime={item.created_at}
                >
                  {date(item.created_at, { day: 'numeric', month: 'short' })}
                </time>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
