export const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export const THAI_SHORT_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const THAI_COMPACT_DAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

export const THAI_FULL_DAYS = [
  'วันอาทิตย์',
  'วันจันทร์',
  'วันอังคาร',
  'วันพุธ',
  'วันพฤหัสบดี',
  'วันศุกร์',
  'วันเสาร์',
];

export function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayStr(): string {
  return toDateStr(new Date());
}

export function formatYear(year: number, useBuddhistEra: boolean): number {
  return useBuddhistEra ? year + 543 : year;
}

export function formatMonthYear(date: Date, useBuddhistEra: boolean): string {
  const monthName = THAI_MONTHS[date.getMonth()];
  const yr = formatYear(date.getFullYear(), useBuddhistEra);
  return `${monthName} ${yr}`;
}

export function formatThaiDateFull(dateStr: string, useBuddhistEra: boolean): string {
  const d = parseDateStr(dateStr);
  const dayName = THAI_FULL_DAYS[d.getDay()];
  const day = d.getDate();
  const month = THAI_MONTHS[d.getMonth()];
  const year = formatYear(d.getFullYear(), useBuddhistEra);
  return `${dayName}ที่ ${day} ${month} ${year}`;
}

export function formatThaiDateShort(dateStr: string, useBuddhistEra: boolean): string {
  const d = parseDateStr(dateStr);
  const day = d.getDate();
  const month = THAI_SHORT_MONTHS[d.getMonth()];
  const year = formatYear(d.getFullYear(), useBuddhistEra);
  return `${day} ${month} ${year}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  const targetMonth = date.getMonth() + months;
  const next = new Date(date.getFullYear(), targetMonth, 1);
  const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(date.getDate(), maxDay));
  return next;
}

export function getOrderedDayHeaders(
  weekStartsOn: 0 | 1
): { index: number; label: string; compactLabel: string }[] {
  const indices = weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  return indices.map((idx) => ({
    index: idx,
    label: THAI_SHORT_DAYS[idx],
    compactLabel: THAI_COMPACT_DAYS[idx],
  }));
}

export function getMonthGridDates(year: number, month: number, weekStartsOn: 0 | 1): Date[] {
  const firstOfMonth = new Date(year, month, 1);
  const firstDayOfWeek = firstOfMonth.getDay();
  const offset = (firstDayOfWeek - weekStartsOn + 7) % 7;
  const gridStart = new Date(year, month, 1 - offset);
  const dates: Date[] = [];
  for (let i = 0; i < 42; i++) {
    dates.push(addDays(gridStart, i));
  }
  return dates;
}

export function getWeekDates(anchorDate: Date, weekStartsOn: 0 | 1): Date[] {
  const dayOfWeek = anchorDate.getDay();
  const offset = (dayOfWeek - weekStartsOn + 7) % 7;
  const weekStart = addDays(anchorDate, -offset);
  const dates: Date[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(addDays(weekStart, i));
  }
  return dates;
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, minutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isDateInRange(targetDateStr: string, startDateStr: string, endDateStr: string): boolean {
  return targetDateStr >= startDateStr && targetDateStr <= endDateStr;
}

export function diffDaysStr(fromStr: string, toStr: string): number {
  const from = parseDateStr(fromStr);
  const to = parseDateStr(toStr);
  const utcFrom = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const utcTo = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((utcTo - utcFrom) / 86_400_000);
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  return toDateStr(addDays(parseDateStr(dateStr), deltaDays));
}
