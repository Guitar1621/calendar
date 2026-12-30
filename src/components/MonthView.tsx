import { Copy, Image as ImageIcon, Link2, Lock, Plus } from 'lucide-react';
import { DragEvent, useState } from 'react';
import { getHolidaysForDate } from '../data/thaiHolidays';
import {
  CalendarEvent,
  CELL_COLOR_META,
  ThaiHoliday,
} from '../types/calendar';
import {
  getMonthGridDates,
  getOrderedDayHeaders,
  getTodayStr,
  isDateInRange,
  toDateStr,
} from '../utils/dateUtils';
import { ImageSlideshow } from './ImageSlideshow';

interface MonthViewProps {
  currentDate: Date;
  selectedDate: string;
  weekStartsOn: 0 | 1;
  showHolidays: boolean;
  isBoardLocked: boolean;
  readOnly?: boolean;
  events: CalendarEvent[];
  onSelectDate: (dateStr: string) => void;
  onCreateOnDate: (dateStr: string) => void;
  onOpenEventPopup: (dateStr: string, dayEvents: CalendarEvent[], index: number) => void;
  onCopyDate?: (dateStr: string, dayEvents: CalendarEvent[]) => void;
  onMoveEvent: (eventId: string, targetDateStr: string) => void;
  onSelectHoliday: (holiday: ThaiHoliday) => void;
}

