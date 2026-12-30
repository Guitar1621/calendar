import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { ClipboardEvent, DragEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  MAX_IMAGES_PER_EVENT,
  MAX_LINKS_PER_EVENT,
} from '../services/calendarStorage';
import {
  CalendarCategory,
  CalendarEvent,
  CATEGORY_META,
  CELL_COLOR_META,
  CellColor,
  REMINDER_OPTIONS,
  ReminderMinutes,
  ThaiHoliday,
} from '../types/calendar';
import {
  formatThaiDateFull,
  minutesToTime,
  timeToMinutes,
} from '../utils/dateUtils';
import { importEventFromLink } from '../utils/eventLinkImport';
import { compressImageFile, formatBytes } from '../utils/imageCompression';
import { formatLinkLabel, normalizeSafeUrl } from '../utils/urlUtils';

interface EventModalProps {
  isOpen: boolean;
  editingEvent: CalendarEvent | null;
  selectedHoliday: ThaiHoliday | null;
  initialDate: string;
  initialStartTime: string;
  initialEndTime: string;
  useBuddhistEra: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onSave: (
    data: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDelete: (eventId: string) => Promise<void>;
  onCreateOnHoliday: (dateStr: string) => void;
}

export function EventModal({
  isOpen,
  editingEvent,
  selectedHoliday,
  initialDate,
  initialStartTime,
  initialEndTime,
  useBuddhistEra,
  readOnly = false,
  onClose,
  onSave,
  onDelete,
  onCreateOnHoliday,
}: EventModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CalendarCategory>('work');
  const [cellColor, setCellColor] = useState<CellColor>('default');
  const [images, setImages] = useState<string[]>([]);
  const [compressionStats, setCompressionStats] = useState<string>('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState(initialStartTime);
  const [endTime, setEndTime] = useState(initialEndTime);
  const [location, setLocation] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [linkDraft, setLinkDraft] = useState('');
  const [description, setDescription] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<ReminderMinutes>(10);
  const [isLocked, setIsLocked] = useState(false);
  const [importUrlDraft, setImportUrlDraft] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setConfirmDelete(false);
    setFormError('');
    setCompressionStats('');
    setLightboxIndex(null);
    setLinkDraft('');
    setImportUrlDraft('');
    setIsImportingLink(false);
    if (editingEvent) {
      setTitle(editingEvent.title);
      setCategory(editingEvent.category);
      setCellColor(editingEvent.cellColor || 'default');
      setImages(editingEvent.images || []);
      setStartDate(editingEvent.startDate);
      setEndDate(editingEvent.endDate);
      setAllDay(editingEvent.allDay);
      setStartTime(editingEvent.startTime);
      setEndTime(editingEvent.endTime);
      setLocation(editingEvent.location);
      setLinks(editingEvent.links || []);
      setDescription(editingEvent.description);
      setReminderMinutes(editingEvent.reminderMinutes);
      setIsLocked(Boolean(editingEvent.isLocked));
    } else {
      const hasExplicitSlot =
        initialStartTime !== '09:00' || initialEndTime !== '10:00';
      setTitle('');
      setCategory('work');
      setCellColor('default');
      setImages([]);
      setStartDate(initialDate);
      setEndDate(initialDate);
      setAllDay(!hasExplicitSlot);
      setStartTime(initialStartTime);
      setEndTime(initialEndTime);
      setLocation('');
      setLinks([]);
      setDescription('');
      setReminderMinutes(10);
      setIsLocked(false);
    }
  }, [isOpen, editingEvent, initialDate, initialStartTime, initialEndTime]);

  if (!isOpen) return null;

