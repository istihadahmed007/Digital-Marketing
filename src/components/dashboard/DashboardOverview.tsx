import React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  ArrowDownLeft,
  Plane,
  ListChecks,
  Receipt,
  Stamp,
  Workflow,
  Activity,
  Users,
  ChevronRight,
} from 'lucide-react';
import type { ErpOverviewSnapshot } from '@/lib/types/erp';
import type { WorkspaceRole } from '@/lib/types/crm';
import { roleHasPermission } from '@/lib/security/auth-context';

const day = (value: string | number) =>
  new Date(value).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka',
    month: 'short',
    day: 'numeric',
  });
const money = (n: number) => '৳' + n.toLocaleString('en-IN');
type Metric = { label: string; value: number; href: string };

function ActivityChart({ data }: { data: ErpOverviewSnapshot }) {
  // Only the latest ten events are available. This is not a revenue or growth series.
  const dates = Array.from({ length: 7 }, (_, i) =>
    day(Date.parse(data.refreshedAt) - (6 - i) * 86400000),
  );
  const counts = dates.map(
    (date) =>
      data.recentActivities.filter(
        (a) =>
          day(a.created_at) === date &&
          Math.abs(Date.parse(data.refreshedAt) - Date.parse(a.created_at)) < 7 * 86400000,
      ).length,
  );
  const peak = Math.max(...counts);
  const points = counts.map((n, i) => [12 + i * 46, 84 - (67 * n) / (peak || 1)]);
  const path = points
    .map(([x, y], i) =>
      i ? `C${x - 29} ${points[i - 1][1]} ${x - 17} ${y} ${x} ${y}` : `M${x} ${y}`,
    )
    .join(' ');
  return (
    <section className="az-card az-spark">
      <div className="az-between">
        <h2>Recent activity</h2>
        <Activity size={17} />
      </div>
      <strong>{counts.reduce((a, b) => a + b, 0)}</strong>
      <small>Last 7 days · latest 10 events</small>
      <svg
        viewBox="0 0 300 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={dates.map((d, i) => d + ' ' + counts[i]).join(', ')}
      >
        <path
          vectorEffect="non-scaling-stroke"
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        {points.map(([x, y], i) => (
          <circle
            key={x}
            cx={x}
            cy={y}
            r={counts[i] === peak && peak ? 5 : 2.5}
            stroke="white"
            strokeWidth="2"
            fill="#6288f7"
          >
            <title>
              {dates[i]} · {counts[i]}
            </title>
          </circle>
        ))}
      </svg>
      <div className="az-between">
        <small>{dates[0]}</small>
        <small>{dates[6]}</small>
      </div>
    </section>
  );
}