export function MonthView({
  currentDate,
  selectedDate,
  weekStartsOn,
  showHolidays,
  isBoardLocked,
  readOnly = false,
  events,
  onSelectDate,
  onCreateOnDate,
  onOpenEventPopup,
  onCopyDate,
  onMoveEvent,
  onSelectHoliday,
}: MonthViewProps) {
  const [draggedEventId, setDraggedEventId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  const todayStr = getTodayStr();
  const headers = getOrderedDayHeaders(weekStartsOn);
  const gridDates = getMonthGridDates(
    currentDate.getFullYear(),
    currentDate.getMonth(),
    weekStartsOn
  );

  const getEventsForDay = (dateStr: string) => {
    return events
      .filter((ev) => isDateInRange(dateStr, ev.startDate, ev.endDate))
      .sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return a.startTime.localeCompare(b.startTime);
      });
  };

  const effectiveLocked = readOnly || isBoardLocked;

  const handleDragStart = (e: DragEvent<HTMLButtonElement>, ev: CalendarEvent) => {
    if (effectiveLocked || ev.isLocked) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    setDraggedEventId(ev.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ev.id);
  };

  const handleDragEnd = () => {
    setDraggedEventId(null);
    setDragOverDate(null);
  };

  const handleDragOverCell = (e: DragEvent<HTMLDivElement>, dateStr: string) => {
    if (effectiveLocked) return;
    if (!draggedEventId && !e.dataTransfer.types.includes('text/plain')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverDate !== dateStr) {
      setDragOverDate(dateStr);
    }
  };

  const handleDropCell = (e: DragEvent<HTMLDivElement>, targetDateStr: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (effectiveLocked) {
      handleDragEnd();
      return;
    }
    const eventId = draggedEventId || e.dataTransfer.getData('text/plain');
    setDraggedEventId(null);
    setDragOverDate(null);
    if (eventId) {
      onMoveEvent(eventId, targetDateStr);
    }
  };

  return (
    <div className="relative h-full flex flex-col bg-white dark:bg-slate-950">
      {/* Weekday Header Row */}
      <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 shrink-0">
        {headers.map((h) => {
          const isSunday = h.index === 0;
          const isSaturday = h.index === 6;
          return (
            <div
              key={h.index}
              className={`py-1.5 px-0.5 sm:py-2 sm:px-3 text-[11px] sm:text-xs font-semibold text-center border-r last:border-r-0 border-slate-200 dark:border-slate-800 ${
                isSunday
                  ? 'text-rose-600 dark:text-rose-400'
                  : isSaturday
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="sm:hidden">{h.compactLabel}</span>
              <span className="hidden sm:inline">{h.label}</span>
            </div>
          );
        })}
      </div>

      {/* 6x7 Clean Block Grid with Drag-and-Drop & Lock Enforcement */}
      <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
        <div className="min-h-full md:h-full grid grid-cols-7 grid-rows-6">
        {gridDates.map((d) => {
          const dateStr = toDateStr(d);
          const inCurrentMonth = d.getMonth() === currentDate.getMonth();
          const isToday = dateStr === todayStr;
          const isSelected = dateStr === selectedDate;
          const isDropTarget = dragOverDate === dateStr;
          const isSunday = d.getDay() === 0;
          const isSaturday = d.getDay() === 6;
          const dayHolidays = showHolidays ? getHolidaysForDate(dateStr) : [];
          const isPublicHoliday = dayHolidays.some((h) => h.kind !== 'special');
          const dayEvents = getEventsForDay(dateStr);

          const isCompactDay = dayEvents.length > 2;
          const maxVisibleEvents = isCompactDay ? 6 : 4;
          const visibleEvents = dayEvents.slice(0, maxVisibleEvents);
          const extraEventsCount = Math.max(0, dayEvents.length - visibleEvents.length);

          return (
            <div
              key={dateStr}
              onDragOver={(e) => handleDragOverCell(e, dateStr)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverDate((prev) => (prev === dateStr ? null : prev));
                }
              }}
              onDrop={(e) => handleDropCell(e, dateStr)}
              onClick={() => {
                onSelectDate(dateStr);
                if (dayEvents.length === 0) {
                  if (!readOnly) onCreateOnDate(dateStr);
                } else {
                  onOpenEventPopup(dateStr, dayEvents, 0);
                }
              }}
              className={`group relative flex flex-col border-r border-b border-slate-200 dark:border-slate-800 p-0.5 sm:p-1.5 min-h-[84px] sm:min-h-[104px] md:min-h-0 cursor-pointer transition-colors overflow-x-hidden md:overflow-hidden ${
                isDropTarget
                  ? 'bg-blue-50/90 dark:bg-blue-950/50 ring-2 ring-inset ring-blue-600 dark:ring-blue-400'
                  : inCurrentMonth
                    ? 'bg-white dark:bg-slate-950 hover:bg-slate-50/80 dark:hover:bg-slate-900/50'
                    : 'bg-slate-50/70 dark:bg-slate-900/35 hover:bg-slate-100/70 dark:hover:bg-slate-900/60'
              } ${
                !isDropTarget && isSelected && !isToday
                  ? 'ring-2 ring-inset ring-blue-600/40 dark:ring-blue-400/40'
                  : ''
              }`}
            >
              {/* Top Header: Date Number + Inline Holiday Badge + Hover Actions */}
              <div className="flex items-center gap-1 mb-0.5 sm:mb-1 shrink-0 min-w-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDate(dateStr);
                  }}
                  className={`shrink-0 text-xs sm:text-sm font-semibold tabular-nums leading-none px-1 py-0.5 sm:px-1.5 sm:py-1 rounded transition-colors ${
                    isToday
                      ? 'bg-blue-600 text-white'
                      : !inCurrentMonth
                        ? 'text-slate-400 dark:text-slate-600'
                        : isSunday || isPublicHoliday
                          ? 'text-rose-600 dark:text-rose-400'
                          : isSaturday
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {d.getDate()}
                </button>

                {dayHolidays.length > 0 && (() => {
                  const primaryHoliday = dayHolidays[0];
                  const isSpecial = primaryHoliday.kind === 'special';
                  return (
                    <button
                      key={primaryHoliday.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectHoliday(primaryHoliday);
                      }}
                      title={dayHolidays.map((h) => h.title).join(' • ')}
                      className={`min-w-0 truncate px-1 sm:px-1.5 py-[1px] sm:py-0.5 rounded text-[8.5px] sm:text-[10px] font-semibold border leading-tight transition-colors ${
                        isSpecial
                          ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70'
                          : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/70'
                      }`}
                    >
                      {primaryHoliday.title}
                    </button>
                  );
                })()}

                {!readOnly && (
                  <div className="hidden sm:flex items-center gap-0.5 absolute top-1 right-1 z-10 px-0.5 rounded-md bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs shadow-xs opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    {dayEvents.length > 0 && onCopyDate && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyDate(dateStr, dayEvents);
                        }}
                        title={`คัดลอกรายการวันที่ ${dateStr} ไปวันอื่น`}
                        aria-label={`คัดลอกรายการวันที่ ${dateStr}`}
                        className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:text-emerald-400 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCreateOnDate(dateStr);
                      }}
                      aria-label={`เพิ่มกิจกรรมวันที่ ${dateStr}`}
                      className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:text-blue-400 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Event Color Blocks + Activity Images (compact without images when > 2 items) */}
              <div className="flex-1 min-h-0 flex flex-col gap-0.5 sm:gap-1 md:overflow-hidden">
                {visibleEvents.length > 0 && (
                  <div
                    className={`flex-1 min-h-0 grid min-w-0 grid-cols-1 ${
                      visibleEvents.length >= 2 ? 'sm:grid-cols-2' : ''
                    } ${
                      isCompactDay
                        ? 'gap-0.5 content-start'
                        : 'gap-0.5 sm:gap-1 sm:grid-rows-1'
                    }`}
                  >
                    {visibleEvents.map((ev, idx) => {
                      const colorMeta = CELL_COLOR_META[ev.cellColor || 'default'];
                      const imgCount = ev.images?.length || 0;
                      const linkCount = ev.links?.length || 0;
                      const isLocked = Boolean(ev.isLocked);
                      const canDrag = !effectiveLocked && !isLocked;
                      const isDraggingThis = draggedEventId === ev.id;
                      const blockStyle = !inCurrentMonth
                        ? 'bg-slate-200/80 text-slate-600 dark:bg-slate-800/80 dark:text-slate-400'
                        : colorMeta.blockClass;

                      const showImage = imgCount > 0 && !isCompactDay;
                      const mobileImgHeightClass =
                        visibleEvents.length === 1 ? 'h-7 sm:h-auto' : 'h-4 sm:h-auto';

                      return (
                        <button
                          key={ev.id}
                          type="button"
                          draggable={canDrag}
                          onDragStart={(e) => handleDragStart(e, ev)}
                          onDragEnd={handleDragEnd}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenEventPopup(dateStr, dayEvents, idx);
                          }}
                          title={
                            `${ev.title} (${
                              ev.allDay ? 'ตลอดวัน' : `${ev.startTime}–${ev.endTime}`
                            }) — ` +
                            (readOnly
                              ? 'คลิกเพื่อดูรายละเอียด'
                              : isBoardLocked
                                ? 'ตารางถูกล็อกอยู่ — คลิกเพื่อดูรายละเอียด'
                                : isLocked
                                  ? 'รายการนี้ถูกล็อกไม่ให้ย้าย — คลิกเพื่อดูรายละเอียด'
                                  : 'คลิกเพื่อดูรายละเอียด หรือลากเพื่อย้ายวัน')
                          }
                          className={`group/ev relative w-full min-w-0 rounded overflow-hidden transition-all hover:brightness-95 ${
                            canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          } ${
                            showImage
                              ? 'sm:h-full min-h-0 flex flex-col border border-black/10 dark:border-white/10 bg-slate-100 dark:bg-slate-900'
                              : isCompactDay
                                ? `self-start px-1 sm:px-1.5 py-[1px] sm:py-0.5 text-[9.5px] sm:text-[10.5px] leading-tight font-bold text-center flex items-center justify-center gap-0.5 ${blockStyle}`
                                : `self-start px-1 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-xs font-bold text-center flex items-center justify-center gap-0.5 sm:gap-1 ${blockStyle}`
                          } ${isDraggingThis ? 'opacity-40 scale-95' : ''}`}
                        >
                          {showImage ? (
                            <>
                              <div
                                className={`relative w-full shrink-0 px-1 sm:px-1.5 py-0.5 text-[10px] sm:text-[11px] font-bold flex items-center justify-center gap-0.5 sm:gap-1 ${blockStyle}`}
                              >
                                {isLocked && !readOnly && (
                                  <span
                                    aria-label="ล็อกอยู่"
                                    className="pointer-events-none opacity-0 group-hover/ev:opacity-100 group-focus-visible/ev:opacity-100 transition-opacity absolute left-1 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded flex items-center justify-center bg-black/65 text-white shadow-xs"
                                  >
                                    <Lock className="w-2.5 h-2.5" />
                                  </span>
                                )}
                                <span className="truncate">{ev.title}</span>
                                {linkCount > 0 && (
                                  <Link2 className="hidden sm:inline w-2.5 h-2.5 shrink-0 opacity-85" />
                                )}
                              </div>
                              <div
                                className={`relative w-full ${mobileImgHeightClass} sm:flex-1 sm:min-h-0 overflow-hidden`}
                              >
                                {imgCount > 1 ? (
                                  <ImageSlideshow
                                    images={ev.images}
                                    alt={ev.title}
                                    variant="card"
                                    autoPlay
                                    intervalMs={3500}
                                    staggerSeed={ev.id}
                                  />
                                ) : (
                                  <img
                                    src={ev.images[0]}
                                    alt={ev.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                            </>
                          ) : (
                            <>
                              {isLocked && (
                                <span
                                  aria-label="ล็อกอยู่"
                                  className="pointer-events-none opacity-0 group-hover/ev:opacity-100 group-focus-visible/ev:opacity-100 transition-opacity absolute left-1 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded flex items-center justify-center bg-black/65 text-white shadow-xs"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                </span>
                              )}
                              <span className="truncate min-w-0">{ev.title}</span>
                              {isCompactDay && imgCount > 0 && (
                                <ImageIcon className="hidden sm:inline w-2.5 h-2.5 shrink-0 opacity-75" />
                              )}
                              {linkCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[9.5px] sm:text-[10px] opacity-85 shrink-0 tabular-nums">
                                  <Link2 className={isCompactDay ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
                                  {!isCompactDay && linkCount > 1 ? linkCount : null}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {extraEventsCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenEventPopup(dateStr, dayEvents, 0);
                    }}
                    className="text-[9.5px] sm:text-[10.5px] leading-tight font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 text-center shrink-0"
                  >
                    +{extraEventsCount} รายการ
                  </button>
                )}
              </div>
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}
