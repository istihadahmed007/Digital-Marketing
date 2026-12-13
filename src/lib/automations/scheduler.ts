/**
 * NexusFlow Timezone-Aware Scheduler & Delay Calculator
 * Defaults to Asia/Dhaka (UTC+6) per Azraq Trips business requirements.
 */

export type ScheduleFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';

export interface ScheduleConfig {
  frequency?: ScheduleFrequency;
  timezone?: string;
  run_hour?: number; // 0-23 in target timezone (default 9)
  day_of_week?: number; // 0 (Sun) - 6 (Sat) (default 1 = Monday)
  day_of_month?: number; // 1-28 (default 1)
}

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sun ... 6 = Sat
  dateStr: string; // YYYY-MM-DD
  timezone: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedDateParts(
  date: Date = new Date(),
  timezone: string = 'Asia/Dhaka'
): ZonedDateParts {
  let validTz = timezone || 'Asia/Dhaka';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: validTz });
  } catch {
    validTz = 'Asia/Dhaka';
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: validTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }

  const year = Number(map.year || date.getUTCFullYear());
  const month = Number(map.month || date.getUTCMonth() + 1);
  const day = Number(map.day || date.getUTCDate());
  let hour = Number(map.hour || 0);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute || 0);
  const weekday = WEEKDAY_MAP[map.weekday || 'Mon'] ?? 1;

  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday,
    dateStr,
    timezone: validTz,
  };
}

/**
 * Computes ISO week identifier in the zoned calendar so weekly schedules never duplicate within the same week.
 */
function getWeekSlotKey(parts: ZonedDateParts): string {
  const utcEquivalent = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const dayNum = utcEquivalent.getUTCDay() || 7;
  utcEquivalent.setUTCDate(utcEquivalent.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcEquivalent.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcEquivalent.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utcEquivalent.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export interface ScheduleEvaluationResult {
  isDue: boolean;
  frequency: ScheduleFrequency;
  slotKey: string;
  idempotencyKey: string;
  zonedNow: ZonedDateParts;
}

/**
 * Evaluates whether a scheduled workflow is due in its configured timezone (default Asia/Dhaka)
 * and builds a deterministic per-slot idempotency key to avoid duplicate hourly/daily/weekly/monthly executions.
 */
export function evaluateScheduleDue(
  workflowId: string,
  config: ScheduleConfig = {},
  now: Date = new Date()
): ScheduleEvaluationResult {
  const frequency: ScheduleFrequency = config.frequency || 'daily';
  const timezone = config.timezone || 'Asia/Dhaka';
  const targetHour =
    config.run_hour !== undefined && !Number.isNaN(Number(config.run_hour))
      ? Math.min(23, Math.max(0, Number(config.run_hour)))
      : 9;
  const targetWeekday =
    config.day_of_week !== undefined && !Number.isNaN(Number(config.day_of_week))
      ? Math.min(6, Math.max(0, Number(config.day_of_week)))
      : 1; // Monday
  const targetDayOfMonth =
    config.day_of_month !== undefined && !Number.isNaN(Number(config.day_of_month))
      ? Math.min(28, Math.max(1, Number(config.day_of_month)))
      : 1;

  const zoned = getZonedDateParts(now, timezone);

  let isDue = false;
  let slotKey = '';

  switch (frequency) {
    case 'hourly': {
      isDue = true;
      slotKey = `hourly_${zoned.dateStr}_${String(zoned.hour).padStart(2, '0')}`;
      break;
    }
    case 'daily': {
      isDue = zoned.hour >= targetHour;
      slotKey = `daily_${zoned.dateStr}`;
      break;
    }
    case 'weekly': {
      isDue = zoned.weekday === targetWeekday && zoned.hour >= targetHour;
      slotKey = `weekly_${getWeekSlotKey(zoned)}`;
      break;
    }
    case 'monthly': {
      isDue = zoned.day === targetDayOfMonth && zoned.hour >= targetHour;
      slotKey = `monthly_${zoned.year}-${String(zoned.month).padStart(2, '0')}`;
      break;
    }
  }

  return {
    isDue,
    frequency,
    slotKey,
    idempotencyKey: `schedule_${workflowId}_${slotKey}`,
    zonedNow: zoned,
  };
}

/**
 * Calculates exact UTC ISO resume timestamp for a Wait/Delay node.
 */
export function computeDelayResumeAt(
  amount: number,
  unit: string = 'hours',
  fromDate: Date = new Date()
): string {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 1);
  let ms = safeAmount * 3600_000;
  if (unit === 'minutes') {
    ms = safeAmount * 60_000;
  } else if (unit === 'days') {
    ms = safeAmount * 86400_000;
  } else if (unit === 'seconds') {
    ms = safeAmount * 1000;
  }
  return new Date(fromDate.getTime() + ms).toISOString();
}
