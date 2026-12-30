import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CalendarCategory,
  CalendarEvent,
  CellColor,
  QuickLinkItem,
  ReminderMinutes,
  UserPreferences,
} from '../types/calendar';
import { addDays, diffDaysStr, shiftDateStr, toDateStr } from '../utils/dateUtils';
import { normalizeSafeUrl } from '../utils/urlUtils';

export const CENTRAL_CALENDAR_ID = 'main';
const CENTRAL_EVENTS_PATH = `calendars/${CENTRAL_CALENDAR_ID}/events`;
const CENTRAL_PREFS_PATH = `calendars/${CENTRAL_CALENDAR_ID}/preferences/settings`;
const CENTRAL_WORKSPACE_PATH = `calendars/${CENTRAL_CALENDAR_ID}`;

const LOCAL_EVENTS_KEY = 'wanwela_local_events_v2';
const LOCAL_PREFS_KEY = 'wanwela_local_prefs_v1';
const LOCAL_CENTRAL_MIGRATED_KEY = 'wanwela_migrated_central_v1';

export const RETENTION_DAYS = 365;
export const MAX_IMAGES_PER_EVENT = 6;
export const MAX_LINKS_PER_EVENT = 6;
export const MAX_QUICK_LINKS = 12;
const MAX_IMAGE_DATA_URL_CHARS = 60000;

export const DEFAULT_PREFERENCES: UserPreferences = {
  weekStartsOn: 0,
  useBuddhistEra: true,
  theme: 'light',
  showHolidays: true,
  isBoardLocked: false,
  quickLinks: [],
};

const VALID_CATEGORIES: CalendarCategory[] = ['work', 'personal', 'family', 'health', 'gaming'];
const VALID_CELL_COLORS: CellColor[] = [
  'default',
  'cyan',
  'midnight',
  'amber',
  'rose',
  'emerald',
  'violet',
  'silver',
];
const VALID_REMINDERS: ReminderMinutes[] = [0, 10, 30, 60, 1440];

export function getRetentionCutoffDateStr(): string {
  return toDateStr(addDays(new Date(), -RETENTION_DAYS));
}

export function isEventExpired(ev: CalendarEvent, cutoffStr = getRetentionCutoffDateStr()): boolean {
  const end = ev.endDate || ev.startDate;
  return Boolean(end && end < cutoffStr);
}

export function isSampleEventId(id: string): boolean {
  return id.startsWith('sample-');
}

function sanitizeImageList(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  const valid: string[] = [];
  for (const item of images) {
    if (
      typeof item === 'string' &&
      item.length <= MAX_IMAGE_DATA_URL_CHARS &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(item)
    ) {
      valid.push(item);
      if (valid.length >= MAX_IMAGES_PER_EVENT) break;
    }
  }
  return valid;
}

function sanitizeEventLinks(links: unknown): string[] {
  if (!Array.isArray(links)) return [];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const item of links) {
    if (typeof item !== 'string') continue;
    const safe = normalizeSafeUrl(item);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      valid.push(safe);
      if (valid.length >= MAX_LINKS_PER_EVENT) break;
    }
  }
  return valid;
}

function sanitizeQuickLinks(items: unknown): QuickLinkItem[] {
  if (!Array.isArray(items)) return [];
  const valid: QuickLinkItem[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<QuickLinkItem>;
    if (typeof raw.url !== 'string') continue;
    const safeUrl = normalizeSafeUrl(raw.url);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 80) : '';
    valid.push({ label, url: safeUrl });
    if (valid.length >= MAX_QUICK_LINKS) break;
  }
  return valid;
}

