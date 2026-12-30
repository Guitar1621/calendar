import { CalendarPlus, ExternalLink, MapPin } from 'lucide-react';
import { useMemo } from 'react';
import { THAI_HOLIDAYS } from '../data/thaiHolidays';
import {
  CalendarEvent,
  CATEGORY_META,
  CELL_COLOR_META,
  ThaiHoliday,
} from '../types/calendar';
import {
  addDays,
  formatThaiDateFull,
  getTodayStr,
  parseDateStr,
  toDateStr,
} from '../utils/dateUtils';
import { formatLinkLabel } from '../utils/urlUtils';
import { ImageSlideshow } from './ImageSlideshow';

interface AgendaViewProps {
  currentDate: Date;
  useBuddhistEra: boolean;
  showHolidays: boolean;
  readOnly?: boolean;
  events: CalendarEvent[];
  searchQuery: string;
  onSelectEvent: (event: CalendarEvent) => void;
  onSelectHoliday: (holiday: ThaiHoliday) => void;
  onCreateNew: () => void;
}

export function AgendaView({
  currentDate,
  useBuddhistEra,
  showHolidays,
  readOnly = false,
  events,
  searchQuery,
  onSelectEvent,
  onSelectHoliday,
  onCreateNew,
}: AgendaViewProps) {
  const todayStr = getTodayStr();
  const anchorStr = toDateStr(currentDate);
  const rangeEndStr = toDateStr(addDays(parseDateStr(anchorStr), 60));

  const groupedDates = useMemo(() => {
    const map = new Map<
      string,
      { holidays: ThaiHoliday[]; events: CalendarEvent[] }
    >();

    const ensureDate = (dateStr: string) => {
      if (!map.has(dateStr)) {
        map.set(dateStr, { holidays: [], events: [] });
      }
      return map.get(dateStr)!;
    };

    const q = searchQuery.trim().toLowerCase();

    if (showHolidays) {
      for (const h of THAI_HOLIDAYS) {
        if (h.date >= anchorStr && h.date <= rangeEndStr) {
          if (
            !q ||
            h.title.toLowerCase().includes(q) ||
            h.description.toLowerCase().includes(q)
          ) {
            ensureDate(h.date).holidays.push(h);
          }
        }
      }
    }

    for (const ev of events) {
      if (q) {
        const match =
          ev.title.toLowerCase().includes(q) ||
          ev.description.toLowerCase().includes(q) ||
          ev.location.toLowerCase().includes(q) ||
          (ev.links || []).some((lnk) => lnk.toLowerCase().includes(q));
        if (!match) continue;
      }

      if (ev.endDate >= anchorStr && (q || ev.startDate <= rangeEndStr)) {
        const displayDate = ev.startDate < anchorStr ? anchorStr : ev.startDate;
        ensureDate(displayDate).events.push(ev);
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateStr, items]) => ({
        dateStr,
        holidays: items.holidays,
        events: items.events.sort((a, b) => {
          if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
          return a.startTime.localeCompare(b.startTime);
        }),
      }));
  }, [anchorStr, rangeEndStr, showHolidays, events, searchQuery]);

  if (groupedDates.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-slate-950">
        <div className="max-w-sm space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {searchQuery
              ? 'ไม่พบกิจกรรมที่ตรงกับคำค้นหา'
              : 'ยังไม่มีกำหนดการในช่วง 60 วันข้างหน้า'}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {searchQuery
              ? 'ลองเปลี่ยนคำค้นหาหรือตรวจสอบตัวกรองปฏิทินในแถบด้านข้าง'
              : 'เริ่มต้นวางแผนเวลาของคุณด้วยการเพิ่มนัดหมายหรือกิจกรรมใหม่'}
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>สร้างกิจกรรมแรก</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-slate-950">
      <div className="max-w-4xl mx-auto px-4 sm:px-8 pt-4 sm:pt-6 pb-24 md:pb-8 divide-y divide-slate-200 dark:divide-slate-800">
        {groupedDates.map(({ dateStr, holidays, events: dayEvents }) => {
          const isToday = dateStr === todayStr;
          return (
            <div
              key={dateStr}
              className="py-5 first:pt-2 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 items-start"
            >
              {(() => {
                const isSunday = parseDateStr(dateStr).getDay() === 0;
                const isPublicHoliday = holidays.some((h) => h.kind !== 'special');
                const isRedDay = isSunday || isPublicHoliday;
                return (
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        isToday
                          ? 'text-blue-600 dark:text-blue-400'
                          : isRedDay
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatThaiDateFull(dateStr, useBuddhistEra)}
                    </span>
                    {isToday && (
                      <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                        · วันนี้
                      </span>
                    )}
                  </div>
                );
              })()}

              <div className="space-y-2.5">
                {holidays.map((h) => {
                  const isSpecial = h.kind === 'special';
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onSelectHoliday(h)}
                      className={`w-full text-left px-4 py-2.5 rounded-lg border hover:brightness-95 transition flex items-center justify-between gap-4 ${
                        isSpecial
                          ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100'
                          : 'border-rose-200 bg-rose-50/80 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-100'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold">{h.title}</div>
                        <div className="text-xs opacity-80 mt-0.5">
                          {isSpecial ? 'วันสำคัญและเทศกาล' : 'วันหยุดราชการไทย'} · {h.description}
                        </div>
                      </div>
                      <span className="font-mono-tabular text-xs shrink-0">
                        ตลอดวัน
                      </span>
                    </button>
                  );
                })}

                {dayEvents.map((ev) => {
                  const meta = CATEGORY_META[ev.category];
                  const colorMeta = CELL_COLOR_META[ev.cellColor || 'default'];
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onSelectEvent(ev)}
                      className="w-full text-left px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              aria-hidden="true"
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`}
                            />
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {ev.title}
                            </span>
                            {colorMeta.tag && (
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold leading-none border border-black/10 dark:border-white/10 ${colorMeta.blockClass}`}
                              >
                                {colorMeta.tag}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pl-5">
                            <span>{meta.label}</span>
                            {ev.location && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 truncate max-w-xs">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  {ev.location}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="font-mono-tabular text-xs font-medium text-slate-600 dark:text-slate-300 pl-5 sm:pl-0 shrink-0">
                          {ev.allDay
                            ? 'ตลอดวัน'
                            : `${ev.startTime} – ${ev.endTime}`}
                        </div>
                      </div>

                      {ev.links && ev.links.length > 0 && (
                        <div className="pl-5 flex flex-wrap gap-1.5">
                          {ev.links.map((url) => (
                            <a
                              key={url}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/80"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[180px]">
                                {formatLinkLabel(url)}
                              </span>
                            </a>
                          ))}
                        </div>
                      )}

                      {ev.images && ev.images.length > 0 && (
                        <div className="pl-5">
                          {ev.images.length > 1 ? (
                            <ImageSlideshow
                              images={ev.images}
                              alt={ev.title}
                              variant="agenda"
                              autoPlay
                              intervalMs={3500}
                              staggerSeed={ev.id}
                            />
                          ) : (
                            <img
                              src={ev.images[0]}
                              alt={ev.title}
                              referrerPolicy="no-referrer"
                              className="w-24 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                            />
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
