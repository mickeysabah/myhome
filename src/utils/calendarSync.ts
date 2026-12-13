import type { Apartment, ProjectMilestone, ProjectMilestoneCategory } from '../types';

export const MILESTONE_CATEGORY_LABEL: Record<ProjectMilestoneCategory, string> = {
  construction: 'אבן דרך בבנייה',
  tenant_deadline: 'מועד הגשה לדייר',
  delivery: 'אספקה והתקנה',
  inspection: 'ביקורת שטח',
  handover: 'מסירת דירה',
};

function escapeIcsText(input: string): string {
  return String(input ?? '')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, 1000);
}

function formatIcsLocalStamp(dateStr: string, timeStr?: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return `${cleanDate}T090000`;
  }
  const [hh, mm] = timeStr.split(':');
  return `${cleanDate}T${hh}${mm}00`;
}

function toIsoDateTime(dateStr: string, timeStr?: string, fallbackTime = '09:00'): string {
  const t = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : fallbackTime;
  return `${dateStr}T${t}:00`;
}

export function buildClientIcsContent(
  apartment: Apartment,
  milestones: ProjectMilestone[],
  calendarTitle?: string
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//myhome//Integrated Project Calendar//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarTitle ?? `myhome · ${apartment.title}`)}`,
    'X-WR-TIMEZONE:Asia/Jerusalem',
  ];

  for (const m of milestones) {
    const startClock = m.startTime && /^\d{2}:\d{2}$/.test(m.startTime) ? m.startTime : '09:00';
    const [sh, sm] = startClock.split(':').map(Number);
    const defaultEndClock = `${String(Math.min(23, sh + 1)).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
    const dtStart = formatIcsLocalStamp(m.date, startClock);
    const dtEnd = formatIcsLocalStamp(m.date, m.endTime || defaultEndClock);
    const catLabel = MILESTONE_CATEGORY_LABEL[m.category] ?? m.category;
    const descParts = [
      m.description,
      `קטגוריה: ${catLabel}`,
      `פרויקט: ${apartment.projectName} (${apartment.title})`,
      m.residentConfirmed ? 'סטטוס דייר: מאושר ומוכן' : '',
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcsText(`${m.id}@myhome.app`)}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;TZID=Asia/Jerusalem:${dtStart}`);
    lines.push(`DTEND;TZID=Asia/Jerusalem:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(`[${catLabel}] ${m.title}`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    if (m.location) {
      lines.push(`LOCATION:${escapeIcsText(m.location)}`);
    }
    lines.push(`CATEGORIES:${escapeIcsText(catLabel)}`);
    lines.push(`STATUS:${m.status === 'delayed' ? 'TENTATIVE' : 'CONFIRMED'}`);
    const reminderHrs =
      Number.isFinite(m.reminderHours) && m.reminderHours > 0
        ? Math.min(168, Math.round(m.reminderHours))
        : 24;
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`TRIGGER:-PT${reminderHrs}H`);
    lines.push(`DESCRIPTION:${escapeIcsText(`תזכורת myhome: ${m.title}`)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadIcsFile(
  apartment: Apartment,
  milestones: ProjectMilestone[],
  filenameSlug: string,
  calendarTitle?: string
): void {
  const ics = buildClientIcsContent(apartment, milestones, calendarTitle);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSlug = filenameSlug.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'project-calendar';
  a.href = url;
  a.download = `myhome-${safeSlug}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildOutlookCalendarUrl(
  apartment: Apartment,
  milestone: ProjectMilestone,
  variant: 'live' | 'office365' = 'live'
): string {
  const base =
    variant === 'office365'
      ? 'https://outlook.office.com/calendar/0/action/compose'
      : 'https://outlook.live.com/calendar/0/action/compose';

  const catLabel = MILESTONE_CATEGORY_LABEL[milestone.category] ?? milestone.category;
  const body = [
    milestone.description,
    `קטגוריה: ${catLabel}`,
    `פרויקט: ${apartment.projectName} · ${apartment.title}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const params = new URLSearchParams({
    rru: 'addevent',
    subject: `[${catLabel}] ${milestone.title}`,
    startdt: toIsoDateTime(milestone.date, milestone.startTime, '09:00'),
    enddt: toIsoDateTime(milestone.date, milestone.endTime, '10:30'),
    body,
    location: milestone.location || `${apartment.projectName} · ${apartment.title}`,
  });

  return `${base}?${params.toString()}`;
}

export function buildLiveFeedUrls(
  apartmentId: string,
  audience: 'all' | 'resident' | 'contractor' = 'all'
): { httpsUrl: string; webcalUrl: string } {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const query = audience !== 'all' ? `?audience=${encodeURIComponent(audience)}` : '';
  const path = `/api/calendar/${encodeURIComponent(apartmentId)}/feed.ics${query}`;
  const httpsUrl = `${origin}${path}`;
  const webcalUrl = httpsUrl.replace(/^https?:\/\//i, 'webcal://');
  return { httpsUrl, webcalUrl };
}
