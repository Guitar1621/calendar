import {
  ArrowLeft,
  ArrowUp,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  ImagePlus,
  Link2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  MAX_IMAGES_PER_EVENT,
  MAX_LINKS_PER_EVENT,
} from '../services/calendarStorage';
import {
  CalendarEvent,
  CATEGORY_META,
  CELL_COLOR_META,
} from '../types/calendar';
import {
  formatThaiDateFull,
  formatThaiDateShort,
  shiftDateStr,
} from '../utils/dateUtils';
import { compressImageFile } from '../utils/imageCompression';
import {
  formatLinkLabel,
  isExplicitHttpUrl,
  normalizeSafeUrl,
  splitTextWithUrls,
} from '../utils/urlUtils';
import { ImageSlideshow } from './ImageSlideshow';

interface EventDetailPopupProps {
  isOpen: boolean;
  dateStr: string;
  events: CalendarEvent[];
  initialIndex: number;
  initialOpenCopy?: boolean;
  useBuddhistEra: boolean;
  isBoardLocked: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onEditEvent: (event: CalendarEvent) => void;
  onCreateOnDate: (dateStr: string) => void;
  onMoveEvent: (eventId: string, targetDateStr: string) => Promise<void>;
  onCopyEvents: (
    sourceEvents: CalendarEvent[],
    sourceDateStr: string,
    targetDateStr: string
  ) => Promise<void>;
  onQuickUpdateEvent: (
    event: CalendarEvent,
    patch: Partial<
      Pick<CalendarEvent, 'description' | 'images' | 'links' | 'isLocked'>
    >
  ) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
}