export function sanitizeEventPayload(
  input: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
) {
  const title = input.title.trim().slice(0, 160);
  const description = (input.description || '').trim().slice(0, 2000);
  const location = (input.location || '').trim().slice(0, 300);
  const links = sanitizeEventLinks(input.links);
  const category: CalendarCategory = VALID_CATEGORIES.includes(input.category)
    ? input.category
    : 'work';
  const cellColor: CellColor = VALID_CELL_COLORS.includes(input.cellColor)
    ? input.cellColor
    : 'default';
  const images = sanitizeImageList(input.images);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(input.startDate)
    ? input.startDate
    : toDateStr(new Date());
  const rawEndDate = /^\d{4}-\d{2}-\d{2}$/.test(input.endDate) ? input.endDate : startDate;
  const endDate = rawEndDate < startDate ? startDate : rawEndDate;
  const allDay = Boolean(input.allDay);
  const startTime = /^\d{2}:\d{2}$/.test(input.startTime) ? input.startTime : '09:00';
  const endTime = /^\d{2}:\d{2}$/.test(input.endTime) ? input.endTime : '10:00';
  const reminderMinutes: ReminderMinutes = VALID_REMINDERS.includes(input.reminderMinutes)
    ? input.reminderMinutes
    : 0;
  const isLocked = Boolean(input.isLocked);

  return {
    title,
    description,
    location,
    links,
    category,
    cellColor,
    images,
    startDate,
    endDate,
    allDay,
    startTime,
    endTime,
    reminderMinutes,
    isLocked,
  };
}

interface CompactStoredEvent {
  i: string;
  t: string;
  d?: string;
  l?: string;
  lnk?: string[];
  c: CalendarCategory;
  bg: CellColor;
  img?: string[];
  sd: string;
  ed: string;
  ad: 0 | 1;
  st: string;
  et: string;
  r: ReminderMinutes;
  lk?: 1;
}

function packEvents(events: CalendarEvent[]): CompactStoredEvent[] {
  return events.map((ev) => {
    const packed: CompactStoredEvent = {
      i: ev.id,
      t: ev.title,
      c: ev.category,
      bg: ev.cellColor || 'default',
      sd: ev.startDate,
      ed: ev.endDate,
      ad: ev.allDay ? 1 : 0,
      st: ev.startTime,
      et: ev.endTime,
      r: ev.reminderMinutes,
    };
    if (ev.description) packed.d = ev.description;
    if (ev.location) packed.l = ev.location;
    if (ev.links && ev.links.length > 0) packed.lnk = ev.links;
    if (ev.images && ev.images.length > 0) packed.img = ev.images;
    if (ev.isLocked) packed.lk = 1;
    return packed;
  });
}

function unpackEvents(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const c = item as Partial<CompactStoredEvent & CalendarEvent>;
    return {
      id: String(c.i || c.id || crypto.randomUUID()),
      ownerId: CENTRAL_CALENDAR_ID,
      title: String(c.t || c.title || ''),
      description: String(c.d ?? c.description ?? ''),
      location: String(c.l ?? c.location ?? ''),
      links: sanitizeEventLinks(c.lnk ?? c.links),
      category: VALID_CATEGORIES.includes((c.c || c.category) as CalendarCategory)
        ? ((c.c || c.category) as CalendarCategory)
        : 'work',
      cellColor: VALID_CELL_COLORS.includes((c.bg || c.cellColor) as CellColor)
        ? ((c.bg || c.cellColor) as CellColor)
        : 'default',
      images: sanitizeImageList(c.img ?? c.images),
      startDate: String(c.sd || c.startDate || toDateStr(new Date())),
      endDate: String(c.ed || c.endDate || c.sd || c.startDate || toDateStr(new Date())),
      allDay: c.ad !== undefined ? c.ad === 1 : Boolean(c.allDay),
      startTime: String(c.st || c.startTime || '09:00'),
      endTime: String(c.et || c.endTime || '10:00'),
      reminderMinutes: VALID_REMINDERS.includes((c.r ?? c.reminderMinutes) as ReminderMinutes)
        ? ((c.r ?? c.reminderMinutes) as ReminderMinutes)
        : 0,
      isLocked: c.lk === 1 || Boolean(c.isLocked),
    };
  });
}

