export type CalendarCategory = 'work' | 'personal' | 'family' | 'health' | 'gaming';

export type CellColor =
  | 'default'
  | 'cyan'
  | 'midnight'
  | 'amber'
  | 'rose'
  | 'emerald'
  | 'violet'
  | 'silver';

export type CalendarViewMode = 'month' | 'week' | 'day' | 'agenda';

export type ReminderMinutes = 0 | 10 | 30 | 60 | 1440;

export interface QuickLinkItem {
  label: string;
  url: string;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  location: string;
  links?: string[]; // Direct clickable http/https URLs (max 6)
  category: CalendarCategory;
  cellColor: CellColor;
  images: string[]; // Compressed WebP/JPEG data URLs (max 6)
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  allDay: boolean;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  reminderMinutes: ReminderMinutes;
  isLocked?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ThaiHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  description: string;
  kind?: 'holiday' | 'special';
}

export interface UserPreferences {
  weekStartsOn: 0 | 1; // 0 = Sunday, 1 = Monday
  useBuddhistEra: boolean;
  theme: 'light' | 'dark';
  showHolidays: boolean;
  isBoardLocked: boolean;
  quickLinks?: QuickLinkItem[];
}

export interface CategoryMeta {
  id: CalendarCategory;
  label: string;
  dotClass: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export interface CellColorMeta {
  id: CellColor;
  label: string;
  tag?: string;
  swatchClass: string;
  blockClass: string;
  cellBgClass: string;
  titleTextClass: string;
  dateTextClass: string;
}

export const GAME_TAG_COLORS: CellColor[] = [
  'rose',
  'cyan',
  'emerald',
  'amber',
  'violet',
  'silver',
];

export const CELL_COLOR_META: Record<CellColor, CellColorMeta> = {
  default: {
    id: 'default',
    label: 'เทาปกติ',
    swatchClass: 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600',
    blockClass: 'bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-100',
    cellBgClass: '',
    titleTextClass: 'text-slate-900 dark:text-slate-100',
    dateTextClass: '',
  },
  emerald: {
    id: 'emerald',
    label: 'เขียว',
    tag: 'Genshin Impact',
    swatchClass: 'bg-lime-500 border-lime-600',
    blockClass: 'bg-lime-500 text-slate-950 dark:bg-lime-500 dark:text-slate-950',
    cellBgClass: 'bg-lime-500/20 dark:bg-lime-900/40',
    titleTextClass: 'text-slate-950 dark:text-lime-100',
    dateTextClass: 'text-slate-900 dark:text-lime-100',
  },
  rose: {
    id: 'rose',
    label: 'แดง',
    tag: 'Honkai: Star Rail',
    swatchClass: 'bg-red-600 border-red-700',
    blockClass: 'bg-red-600 text-white dark:bg-red-600 dark:text-white',
    cellBgClass: 'bg-red-500/15 dark:bg-red-900/40',
    titleTextClass: 'text-white',
    dateTextClass: 'text-red-700 dark:text-red-200',
  },
  amber: {
    id: 'amber',
    label: 'เหลืองทอง',
    tag: 'Zenless Zone Zero',
    swatchClass: 'bg-amber-300 border-amber-400',
    blockClass: 'bg-amber-300 text-slate-950 dark:bg-amber-300 dark:text-slate-950',
    cellBgClass: 'bg-amber-300/25 dark:bg-amber-900/40',
    titleTextClass: 'text-slate-950 dark:text-amber-100',
    dateTextClass: 'text-amber-950 dark:text-amber-100',
  },
  cyan: {
    id: 'cyan',
    label: 'ฟ้าสดใส',
    tag: 'Wuthering Waves',
    swatchClass: 'bg-cyan-300 border-cyan-500',
    blockClass: 'bg-cyan-300 text-slate-950 dark:bg-cyan-400 dark:text-slate-950',
    cellBgClass: 'bg-cyan-300/25 dark:bg-cyan-900/40',
    titleTextClass: 'text-slate-950 dark:text-cyan-100',
    dateTextClass: 'text-slate-950 dark:text-cyan-50',
  },
  midnight: {
    id: 'midnight',
    label: 'ดำ LIVE',
    swatchClass: 'bg-slate-950 border-slate-700',
    blockClass: 'bg-slate-950 text-rose-400 dark:bg-black dark:text-rose-400',
    cellBgClass: 'bg-slate-950 dark:bg-black',
    titleTextClass: 'text-rose-500 font-bold',
    dateTextClass: 'text-rose-400',
  },
  violet: {
    id: 'violet',
    label: 'ม่วง',
    tag: 'Arknights: Endfield',
    swatchClass: 'bg-violet-500 border-violet-600',
    blockClass: 'bg-violet-500 text-white dark:bg-violet-600 dark:text-white',
    cellBgClass: 'bg-violet-500/20 dark:bg-violet-900/40',
    titleTextClass: 'text-violet-950 dark:text-violet-100',
    dateTextClass: 'text-violet-950 dark:text-violet-100',
  },
  silver: {
    id: 'silver',
    label: 'เงิน',
    tag: 'Silver Palace',
    swatchClass:
      'bg-gradient-to-br from-slate-100 via-zinc-300 to-slate-400 border-slate-400 dark:from-slate-200 dark:via-zinc-300 dark:to-slate-500 dark:border-slate-300',
    blockClass:
      'bg-gradient-to-r from-slate-200 via-zinc-100 to-slate-300 text-slate-900 dark:from-slate-300 dark:via-zinc-200 dark:to-slate-400 dark:text-slate-950',
    cellBgClass: 'bg-slate-300/35 dark:bg-slate-400/20',
    titleTextClass: 'text-slate-900 dark:text-slate-100',
    dateTextClass: 'text-slate-800 dark:text-slate-200',
  },
};

export const CATEGORY_META: Record<CalendarCategory, CategoryMeta> = {
  work: {
    id: 'work',
    label: 'งานและประชุม',
    dotClass: 'bg-blue-600 dark:bg-blue-400',
    bgClass: 'bg-blue-50 dark:bg-blue-950/60',
    textClass: 'text-blue-800 dark:text-blue-200',
    borderClass: 'border-blue-200 dark:border-blue-800/80',
  },
  personal: {
    id: 'personal',
    label: 'เรื่องส่วนตัว',
    dotClass: 'bg-violet-600 dark:bg-violet-400',
    bgClass: 'bg-violet-50 dark:bg-violet-950/60',
    textClass: 'text-violet-800 dark:text-violet-200',
    borderClass: 'border-violet-200 dark:border-violet-800/80',
  },
  family: {
    id: 'family',
    label: 'ครอบครัวและสังคม',
    dotClass: 'bg-amber-600 dark:bg-amber-400',
    bgClass: 'bg-amber-50 dark:bg-amber-950/60',
    textClass: 'text-amber-800 dark:text-amber-200',
    borderClass: 'border-amber-200 dark:border-amber-800/80',
  },
  health: {
    id: 'health',
    label: 'สุขภาพและออกกำลังกาย',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/60',
    textClass: 'text-emerald-800 dark:text-emerald-200',
    borderClass: 'border-emerald-200 dark:border-emerald-800/80',
  },
  gaming: {
    id: 'gaming',
    label: 'คอนเทนต์เกม',
    dotClass: 'bg-cyan-500 dark:bg-cyan-400',
    bgClass: 'bg-cyan-50 dark:bg-cyan-950/60',
    textClass: 'text-cyan-800 dark:text-cyan-200',
    borderClass: 'border-cyan-200 dark:border-cyan-800/80',
  },
};

export const REMINDER_OPTIONS: { value: ReminderMinutes; label: string }[] = [
  { value: 0, label: 'ไม่แจ้งเตือน' },
  { value: 10, label: '10 นาทีก่อนเริ่ม' },
  { value: 30, label: '30 นาทีก่อนเริ่ม' },
  { value: 60, label: '1 ชั่วโมงก่อนเริ่ม' },
  { value: 1440, label: '1 วันก่อนเริ่ม' },
];
