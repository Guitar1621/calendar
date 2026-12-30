import {
  Check,
  Cloud,
  Database,
  ExternalLink,
  Link2,
  Moon,
  PanelLeftClose,
  Plus,
  Share2,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { MAX_QUICK_LINKS } from '../services/calendarStorage';
import {
  CalendarCategory,
  CATEGORY_META,
  CELL_COLOR_META,
  CellColor,
  GAME_TAG_COLORS,
  UserPreferences,
} from '../types/calendar';
import { formatThaiDateShort } from '../utils/dateUtils';
import { formatBytes } from '../utils/imageCompression';
import { formatLinkLabel, normalizeSafeUrl } from '../utils/urlUtils';
import { AppBrandIcon } from './AppBrandIcon';
import { MiniCalendar } from './MiniCalendar';

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  eventDateSet: Set<string>;
  visibleCategories: Record<CalendarCategory, boolean>;
  onToggleCategory: (cat: CalendarCategory) => void;
  visibleColorTags: Record<CellColor, boolean>;
  onToggleColorTag: (color: CellColor) => void;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  storageStats: {
    eventCount: number;
    imageCount: number;
    totalBytes: number;
    expiredCount: number;
    cutoffDate: string;
  };
  onManualPurgeExpired: () => void;
  isPurgingExpired: boolean;
  readOnly?: boolean;
  onOpenShare?: () => void;
  desktopCollapsed?: boolean;
  onToggleDesktopCollapse?: () => void;
}