export function createSampleEvents(): CalendarEvent[] {
  const today = new Date();
  const todayStr = toDateStr(today);
  const tomorrowStr = toDateStr(addDays(today, 1));
  const twoDaysLaterStr = toDateStr(addDays(today, 2));

  return [
    {
      id: 'sample-banner-2',
      ownerId: CENTRAL_CALENDAR_ID,
      title: 'ตู้ 2',
      description:
        'ตัวละครช่วงที่ 1 อยู่ตั้งแต่วันนี้ - สิ้นสัปดาห์\nตัวละครช่วงที่ 2 อยู่ต่ออีก 14 วัน\n(กดปุ่มเพิ่มรูปด้านล่างเพื่อแนบรูปได้สูงสุด 6 รูป)',
      location: 'หน้ากิจกรรมหลัก',
      category: 'personal',
      cellColor: 'amber',
      images: [],
      startDate: todayStr,
      endDate: todayStr,
      allDay: true,
      startTime: '10:00',
      endTime: '12:00',
      reminderMinutes: 30,
    },
    {
      id: 'sample-theater',
      ownerId: CENTRAL_CALENDAR_ID,
      title: 'โรงละคร',
      description: 'รีเซ็ตรอบกิจกรรมประจำเดือน อย่าลืมเคลียร์ด่านและรับของรางวัล',
      location: '',
      category: 'work',
      cellColor: 'emerald',
      images: [],
      startDate: todayStr,
      endDate: todayStr,
      allDay: true,
      startTime: '09:00',
      endTime: '10:00',
      reminderMinutes: 10,
    },
    {
      id: 'sample-live',
      ownerId: CENTRAL_CALENDAR_ID,
      title: 'Live',
      description: 'ถ่ายทอดสดอัปเดตเวอร์ชันใหม่และแจกโค้ดรางวัล',
      location: 'YouTube / Twitch',
      category: 'family',
      cellColor: 'rose',
      images: [],
      startDate: tomorrowStr,
      endDate: tomorrowStr,
      allDay: false,
      startTime: '19:00',
      endTime: '20:30',
      reminderMinutes: 60,
    },
    {
      id: 'sample-patch',
      ownerId: CENTRAL_CALENDAR_ID,
      title: 'Patch 3.5',
      description: 'เปิดอัปเดตแพตช์ใหม่ พร้อมเควสต์เนื้อเรื่องและกิจกรรมจำกัดเวลา',
      location: '',
      category: 'health',
      cellColor: 'emerald',
      images: [],
      startDate: twoDaysLaterStr,
      endDate: twoDaysLaterStr,
      allDay: true,
      startTime: '06:00',
      endTime: '11:00',
      reminderMinutes: 10,
    },
  ];
}

export function loadLegacyUnsyncedLocalEvents(): CalendarEvent[] {
  try {
    if (localStorage.getItem(LOCAL_CENTRAL_MIGRATED_KEY) === '1') {
      return [];
    }
    const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_CENTRAL_MIGRATED_KEY, '1');
      return [];
    }
    const cutoff = getRetentionCutoffDateStr();
    const parsed = unpackEvents(JSON.parse(raw));
    const customEvents = parsed.filter(
      (ev) => !isSampleEventId(ev.id) && !isEventExpired(ev, cutoff)
    );
    if (customEvents.length === 0) {
      localStorage.setItem(LOCAL_CENTRAL_MIGRATED_KEY, '1');
      localStorage.removeItem(LOCAL_EVENTS_KEY);
    }
    return customEvents;
  } catch {
    return [];
  }
}