export function EventDetailPopup({
  isOpen,
  dateStr,
  events,
  initialIndex,
  initialOpenCopy = false,
  useBuddhistEra,
  isBoardLocked,
  readOnly = false,
  onClose,
  onEditEvent,
  onCreateOnDate,
  onMoveEvent,
  onCopyEvents,
  onQuickUpdateEvent,
  onDeleteEvent,
}: EventDetailPopupProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lightboxTouchStartXRef = useRef<number | null>(null);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [noteInput, setNoteInput] = useState('');
  const [isSavingQuick, setIsSavingQuick] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showMoveDate, setShowMoveDate] = useState(false);
  const [moveTargetDate, setMoveTargetDate] = useState(dateStr);
  const [showCopyDate, setShowCopyDate] = useState(false);
  const [copyTargetDate, setCopyTargetDate] = useState(() => shiftDateStr(dateStr, 1));
  const [copyScope, setCopyScope] = useState<'all' | 'single'>('all');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [quickLinkInput, setQuickLinkInput] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    setCurrentIndex(
      Math.max(0, Math.min(initialIndex, Math.max(0, events.length - 1)))
    );
    setNoteInput('');
    setConfirmDelete(false);
    setShowMoveDate(false);
    setMoveTargetDate(dateStr);
    setShowCopyDate(initialOpenCopy);
    setCopyTargetDate(shiftDateStr(dateStr, 1));
    setCopyScope(events.length > 1 ? 'all' : 'single');
    setShowLinkInput(false);
    setQuickLinkInput('');
    setLightboxIndex(null);
    setStatusMessage('');
  }, [isOpen, initialIndex, initialOpenCopy, events.length, dateStr]);

  if (!isOpen || events.length === 0) return null;

  const safeIndex = Math.max(0, Math.min(currentIndex, events.length - 1));
  const activeEvent = events[safeIndex];
  const colorMeta = CELL_COLOR_META[activeEvent.cellColor || 'default'];
  const categoryMeta = CATEGORY_META[activeEvent.category];
  const images = activeEvent.images || [];
  const links = activeEvent.links || [];
  const isEventLocked = Boolean(activeEvent.isLocked);
  const isMoveBlocked = readOnly || isBoardLocked || isEventLocked;
  const locationUrl = activeEvent.location ? normalizeSafeUrl(activeEvent.location) : null;

  const handleToggleEventLock = async () => {
    if (isSavingQuick) return;
    setIsSavingQuick(true);
    setStatusMessage('');
    if (!isEventLocked) {
      setShowMoveDate(false);
    }
    try {
      await onQuickUpdateEvent(activeEvent, { isLocked: !isEventLocked });
    } catch {
      setStatusMessage('ไม่สามารถเปลี่ยนสถานะการล็อกได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleAddLinkToEvent = async (rawUrl: string): Promise<boolean> => {
    const safeUrl = normalizeSafeUrl(rawUrl);
    if (!safeUrl) {
      setStatusMessage('ลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ขึ้นต้นด้วย https://');
      return false;
    }
    if (links.includes(safeUrl)) {
      setStatusMessage('มีลิงก์นี้อยู่แล้ว');
      return false;
    }
    if (links.length >= MAX_LINKS_PER_EVENT) {
      setStatusMessage(`แนบได้สูงสุด ${MAX_LINKS_PER_EVENT} ลิงก์ต่อรายการ`);
      return false;
    }

    setIsSavingQuick(true);
    setStatusMessage('');
    try {
      await onQuickUpdateEvent(activeEvent, {
        links: [...links, safeUrl].slice(0, MAX_LINKS_PER_EVENT),
      });
      return true;
    } catch {
      setStatusMessage('ไม่สามารถบันทึกลิงก์ได้');
      return false;
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleRemoveLinkFromEvent = async (idx: number) => {
    if (isSavingQuick) return;
    setIsSavingQuick(true);
    setStatusMessage('');
    try {
      await onQuickUpdateEvent(activeEvent, {
        links: links.filter((_, i) => i !== idx),
      });
    } catch {
      setStatusMessage('ไม่สามารถลบลิงก์ได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleAppendNote = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed || isSavingQuick) return;

    // If user pasted a pure URL directly, store it as a clickable link without requiring a note
    if (isExplicitHttpUrl(trimmed)) {
      const ok = await handleAddLinkToEvent(trimmed);
      if (ok) setNoteInput('');
      return;
    }

    const updatedDescription = activeEvent.description
      ? `${activeEvent.description}\n${trimmed}`
      : trimmed;

    setIsSavingQuick(true);
    setStatusMessage('');
    try {
      await onQuickUpdateEvent(activeEvent, {
        description: updatedDescription.slice(0, 2000),
      });
      setNoteInput('');
    } catch {
      setStatusMessage('ไม่สามารถบันทึกข้อความได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleQuickAttachImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remaining = MAX_IMAGES_PER_EVENT - images.length;
    if (remaining <= 0) {
      setStatusMessage(`แนบได้สูงสุด ${MAX_IMAGES_PER_EVENT} รูปต่อรายการ`);
      return;
    }

    const imageFiles = Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, remaining);
    if (imageFiles.length === 0) return;

    setIsSavingQuick(true);
    setStatusMessage('');
    try {
      const compressed: string[] = [];
      for (const file of imageFiles) {
        const res = await compressImageFile(file);
        compressed.push(res.dataUrl);
      }
      await onQuickUpdateEvent(activeEvent, {
        images: [...images, ...compressed].slice(0, MAX_IMAGES_PER_EVENT),
      });
    } catch {
      setStatusMessage('ไม่สามารถบีบอัดหรือเพิ่มรูปได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleConfirmMoveDate = async () => {
    if (isMoveBlocked) return;
    if (!moveTargetDate || moveTargetDate === activeEvent.startDate) {
      setShowMoveDate(false);
      return;
    }
    setIsSavingQuick(true);
    setStatusMessage('');
    try {
      await onMoveEvent(activeEvent.id, moveTargetDate);
      setShowMoveDate(false);
      onClose();
    } catch {
      setStatusMessage('ไม่สามารถย้ายวันได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleConfirmCopyDate = async () => {
    if (!copyTargetDate) return;
    const targets = copyScope === 'all' && events.length > 1 ? events : [activeEvent];
    setIsSavingQuick(true);
    setStatusMessage('');
    try {
      await onCopyEvents(targets, dateStr, copyTargetDate);
      setShowCopyDate(false);
      onClose();
    } catch {
      setStatusMessage('ไม่สามารถคัดลอกข้อมูลไปวันอื่นได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const handleDelete = async () => {
    setIsSavingQuick(true);
    try {
      await onDeleteEvent(activeEvent.id);
      if (events.length <= 1) {
        onClose();
      } else {
        setConfirmDelete(false);
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      }
    } catch {
      setStatusMessage('ไม่สามารถลบรายการได้');
    } finally {
      setIsSavingQuick(false);
    }
  };

  const dateRangeLabel =
    activeEvent.startDate === activeEvent.endDate
      ? formatThaiDateFull(activeEvent.startDate, useBuddhistEra)
      : `${formatThaiDateShort(activeEvent.startDate, useBuddhistEra)} – ${formatThaiDateShort(
          activeEvent.endDate,
          useBuddhistEra
        )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-slate-950/35 p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[390px] bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] sm:max-h-[88vh] pb-safe sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 shrink-0" />
        {/* Top Bar matching reference: <-   < 1/2 >   X */}
        <div className="px-4 py-2.5 sm:py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onClose}
              aria-label="ย้อนกลับ"
              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={() => onCreateOnDate(dateStr)}
                title="เพิ่มกิจกรรมในวันนี้"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่ม</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums">
            <button
              type="button"
              disabled={events.length <= 1}
              onClick={() =>
                setCurrentIndex((prev) => (prev - 1 + events.length) % events.length)
              }
              aria-label="รายการก่อนหน้า"
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span>
              {safeIndex + 1}/{events.length}
            </span>
            <button
              type="button"
              disabled={events.length <= 1}
              onClick={() => setCurrentIndex((prev) => (prev + 1) % events.length)}
              aria-label="รายการถัดไป"
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดป๊อปอัป"
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Popup Main Info Card */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Header Row: Color badge + Title + Date/Time + Action icons */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-xs font-bold border border-black/10 dark:border-white/10 ${colorMeta.blockClass}`}
              >
                {activeEvent.title.slice(0, 2)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                    {activeEvent.title}
                  </h3>
                  {colorMeta.tag && (
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold leading-none border border-black/10 dark:border-white/10 ${colorMeta.blockClass}`}
                    >
                      {colorMeta.tag}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {dateRangeLabel}
                  {!activeEvent.allDay && (
                    <span>
                      {' '}
                      · {activeEvent.startTime}–{activeEvent.endTime}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {categoryMeta.label}
                  {activeEvent.location ? (
                    <span className="inline-flex items-center gap-1 ml-1.5">
                      · <MapPin className="w-3 h-3 inline" />{' '}
                      {locationUrl ? (
                        <a
                          href={locationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 dark:text-blue-400 hover:underline truncate max-w-[180px]"
                        >
                          {formatLinkLabel(locationUrl)}
                        </a>
                      ) : (
                        activeEvent.location
                      )}
                    </span>
                  ) : null}
                  {isMoveBlocked && !readOnly && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium ml-1.5">
                      · {isEventLocked ? 'ล็อกไม่ให้ย้าย' : 'ตารางถูกล็อก'}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {!readOnly && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleEventLock}
                disabled={isSavingQuick}
                title={isEventLocked ? 'ปลดล็อกรายการนี้' : 'ล็อกไม่ให้ย้ายรายการนี้'}
                aria-label={isEventLocked ? 'ปลดล็อกรายการนี้' : 'ล็อกไม่ให้ย้ายรายการนี้'}
                className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${
                  isEventLocked
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'text-slate-500 hover:text-amber-700 hover:bg-amber-50 dark:text-slate-400 dark:hover:text-amber-300 dark:hover:bg-amber-950/40'
                }`}
              >
                {isEventLocked ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCopyTargetDate(shiftDateStr(dateStr, 1));
                  setCopyScope(events.length > 1 ? 'all' : 'single');
                  setShowCopyDate((v) => !v);
                  setShowMoveDate(false);
                  setConfirmDelete(false);
                }}
                title="คัดลอกรายการไปวันอื่น"
                aria-label="คัดลอกรายการไปวันอื่น"
                className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${
                  showCopyDate
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 dark:text-slate-400 dark:hover:text-emerald-300 dark:hover:bg-emerald-950/50'
                }`}
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={isMoveBlocked}
                onClick={() => {
                  setMoveTargetDate(activeEvent.startDate);
                  setShowMoveDate((v) => !v);
                  setShowCopyDate(false);
                  setConfirmDelete(false);
                }}
                title={isMoveBlocked ? 'ปลดล็อกก่อนย้ายวัน' : 'ย้ายไปวันอื่น'}
                aria-label={isMoveBlocked ? 'ปลดล็อกก่อนย้ายวัน' : 'ย้ายไปวันอื่น'}
                className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                  showMoveDate
                    ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                    : 'text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-blue-950/50'
                }`}
              >
                <CalendarClock className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onEditEvent(activeEvent)}
                title="แก้ไขรายละเอียดและสีช่อง"
                aria-label="แก้ไขรายละเอียดและสีช่อง"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-blue-950/50 transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete((v) => !v);
                  setShowMoveDate(false);
                  setShowCopyDate(false);
                }}
                title="ลบกิจกรรม"
                aria-label="ลบกิจกรรม"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-950/50 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            )}
          </div>

          {!readOnly && showCopyDate && (
            <div className="p-3 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
              <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                คัดลอกรูป สี และรายการไปวันที่ต้องการ
              </div>
              {events.length > 1 && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCopyScope('all')}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                      copyScope === 'all'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    ทั้งวันนี้ ({events.length} รายการ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyScope('single')}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                      copyScope === 'single'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    เฉพาะรายการนี้
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={copyTargetDate}
                  onChange={(e) => setCopyTargetDate(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="button"
                  onClick={handleConfirmCopyDate}
                  disabled={isSavingQuick || !copyTargetDate}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {isSavingQuick ? 'กำลังคัดลอก...' : 'คัดลอกเลย'}
                </button>
              </div>
            </div>
          )}

          {!readOnly && showMoveDate && !isMoveBlocked && (
            <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-2">
              <div className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                เลือกวันที่ต้องการย้ายไป
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={moveTargetDate}
                  onChange={(e) => setMoveTargetDate(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono-tabular bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={handleConfirmMoveDate}
                  disabled={isSavingQuick}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  ย้ายวัน
                </button>
              </div>
            </div>
          )}

          {!readOnly && confirmDelete && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-rose-800 dark:text-rose-200">
                ยืนยันลบกิจกรรมนี้หรือไม่?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 rounded-md"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isSavingQuick}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md"
                >
                  ลบเลย
                </button>
              </div>
            </div>
          )}

          {/* Description / Links / Images */}
          <div className="pl-0 sm:pl-12 space-y-3">
            {activeEvent.description ? (
              <div className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed break-words">
                {splitTextWithUrls(activeEvent.description).map((seg, i) =>
                  seg.type === 'url' ? (
                    <a
                      key={i}
                      href={seg.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 dark:text-blue-400 underline underline-offset-2 hover:text-blue-700 dark:hover:text-blue-300 break-all"
                    >
                      {seg.value}
                    </a>
                  ) : (
                    <span key={i}>{seg.value}</span>
                  )
                )}
              </div>
            ) : links.length === 0 && images.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {readOnly
                  ? 'ไม่มีรายละเอียดเพิ่มเติม'
                  : 'วางลิงก์ เพิ่มรูป หรือพิมพ์ข้อความด้านล่างได้เลย'}
              </p>
            ) : null}

            {/* Clickable Attached Links */}
            {links.length > 0 && (
              <div className="space-y-1.5">
                {links.map((url, idx) => (
                  <div
                    key={url}
                    className="group flex items-center gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60"
                  >
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={url}
                      className="flex-1 min-w-0 flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{formatLinkLabel(url)}</span>
                    </a>
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={isSavingQuick}
                        onClick={() => handleRemoveLinkFromEvent(idx)}
                        aria-label="ลบลิงก์"
                        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-opacity shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Attached Images: Carousel Slider when > 1 image */}
            {images.length > 0 && (
              <div className="space-y-2">
                <ImageSlideshow
                  images={images}
                  alt={activeEvent.title}
                  variant="detail"
                  autoPlay={images.length > 1}
                  intervalMs={4000}
                  staggerSeed={activeEvent.id}
                  onSlideClick={(idx) => setLightboxIndex(idx)}
                />
                {images.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {images.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 shrink-0 hover:ring-2 hover:ring-blue-600 transition-all"
                      >
                        <img
                          src={src}
                          alt={`${activeEvent.title} รูปที่ ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {statusMessage && (
            <p className="pl-12 text-xs font-medium text-rose-600 dark:text-rose-400">
              {statusMessage}
            </p>
          )}
        </div>

        {/* Bottom Quick Append Bar (hidden in read-only mode) */}
        {!readOnly && (
        <form
          onSubmit={handleAppendNote}
          className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-3 space-y-2 shrink-0"
        >
          {showLinkInput && (
            <div className="flex items-center gap-1.5 pb-1">
              <input
                type="text"
                value={quickLinkInput}
                onChange={(e) => setQuickLinkInput(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const ok = await handleAddLinkToEvent(quickLinkInput);
                    if (ok) {
                      setQuickLinkInput('');
                      setShowLinkInput(false);
                    }
                  }
                }}
                placeholder="วางลิงก์ https://... แล้วกดใส่"
                autoFocus
                className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                disabled={isSavingQuick || !quickLinkInput.trim()}
                onClick={async () => {
                  const ok = await handleAddLinkToEvent(quickLinkInput);
                  if (ok) {
                    setQuickLinkInput('');
                    setShowLinkInput(false);
                  }
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                ใส่ลิงก์
              </button>
            </div>
          )}

          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="วางลิงก์หรือพิมพ์รายละเอียดเพิ่ม..."
            className="w-full text-sm bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleQuickAttachImages(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSavingQuick || images.length >= MAX_IMAGES_PER_EVENT}
                title="เพิ่มรูปภาพ (บีบอัดอัตโนมัติ)"
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40"
              >
                <ImagePlus className="w-4 h-4" />
                <span>
                  รูป ({images.length}/{MAX_IMAGES_PER_EVENT})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowLinkInput((v) => !v)}
                disabled={isSavingQuick || links.length >= MAX_LINKS_PER_EVENT}
                title="วางลิงก์แนบ"
                className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg transition-colors disabled:opacity-40 ${
                  showLinkInput
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800'
                }`}
              >
                <Link2 className="w-4 h-4" />
                <span>ลิงก์ ({links.length})</span>
              </button>
              <button
                type="button"
                onClick={() => onEditEvent(activeEvent)}
                className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                แก้ไข
              </button>
            </div>

            <button
              type="submit"
              disabled={!noteInput.trim() || isSavingQuick}
              aria-label="บันทึกข้อความหรือลิงก์เพิ่มเติม"
              className="w-8 h-8 flex items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 transition-colors shrink-0"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </form>
        )}
      </div>

      {/* Lightbox Image Viewer */}
      {lightboxIndex !== null && images[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
          onTouchStart={(e) => {
            if (images.length <= 1) return;
            lightboxTouchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (images.length <= 1 || lightboxTouchStartXRef.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? lightboxTouchStartXRef.current;
            const delta = endX - lightboxTouchStartXRef.current;
            lightboxTouchStartXRef.current = null;
            if (Math.abs(delta) > 40) {
              setLightboxIndex((prev) =>
                prev === null
                  ? 0
                  : delta < 0
                    ? (prev + 1) % images.length
                    : (prev - 1 + images.length) % images.length
              );
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            setLightboxIndex(null);
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex(null);
            }}
            aria-label="ปิดภาพขยาย"
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
          >
            <X className="w-5 h-5" />
          </button>

          {images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((prev) =>
                  prev === null ? 0 : (prev - 1 + images.length) % images.length
                );
              }}
              aria-label="ภาพก่อนหน้า"
              className="absolute left-4 w-10 h-10 flex items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <img
            src={images[lightboxIndex]}
            alt={`ภาพขยาย ${lightboxIndex + 1}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg"
          />

          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev + 1) % images.length
                  );
                }}
                aria-label="ภาพถัดไป"
                className="absolute right-4 w-10 h-10 flex items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 text-white text-xs font-semibold tabular-nums">
                {lightboxIndex + 1} / {images.length}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