export function Sidebar({
  isOpen,
  onCloseMobile,
  selectedDate,
  onSelectDate,
  eventDateSet,
  visibleCategories,
  onToggleCategory,
  visibleColorTags,
  onToggleColorTag,
  preferences,
  onUpdatePreferences,
  storageStats,
  onManualPurgeExpired,
  isPurgingExpired,
  readOnly = false,
  onOpenShare,
  desktopCollapsed = false,
  onToggleDesktopCollapse,
}: SidebarProps) {
  const categories = Object.values(CATEGORY_META);
  const quickLinks = preferences.quickLinks || [];

  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkLabelInput, setLinkLabelInput] = useState('');
  const [linkError, setLinkError] = useState('');

  const handleAddQuickLink = (e: FormEvent) => {
    e.preventDefault();
    const safeUrl = normalizeSafeUrl(linkUrlInput);
    if (!safeUrl) {
      setLinkError('กรุณาวางลิงก์ที่ถูกต้อง เช่น https://...');
      return;
    }
    if (quickLinks.some((item) => item.url === safeUrl)) {
      setLinkError('มีลิงก์นี้อยู่แล้ว');
      return;
    }
    if (quickLinks.length >= MAX_QUICK_LINKS) {
      setLinkError(`บันทึกได้สูงสุด ${MAX_QUICK_LINKS} ลิงก์`);
      return;
    }
    const next = [
      ...quickLinks,
      { label: linkLabelInput.trim().slice(0, 80), url: safeUrl },
    ];
    onUpdatePreferences({ quickLinks: next });
    setLinkUrlInput('');
    setLinkLabelInput('');
    setLinkError('');
    setShowLinkForm(false);
  };

  const handleRemoveQuickLink = (index: number) => {
    const next = quickLinks.filter((_, i) => i !== index);
    onUpdatePreferences({ quickLinks: next });
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand Header */}
      <div className="h-14 sm:h-16 px-4 sm:px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <AppBrandIcon className="w-7 h-7 shrink-0" />
          <div className="min-w-0">
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap block leading-tight">
              วันเวลา
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onToggleDesktopCollapse && (
            <button
              type="button"
              onClick={onToggleDesktopCollapse}
              title="พับแถบด้านข้าง"
              aria-label="พับแถบด้านข้าง"
              className="hidden lg:flex w-8 h-8 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="ปิดแถบด้านข้าง"
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        <MiniCalendar
          selectedDate={selectedDate}
          onSelectDate={(d) => {
            onSelectDate(d);
            onCloseMobile();
          }}
          weekStartsOn={preferences.weekStartsOn}
          useBuddhistEra={preferences.useBuddhistEra}
          eventDateSet={eventDateSet}
          showHolidays={preferences.showHolidays}
        />

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
            ปฏิทินของฉัน
          </h2>
          <div className="space-y-1.5">
            {categories.map((cat) => {
              const checked = visibleCategories[cat.id];
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onToggleCategory(cat.id)}
                  className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                      checked
                        ? `${cat.dotClass} border-transparent text-white`
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                    {cat.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({ showHolidays: !preferences.showHolidays })
              }
              className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                  preferences.showHolidays
                    ? 'bg-rose-600 dark:bg-rose-500 border-transparent text-white'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950'
                }`}
              >
                {preferences.showHolidays && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                วันหยุดและวันพิเศษ
              </span>
            </button>
          </div>
        </div>

        {/* Game Color Tags */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
            game
          </h2>
          <div className="space-y-1.5">
            {GAME_TAG_COLORS.map((colorId) => {
              const meta = CELL_COLOR_META[colorId];
              const checked = visibleColorTags[colorId] !== false;
              const darkCheck =
                colorId === 'amber' ||
                colorId === 'cyan' ||
                colorId === 'emerald' ||
                colorId === 'silver';
              return (
                <button
                  key={colorId}
                  type="button"
                  onClick={() => onToggleColorTag(colorId)}
                  className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                      checked
                        ? `${meta.swatchClass} ${darkCheck ? 'text-slate-950' : 'text-white'}`
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                    {meta.tag || meta.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Links (Direct Links without daily notes) */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Link2 className="w-3.5 h-3.5" />
              <span>ลิงก์ด่วน</span>
            </div>
            {!readOnly && quickLinks.length < MAX_QUICK_LINKS && (
              <button
                type="button"
                onClick={() => {
                  setShowLinkForm((v) => !v);
                  setLinkError('');
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-md transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>วางลิงก์</span>
              </button>
            )}
          </div>

          {!readOnly && showLinkForm && (
            <form
              onSubmit={handleAddQuickLink}
              className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <input
                type="text"
                value={linkUrlInput}
                onChange={(e) => {
                  setLinkUrlInput(e.target.value);
                  setLinkError('');
                }}
                placeholder="วางลิงก์ https://..."
                autoFocus
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <input
                type="text"
                maxLength={80}
                value={linkLabelInput}
                onChange={(e) => setLinkLabelInput(e.target.value)}
                placeholder="ชื่อเรียกสั้นๆ (ไม่ใส่ก็ได้)"
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {linkError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">{linkError}</p>
              )}
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowLinkForm(false);
                    setLinkError('');
                  }}
                  className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                >
                  เพิ่มลิงก์
                </button>
              </div>
            </form>
          )}

          {quickLinks.length > 0 ? (
            <div className="space-y-1">
              {quickLinks.map((item, idx) => (
                <div
                  key={item.url}
                  className="group flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={item.url}
                    className="flex-1 min-w-0 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400" />
                    <span className="truncate">
                      {formatLinkLabel(item.url, item.label)}
                    </span>
                  </a>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemoveQuickLink(idx)}
                      aria-label="ลบลิงก์ด่วน"
                      className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity shrink-0"
                    >
                      <X className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            !showLinkForm && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
                {readOnly
                  ? 'ยังไม่มีลิงก์ด่วน'
                  : 'วางลิงก์สำคัญไว้เปิดได้ทันที โดยไม่ต้องจดโน้ตลงในแต่ละวัน'}
              </p>
            )
          )}
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            การแสดงผล
          </h2>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-slate-700 dark:text-slate-300">
              เริ่มสัปดาห์
            </span>
            <div className="flex items-center bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => onUpdatePreferences({ weekStartsOn: 0 })}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.weekStartsOn === 0
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                อาทิตย์
              </button>
              <button
                type="button"
                onClick={() => onUpdatePreferences({ weekStartsOn: 1 })}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.weekStartsOn === 1
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                จันทร์
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-slate-700 dark:text-slate-300">
              ระบบปี
            </span>
            <div className="flex items-center bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => onUpdatePreferences({ useBuddhistEra: true })}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.useBuddhistEra
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                พ.ศ.
              </button>
              <button
                type="button"
                onClick={() => onUpdatePreferences({ useBuddhistEra: false })}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  !preferences.useBuddhistEra
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                ค.ศ.
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-slate-700 dark:text-slate-300">
              ธีมสีหน้าจอ
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({
                  theme: preferences.theme === 'dark' ? 'light' : 'dark',
                })
              }
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {preferences.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span>โหมดสว่าง</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span>โหมดมืด</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Retention & Compression Info (hidden in readOnly mode) */}
        {!readOnly && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Database className="w-3.5 h-3.5" />
            <span>พื้นที่จัดเก็บ (ย้อนหลัง 1 ปี)</span>
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">เก็บข้อมูลตั้งแต่</span>
              <span>{formatThaiDateShort(storageStats.cutoffDate, preferences.useBuddhistEra)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">กิจกรรม / รูปภาพ</span>
              <span>
                {storageStats.eventCount} รายการ · {storageStats.imageCount} รูป
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">ขนาดที่บีบอัดแล้ว</span>
              <span className="font-mono-tabular font-medium">
                {formatBytes(storageStats.totalBytes)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onManualPurgeExpired}
            disabled={isPurgingExpired}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isPurgingExpired
                ? 'กำลังล้างข้อมูล...'
                : 'ล้างข้อมูลเก่าเกิน 1 ปี'}
            </span>
          </button>
        </div>
        )}
      </div>

      {/* Central Cloud Workspace Footer */}
      {!readOnly && (
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0 pb-safe space-y-2.5">
          {onOpenShare && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenShare();
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>แชร์ลิงก์ดูอย่างเดียว</span>
            </button>
          )}
          <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                ระบบคลาวด์กลาง
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                บันทึกและอัปเดตทุกเครื่องเรียลไทม์โดยไม่ต้องล็อกอิน
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-hidden={desktopCollapsed}
        className={`hidden lg:block shrink-0 h-full overflow-hidden transition-[width] duration-200 ease-out ${
          desktopCollapsed ? 'w-0' : 'w-[272px]'
        }`}
      >
        <div
          className={`w-[272px] h-full transition-opacity duration-150 ${
            desktopCollapsed
              ? 'opacity-0 invisible pointer-events-none'
              : 'opacity-100 visible'
          }`}
        >
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