  if (selectedHoliday) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-md bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-xl shadow-xl overflow-hidden pb-safe sm:pb-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span
              className={`text-xs font-semibold ${
                selectedHoliday.kind === 'special'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {selectedHoliday.kind === 'special'
                ? 'วันสำคัญและเทศกาล'
                : 'วันหยุดราชการไทย'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-6 space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {selectedHoliday.title}
            </h3>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {formatThaiDateFull(selectedHoliday.date, useBuddhistEra)}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {selectedHoliday.description}
            </p>
          </div>
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              ปิด
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={() => onCreateOnHoliday(selectedHoliday.date)}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                + สร้างกิจกรรมในวันนี้
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const processFiles = async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const remainingSlots = MAX_IMAGES_PER_EVENT - images.length;
    if (remainingSlots <= 0) {
      setFormError(`แนบได้สูงสุด ${MAX_IMAGES_PER_EVENT} รูปต่อกิจกรรม`);
      return;
    }

    const batch = imageFiles.slice(0, remainingSlots);
    setIsCompressing(true);
    setFormError('');

    try {
      let totalOrig = 0;
      let totalComp = 0;
      const newDataUrls: string[] = [];

      for (const file of batch) {
        const res = await compressImageFile(file);
        totalOrig += res.originalBytes;
        totalComp += res.compressedBytes;
        newDataUrls.push(res.dataUrl);
      }

      setImages((prev) => [...prev, ...newDataUrls].slice(0, MAX_IMAGES_PER_EVENT));
      if (totalOrig > 0) {
        const savedPct = Math.max(0, Math.round((1 - totalComp / totalOrig) * 100));
        setCompressionStats(
          `บีบอัดรูปภาพแล้ว: ${formatBytes(totalOrig)} → ${formatBytes(totalComp)} (ประหยัด ${savedPct}%)`
        );
      }
    } catch {
      setFormError('ไม่สามารถประมวลผลรูปภาพบางไฟล์ได้ กรุณาลองไฟล์อื่น');
    } finally {
      setIsCompressing(false);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      processFiles(pastedFiles);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    if (lightboxIndex === index) {
      setLightboxIndex(null);
    }
  };

  const handleAddDraftLink = () => {
    const raw = linkDraft.trim();
    if (!raw) return;
    const safeUrl = normalizeSafeUrl(raw);
    if (!safeUrl) {
      setFormError('รูปแบบลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ที่ขึ้นต้นด้วย https://');
      return;
    }
    if (links.includes(safeUrl)) {
      setLinkDraft('');
      return;
    }
    if (links.length >= MAX_LINKS_PER_EVENT) {
      setFormError(`แนบได้สูงสุด ${MAX_LINKS_PER_EVENT} ลิงก์ต่อกิจกรรม`);
      return;
    }
    setLinks((prev) => [...prev, safeUrl]);
    setLinkDraft('');
    setFormError('');
  };

  const handleImportEventLink = async (rawUrl?: string) => {
    const targetUrl = (rawUrl ?? importUrlDraft).trim();
    if (!targetUrl || isImportingLink) return;
    setIsImportingLink(true);
    setFormError('');
    try {
      const preview = await importEventFromLink(targetUrl);
      if (!title.trim() && preview.title) {
        setTitle(preview.title);
      }
      if (!description.trim() && preview.description) {
        setDescription(preview.description);
      }
      if (!location.trim() && preview.location) {
        setLocation(preview.location);
      }
      if (preview.startDate) {
        setStartDate(preview.startDate);
        setEndDate(
          preview.endDate && preview.endDate >= preview.startDate
            ? preview.endDate
            : preview.startDate
        );
      }
      if (preview.images.length > 0) {
        setImages((prev) =>
          [...prev, ...preview.images].slice(0, MAX_IMAGES_PER_EVENT)
        );
        setCompressionStats(
          `ดึงและบีบอัดรูปกิจกรรมจากลิงก์แล้ว ${preview.images.length} รูป`
        );
      }
      setLinks((prev) => {
        if (prev.includes(preview.sourceUrl) || prev.length >= MAX_LINKS_PER_EVENT) {
          return prev;
        }
        return [...prev, preview.sourceUrl];
      });
      setImportUrlDraft('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลจากลิงก์ Event นี้ได้'
      );
    } finally {
      setIsImportingLink(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError('กรุณาระบุชื่อกิจกรรมหรือหัวข้อสั้นๆ (เช่น LIVE, 6.3)');
      return;
    }
    if (endDate < startDate) {
      setFormError('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มต้น');
      return;
    }
    if (!allDay && startDate === endDate && endTime <= startTime) {
      setFormError('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น');
      return;
    }

    let finalLinks = [...links];
    const pendingLink = linkDraft.trim();
    if (pendingLink) {
      const safePending = normalizeSafeUrl(pendingLink);
      if (!safePending) {
        setFormError('รูปแบบลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ที่ขึ้นต้นด้วย https://');
        return;
      }
      if (!finalLinks.includes(safePending) && finalLinks.length < MAX_LINKS_PER_EVENT) {
        finalLinks = [...finalLinks, safePending];
      }
    }

    setIsSubmitting(true);
    setFormError('');
    try {
      await onSave(
        {
          title: trimmed,
          category,
          cellColor,
          images,
          startDate,
          endDate,
          allDay,
          startTime,
          endTime,
          location: location.trim(),
          links: finalLinks,
          description: description.trim(),
          reminderMinutes,
          isLocked,
        },
        editingEvent?.id
      );
      onClose();
    } catch {
      setFormError('ไม่สามารถบันทึกกิจกรรมได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingEvent) return;
    setIsSubmitting(true);
    try {
      await onDelete(editingEvent.id);
      onClose();
    } catch {
      setFormError('ไม่สามารถลบกิจกรรมได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-0 sm:p-4"
      onClick={onClose}
      onPaste={handlePaste}
    >
      <div
        className="w-full sm:max-w-xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-xl overflow-hidden pb-safe sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingEvent ? 'แก้ไขกิจกรรมและรูปภาพ' : 'เพิ่มกิจกรรมลงปฏิทิน'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 max-h-[84dvh] sm:max-h-[82vh] overflow-y-auto">
          {formError && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg">
              {formError}
            </div>
          )}

          {/* Quick Event Link Importer */}
          <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/70 space-y-1.5">
            <label
              htmlFor="event-import-url"
              className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 dark:text-blue-200"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>ดึงชื่อและรูปภาพจากลิงก์ Event อัตโนมัติ</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="event-import-url"
                type="text"
                value={importUrlDraft}
                onChange={(e) => setImportUrlDraft(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text')?.trim();
                  if (pasted && /^https?:\/\//i.test(pasted)) {
                    setImportUrlDraft(pasted);
                    void handleImportEventLink(pasted);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleImportEventLink();
                  }
                }}
                placeholder="วางลิงก์ Event เช่น HoYoLAB, YouTube, เว็บกิจกรรม..."
                className="flex-1 px-3 py-1.5 text-xs sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-blue-200 dark:border-blue-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                disabled={isImportingLink || !importUrlDraft.trim()}
                onClick={() => void handleImportEventLink()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isImportingLink ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>กำลังดึง...</span>
                  </>
                ) : (
                  <span>ดึงข้อมูล</span>
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="event-title"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              หัวข้อกิจกรรม / ป้ายกำกับช่อง
            </label>
            <input
              id="event-title"
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="เช่น LIVE, 6.3, อีเวนต์ใหม่, ประชุมทีม..."
              autoFocus
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Cell Highlight Color Picker */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              สีพื้นหลังช่องปฏิทิน
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {Object.values(CELL_COLOR_META).map((color) => {
                const active = cellColor === color.id;
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => setCellColor(color.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all ${
                      active
                        ? 'border-blue-600 ring-2 ring-blue-600/25 bg-blue-50/50 dark:bg-blue-950/30 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded border shrink-0 ${color.swatchClass}`} />
                    <span>
                      {color.tag ? `${color.label} · ${color.tag}` : color.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Image Upload + Paste + Compression */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                รูปภาพในช่อง ({images.length}/{MAX_IMAGES_PER_EVENT} รูป · บีบอัดอัตโนมัติ)
              </span>
              {compressionStats && (
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {compressionStats}
                </span>
              )}
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-2.5">
                {images.map((src, idx) => (
                  <div
                    key={idx}
                    className="group relative aspect-4/3 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950"
                  >
                    <img
                      src={src}
                      alt={`รูปที่ ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-slate-950/20 sm:bg-slate-950/0 sm:group-hover:bg-slate-950/40 transition-colors flex items-center justify-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        aria-label="ขยายดูรูป"
                        className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-md bg-white/90 text-slate-900 hover:bg-white shadow-xs"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        aria-label="ลบรูป"
                        className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-md bg-rose-600 text-white hover:bg-rose-700 shadow-xs"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {images.length < MAX_IMAGES_PER_EVENT && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-lg border-2 border-dashed px-4 py-4 text-center transition-colors ${
                  isDragging
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-300 dark:border-slate-700 hover:border-blue-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      processFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <div className="flex flex-col items-center gap-1">
                  <ImagePlus className="w-5 h-5 text-slate-500 dark:text-slate-400" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {isCompressing
                      ? 'กำลังย่อและบีบอัดรูปภาพ...'
                      : 'คลิกเลือกหลายรูป, ลากมาวาง, หรือกด Ctrl+V เพื่อวางภาพ'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ระบบจะบีบอัดเป็น WebP ขนาดเล็กอัตโนมัติเพื่อประหยัดพื้นที่ฐานข้อมูล
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Category Selector */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              หมวดหมู่ปฏิทิน
            </span>
            <div className="grid grid-cols-2 gap-2">
              {Object.values(CATEGORY_META).map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? `${cat.bgClass} ${cat.textClass} ${cat.borderClass}`
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${cat.dotClass}`} />
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* All-day & Lock toggles */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                กิจกรรมตลอดวัน
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={allDay}
                onClick={() => setAllDay((v) => !v)}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  allDay ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    allDay ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300 block">
                  ล็อกไม่ให้ลากย้ายวัน
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  ป้องกันการลากหรือเปลี่ยนวันที่โดยไม่ตั้งใจ
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isLocked}
                onClick={() => setIsLocked((v) => !v)}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  isLocked ? 'bg-amber-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    isLocked ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Date & Time Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="event-start-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                วันที่เริ่ม
              </label>
              <input
                id="event-start-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (endDate < next) setEndDate(next);
                }}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="event-end-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                วันที่สิ้นสุด
              </label>
              <input
                id="event-end-date"
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Time Range (always visible right under dates; editing time turns off all-day automatically) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                ช่วงเวลากิจกรรม
              </span>
              {allDay && (
                <span className="text-[11px] text-blue-600 dark:text-blue-400">
                  ตลอดวัน · แตะเวลาเพื่อระบุเวลาเริ่ม–สิ้นสุด
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="event-start-time"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  เวลาเริ่ม
                </label>
                <input
                  id="event-start-time"
                  type="time"
                  required={!allDay}
                  value={startTime}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    if (!nextStart) return;
                    setAllDay(false);
                    setStartTime(nextStart);
                    if (startDate === endDate && endTime <= nextStart) {
                      const bumped = Math.min(
                        23 * 60 + 59,
                        timeToMinutes(nextStart) + 60
                      );
                      setEndTime(minutesToTime(bumped));
                    }
                  }}
                  className={`w-full px-3 py-2 text-sm font-mono-tabular border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors ${
                    allDay
                      ? 'bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                      : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor="event-end-time"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  เวลาสิ้นสุด
                </label>
                <input
                  id="event-end-time"
                  type="time"
                  required={!allDay}
                  value={endTime}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    if (!nextEnd) return;
                    setAllDay(false);
                    setEndTime(nextEnd);
                  }}
                  className={`w-full px-3 py-2 text-sm font-mono-tabular border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors ${
                    allDay
                      ? 'bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                      : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Location & Reminder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="event-location"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                สถานที่ / ลิงก์
              </label>
              <input
                id="event-location"
                type="text"
                maxLength={300}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="สถานที่ หรือลิงก์กิจกรรม"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="event-reminder"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                การแจ้งเตือน
              </label>
              <select
                id="event-reminder"
                value={reminderMinutes}
                onChange={(e) =>
                  setReminderMinutes(Number(e.target.value) as ReminderMinutes)
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {REMINDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Direct Links Attachment */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="event-link-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>วางลิงก์โดยตรง ({links.length}/{MAX_LINKS_PER_EVENT})</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="event-link-input"
                type="text"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDraftLink();
                  }
                }}
                placeholder="วางลิงก์ https://... (กดเพิ่มหรือ Enter)"
                className="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleAddDraftLink}
                disabled={!linkDraft.trim() || links.length >= MAX_LINKS_PER_EVENT}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>เพิ่มลิงก์</span>
              </button>
            </div>
            {links.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {links.map((url, idx) => (
                  <div
                    key={url}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  >
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-w-0 flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{formatLinkLabel(url)}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="ลบลิงก์"
                      className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="event-description"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              รายละเอียดเพิ่มเติม (ไม่บังคับ)
            </label>
            <textarea
              id="event-description"
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="บันทึกช่วยจำ รายละเอียดแพตช์ หรือสิ่งที่ต้องเตรียม"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          {/* Actions Footer */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            {editingEvent ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSubmitting}
                    className="px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
                  >
                    ยืนยันการลบ
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>ลบกิจกรรม</span>
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isCompressing}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-60"
              >
                {isSubmitting ? 'กำลังบันทึก...' : 'บันทึก'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Lightbox Image Viewer */}
      {lightboxIndex !== null && images[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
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
          )}
        </div>
      )}
    </div>
  );
}