function Bars({ metrics }: { metrics: Metric[] }) {
  const max = Math.max(1, ...metrics.map((m) => m.value));
  return (
    <section className="az-card az-bars">
      <div className="az-between">
        <h2>Operations</h2>
        <span className="az-pill">Overview</span>
      </div>
      <div className="az-columns">
        {metrics.map((m) => (
          <Link
            key={m.label}
            href={m.href}
            title={m.label + ' · ' + m.value}
            data-empty={m.value === 0}
            aria-label={m.label + ' ' + m.value}
          >
            <div style={{ height: (m.value / max) * 80 + '%' }}>
              <b>{m.value.toLocaleString('en-US')}</b>
            </div>
            <small>{m.label}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function DashboardOverview({
  initialSnapshot: data,
  audit,
  role,
}: {
  initialSnapshot: ErpOverviewSnapshot;
  role: WorkspaceRole;
  audit?: { domain: string; score: number; pages: number; issues: number; date: string | null } | null;
}) {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const metrics: Metric[] = [{ label: 'Tasks', value: data.pendingTasksCount, href: '/tasks' }];
  if (can('crm:read')) metrics.push({ label: 'Leads', value: data.activeLeads, href: '/leads' });
  if (can('customers:read'))
    metrics.push({ label: 'Clients', value: data.totalCustomers, href: '/customers' });
  if (can('bookings:read'))
    metrics.push({ label: 'Trips', value: data.confirmedBookings, href: '/bookings' });
  if (can('visas:read'))
    metrics.push({ label: 'Visas', value: data.pendingVisaApplications, href: '/visas' });

  const balances: Metric[] = [];
  if (can('expenses:read'))
    balances.push({ label: 'Expenses', value: data.monthlyExpensesBdt, href: '/expenses' });
  if (can('invoices:read'))
    balances.push(
      { label: 'Invoiced', value: data.monthlyRevenueBdt, href: '/invoices' },
      { label: 'Receivable', value: data.outstandingInvoicesAmountBdt, href: '/invoices' },
    );
  if (can('suppliers:read'))
    balances.push({ label: 'Payable', value: data.accountsPayableBdt, href: '/suppliers' });
  const primary = can('accounting:read')
    ? { label: 'Cash & bank balance', value: data.cashBankBalanceBdt, href: '/accounting' }
    : balances[0];
  const bubbles = balances.length ? balances.slice(0, 3) : metrics;
  const queue = [
    { label: 'Pending tasks', value: data.pendingTasksCount, href: '/tasks', icon: ListChecks },
    ...(can('visas:read')
      ? [
          {
            label: 'Visas in progress',
            value: data.pendingVisaApplications,
            href: '/visas',
            icon: Stamp,
          },
        ]
      : []),
    ...(can('invoices:read')
      ? [
          {
            label: 'Open invoices',
            value: data.outstandingInvoicesCount,
            href: '/invoices',
            icon: Receipt,
          },
        ]
      : []),
    ...(can('automations:read')
      ? [
          {
            label: 'Failed runs',
            value: data.automationFailuresCount,
            href: '/automations',
            icon: Workflow,
          },
        ]
      : []),
  ];
  const actions = [
    ...(can('customers:read') ? [{ label: 'Customers', href: '/customers', icon: Users }] : []),
    ...(can('bookings:read') ? [{ label: 'Bookings', href: '/bookings', icon: Plane }] : []),
    ...(can('reports:read') ? [{ label: 'Reports', href: '/reports', icon: Activity }] : []),
    { label: 'Tasks', href: '/tasks', icon: ListChecks },
  ];
  return (
    <div className="az-board">
      <section className="az-card az-balance">
        <div className="az-between">
          <h1>{primary?.label || 'Active leads'}</h1>
          <span className="az-pill">{primary ? data.baseCurrency : 'CRM'}</span>
        </div>
        <Link className="az-total" href={primary?.href || '/leads'}>
          {primary ? money(primary.value) : data.activeLeads}
        </Link>
        <div className="az-summary">
          <div className="az-orbs">
            {bubbles.map((m) => (
              <Link
                href={m.href}
                key={m.label}
                title={
                  m.label +
                  (m.label === 'Invoiced' || m.label === 'Expenses' ? ' this month' : '') +
                  ' · ' +
                  (balances.length ? money(m.value) : m.value)
                }
              >
                <strong className={money(m.value).length > 10 ? 'az-long' : ''}>
                  {balances.length ? money(m.value) : m.value}
                </strong>
                <small>{m.label}</small>
              </Link>
            ))}
          </div>
          <div className="az-actions">
            {can('reports:read') && (
              <Link className="az-button" href="/reports">
                View reports
              </Link>
            )}
            {can('bookings:write') ? (
              <Link className="az-button az-black" href="/bookings?new=1">
                New booking
              </Link>
            ) : (
              <Link className="az-button az-black" href={actions[0].href}>
                {actions[0].label}
              </Link>
            )}
          </div>
        </div>
      </section>
      <section className="az-card flex flex-wrap items-center gap-5 p-5">
        <div className="min-w-0 flex-1">
          <h2>SEO health</h2>
          <p className="break-words text-sm">
            {audit ? 'Latest completed audit · ' + audit.domain + (audit.date ? ' · ' + day(audit.date) : '')
              : audit === null ? 'Run a site audit to get your first score.' : 'Audit data unavailable.'}
          </p>
        </div>
        {audit && (
          <div className="flex flex-wrap items-center gap-6 tabular-nums">
            <div>
              <strong className="text-2xl">{audit.score}/100</strong>
              <progress aria-label="SEO health score" className="block h-2 w-28 accent-emerald-600" max={100} value={audit.score} />
            </div>
            <div><strong>{audit.pages}</strong><br />Pages crawled</div>
            <div><strong>{audit.issues}</strong><br />Issues</div>
          </div>
        )}
        <Link className="az-button" href="/seo/audits">Site audits →</Link>
      </section>
      <div className="az-charts">
        <Bars metrics={metrics} />
        <ActivityChart data={data} />
      </div>
      <section className="az-feed">
        <div className="az-between">
          <h2>Activity</h2>
          <span className="az-pill">{day(data.refreshedAt)}</span>
        </div>
        <small>
          Latest updates ·{' '}
          {new Date(data.refreshedAt).toLocaleTimeString('en-GB', {
            timeZone: 'Asia/Dhaka',
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          Dhaka
        </small>
        <ul>
          {data.recentActivities.map((item) => (
            <li key={item.id}>
              {item.type === 'payment' ? <ArrowDownLeft /> : <ArrowUpRight />}
              <span title={item.title}>{item.title}</span>
              <time dateTime={item.created_at}>{day(item.created_at)}</time>
              <small className="az-pill">{item.type.replaceAll('_', ' ')}</small>
            </li>
          ))}
        </ul>
        {!data.recentActivities.length && <p className="az-empty">No activity recorded yet.</p>}
        <div className="az-note">
          {can('crm:read') && (
            <Link href="/leads">
              <span>New enquiries</span>
              <strong>{data.newEnquiries}</strong>
            </Link>
          )}
          {can('suppliers:read') && (
            <Link href="/suppliers">
              <span>Due to suppliers</span>
              <strong>{money(data.accountsPayableBdt)}</strong>
            </Link>
          )}
        </div>
      </section>
      <section className="az-card az-trips">
        <div className="az-between">
          <h2>{can('bookings:read') ? 'Upcoming trips' : 'Quick links'}</h2>
          {can('bookings:read') && (
            <Link className="az-pill az-black" href="/bookings">
              View all
            </Link>
          )}
        </div>
        {can('bookings:read') ? (
          data.upcomingTravelDates.length ? (
            <ul>
              {data.upcomingTravelDates.map((trip) => (
                <li key={trip.bookingId} title={trip.bookingReference}>
                  <Plane />
                  <span title={trip.customerName}>
                    {trip.customerName}
                    <small className="az-reference">{trip.bookingReference}</small>
                  </span>
                  <time dateTime={trip.travelStartDate} className="az-pill">
                    {day(trip.travelStartDate)}
                  </time>
                  <span title={trip.destination}>{trip.destination}</span>
                  <span title={trip.bookingReference}>{trip.bookingReference}</span>
                  <small>{trip.status.replaceAll('_', ' ')}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="az-empty">No upcoming trips</p>
          )
        ) : (
          <div className="az-shortcuts">
            {actions.map((a) => (
              <Link key={a.href} href={a.href}>
                <a.icon />
                {a.label}
              </Link>
            ))}
          </div>
        )}
      </section>
      <section className="az-card az-queue" aria-label="Work queue">
        <div className="az-between">
          <h2>Work queue</h2>
          <Link className="az-pill" href="/tasks">
            Tasks <ChevronRight size={12} />
          </Link>
        </div>
        <div className="az-shortcuts">
          {queue.map((q) => (
            <Link href={q.href} key={q.label} title={q.label}>
              <q.icon />
              <small>{q.label}</small>
              <b>{q.value}</b>
            </Link>
          ))}
        </div>
        <div className="az-between">
          <strong>
            {can('bookings:read')
              ? data.confirmedBookings + ' confirmed'
              : data.pendingTasksCount + ' pending'}
          </strong>
          <Link href={can('bookings:read') ? '/bookings' : '/tasks'} className="az-button az-black">
            {can('bookings:read') ? 'Bookings' : 'Tasks'} <ArrowUpRight size={13} />
          </Link>
        </div>
      </section>
    </div>
  );
}