export function markLegacyLocalEventsMigrated(): void {
  try {
    localStorage.setItem(LOCAL_CENTRAL_MIGRATED_KEY, '1');
    localStorage.removeItem(LOCAL_EVENTS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    return {
      weekStartsOn: parsed.weekStartsOn === 1 ? 1 : 0,
      useBuddhistEra: typeof parsed.useBuddhistEra === 'boolean' ? parsed.useBuddhistEra : true,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      showHolidays: typeof parsed.showHolidays === 'boolean' ? parsed.showHolidays : true,
      isBoardLocked: Boolean(parsed.isBoardLocked),
      quickLinks: sanitizeQuickLinks(parsed.quickLinks),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function saveLocalPreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(
      LOCAL_PREFS_KEY,
      JSON.stringify({
        ...prefs,
        quickLinks: sanitizeQuickLinks(prefs.quickLinks),
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function getStorageStats(events: CalendarEvent[]) {
  const cutoffDate = getRetentionCutoffDateStr();
  let imageCount = 0;
  let expiredCount = 0;
  for (const ev of events) {
    imageCount += ev.images?.length || 0;
    if (isEventExpired(ev, cutoffDate)) expiredCount++;
  }
  const serialized = JSON.stringify(packEvents(events));
  const totalBytes = new Blob([serialized]).size;
  return {
    eventCount: events.length,
    imageCount,
    totalBytes,
    expiredCount,
    cutoffDate,
  };
}

export async function ensureSharedCalendarInitialized(
  fallbackPrefs: UserPreferences
): Promise<boolean> {
  try {
    const workspaceRef = doc(db, CENTRAL_WORKSPACE_PATH);
    const workspaceSnap = await getDoc(workspaceRef);
    if (!workspaceSnap.exists()) {
      await setDoc(workspaceRef, {
        calendarId: CENTRAL_CALENDAR_ID,
        name: 'วันเวลา (คลาวด์กลาง)',
        updatedAt: serverTimestamp(),
      });
    }

    const prefsRef = doc(db, CENTRAL_PREFS_PATH);
    const prefsSnap = await getDoc(prefsRef);
    if (!prefsSnap.exists()) {
      await setDoc(prefsRef, {
        calendarId: CENTRAL_CALENDAR_ID,
        weekStartsOn: fallbackPrefs.weekStartsOn === 1 ? 1 : 0,
        useBuddhistEra: Boolean(fallbackPrefs.useBuddhistEra),
        showHolidays: Boolean(fallbackPrefs.showHolidays),
        isBoardLocked: Boolean(fallbackPrefs.isBoardLocked),
        quickLinks: sanitizeQuickLinks(fallbackPrefs.quickLinks),
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, CENTRAL_WORKSPACE_PATH);
  }
}

export function subscribeSharedEvents(
  onData: (events: CalendarEvent[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, CENTRAL_EVENTS_PATH),
    where('calendarId', '==', CENTRAL_CALENDAR_ID),
    limit(300)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CalendarEvent[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: CENTRAL_CALENDAR_ID,
          title: String(data.title || ''),
          description: String(data.description || ''),
          location: String(data.location || ''),
          links: sanitizeEventLinks(data.links),
          category: VALID_CATEGORIES.includes(data.category) ? data.category : 'work',
          cellColor: VALID_CELL_COLORS.includes(data.cellColor) ? data.cellColor : 'default',
          images: sanitizeImageList(data.images),
          startDate: String(data.startDate || ''),
          endDate: String(data.endDate || data.startDate || ''),
          allDay: Boolean(data.allDay),
          startTime: String(data.startTime || '09:00'),
          endTime: String(data.endTime || '10:00'),
          reminderMinutes: VALID_REMINDERS.includes(data.reminderMinutes)
            ? data.reminderMinutes
            : 0,
          isLocked: Boolean(data.isLocked),
        };
      });
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      }
      try {
        handleFirestoreError(error, OperationType.LIST, CENTRAL_EVENTS_PATH);
      } catch {
        // Logged inside handleFirestoreError; UI handles state via onError
      }
    }
  );
}

export function subscribeSharedPreferences(
  onData: (prefs: Omit<UserPreferences, 'theme'> | null) => void,
  onError?: (error: unknown) => void
): () => void {
  return onSnapshot(
    doc(db, CENTRAL_PREFS_PATH),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        weekStartsOn: data.weekStartsOn === 1 ? 1 : 0,
        useBuddhistEra: typeof data.useBuddhistEra === 'boolean' ? data.useBuddhistEra : true,
        showHolidays: typeof data.showHolidays === 'boolean' ? data.showHolidays : true,
        isBoardLocked: Boolean(data.isBoardLocked),
        quickLinks: sanitizeQuickLinks(data.quickLinks),
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      }
      try {
        handleFirestoreError(error, OperationType.GET, CENTRAL_PREFS_PATH);
      } catch {
        // Logged inside handleFirestoreError
      }
    }
  );
}

export async function createSharedEventInFirestore(
  input: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const eventId = crypto.randomUUID();
  const path = `${CENTRAL_EVENTS_PATH}/${eventId}`;
  const clean = sanitizeEventPayload(input);
  try {
    await setDoc(doc(db, path), {
      calendarId: CENTRAL_CALENDAR_ID,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return eventId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSharedEventInFirestore(
  eventId: string,
  input: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `${CENTRAL_EVENTS_PATH}/${eventId}`;
  const clean = sanitizeEventPayload(input);
  try {
    await updateDoc(doc(db, path), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSharedEventInFirestore(eventId: string): Promise<void> {
  const path = `${CENTRAL_EVENTS_PATH}/${eventId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeExpiredSharedEventsFromFirestore(
  expiredEventIds: string[]
): Promise<number> {
  if (expiredEventIds.length === 0) return 0;
  const targets = expiredEventIds.slice(0, 50);
  const batch = writeBatch(db);
  for (const id of targets) {
    batch.delete(doc(db, `${CENTRAL_EVENTS_PATH}/${id}`));
  }
  try {
    await batch.commit();
    return targets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, CENTRAL_EVENTS_PATH);
  }
}

export async function saveSharedPreferencesToFirestore(
  prefs: UserPreferences,
  docExists: boolean
): Promise<void> {
  const ref = doc(db, CENTRAL_PREFS_PATH);
  const cleanPrefs = {
    weekStartsOn: prefs.weekStartsOn === 1 ? 1 : 0,
    useBuddhistEra: Boolean(prefs.useBuddhistEra),
    showHolidays: Boolean(prefs.showHolidays),
    isBoardLocked: Boolean(prefs.isBoardLocked),
    quickLinks: sanitizeQuickLinks(prefs.quickLinks),
  };
  try {
    if (docExists) {
      await updateDoc(ref, {
        ...cleanPrefs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        calendarId: CENTRAL_CALENDAR_ID,
        ...cleanPrefs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      docExists ? OperationType.UPDATE : OperationType.CREATE,
      CENTRAL_PREFS_PATH
    );
  }
}

export async function seedSampleEventsToSharedFirestore(): Promise<number> {
  const samples = createSampleEvents();
  return syncLocalEventsToSharedFirestore(samples);
}

export async function syncLocalEventsToSharedFirestore(
  events: CalendarEvent[]
): Promise<number> {
  const cutoff = getRetentionCutoffDateStr();
  const validEvents = events.filter((ev) => !isEventExpired(ev, cutoff));
  if (validEvents.length === 0) return 0;
  const batch = writeBatch(db);
  const slice = validEvents.slice(0, 50);
  for (const ev of slice) {
    const eventId = crypto.randomUUID();
    const ref = doc(db, `${CENTRAL_EVENTS_PATH}/${eventId}`);
    const clean = sanitizeEventPayload(ev);
    batch.set(ref, {
      calendarId: CENTRAL_CALENDAR_ID,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return slice.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, CENTRAL_EVENTS_PATH);
  }
}

export async function copyEventsToTargetDateInFirestore(
  sourceEvents: CalendarEvent[],
  sourceDateStr: string,
  targetDateStr: string
): Promise<number> {
  if (sourceEvents.length === 0) return 0;
  const batch = writeBatch(db);
  const slice = sourceEvents.slice(0, 50);

  for (const ev of slice) {
    const spanDays = Math.max(0, diffDaysStr(ev.startDate, ev.endDate));
    const nextStartDate = targetDateStr;
    const nextEndDate =
      ev.startDate === sourceDateStr
        ? shiftDateStr(targetDateStr, spanDays)
        : targetDateStr;

    const eventId = crypto.randomUUID();
    const ref = doc(db, `${CENTRAL_EVENTS_PATH}/${eventId}`);
    const clean = sanitizeEventPayload({
      title: ev.title,
      description: ev.description,
      location: ev.location,
      links: ev.links || [],
      category: ev.category,
      cellColor: ev.cellColor,
      images: ev.images,
      startDate: nextStartDate,
      endDate: nextEndDate,
      allDay: ev.allDay,
      startTime: ev.startTime,
      endTime: ev.endTime,
      reminderMinutes: ev.reminderMinutes,
      isLocked: false,
    });

    batch.set(ref, {
      calendarId: CENTRAL_CALENDAR_ID,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return slice.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, CENTRAL_EVENTS_PATH);
  }
}
