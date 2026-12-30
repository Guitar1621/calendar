import { Check, Copy, ExternalLink, Eye, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ShareLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function buildReadOnlyShareUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set('mode', 'view');
  url.searchParams.delete('readonly');
  url.hash = '';
  return url.toString();
}

export function ShareLinkModal({ isOpen, onClose }: ShareLinkModalProps) {
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setCopied(false);
    setShareUrl(buildReadOnlyShareUrl());
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
      } finally {
        document.body.removeChild(textarea);
      }
    }
    window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden pb-safe sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5" />

        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                แชร์ลิงก์ดูอย่างเดียว
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                เปิดดูได้ทันทีโดยไม่ต้องล็อกอิน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างแชร์"
            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            ส่งลิงก์นี้ให้เพื่อนหรือทีมเปิดดูปฏิทินแบบเรียลไทม์ได้ทันทีโดยไม่ต้องล็อกอิน
            ผู้ที่เปิดผ่านลิงก์นี้จะเห็นเฉพาะข้อมูลสำหรับดู (ซ่อนปุ่มเพิ่ม แก้ไข ลบ ย้ายวัน และคัดลอกทั้งหมด)
          </p>

          <div className="space-y-2">
            <label
              htmlFor="readonly-share-url"
              className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
            >
              ลิงก์โหมดดูอย่างเดียว (Read-only)
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="readonly-share-url"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono-tabular bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleCopy}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>คัดลอกแล้ว</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>คัดลอก</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 leading-snug">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              ลิงก์นี้จำกัดไม่ให้แก้ไขบนหน้าเว็บเพื่อให้เปิดดูได้อย่างเดียวโดยไม่ต้องล็อกอิน
              (หากต้องการล็อกสิทธิ์ระดับฐานข้อมูลไม่ให้ใครแก้ URL เองได้ แนะนำให้เปิดใช้ระบบล็อกอินผู้แก้ไขเพิ่มเติมภายหลัง)
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              ปิด
            </button>
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>เปิดตัวอย่างดูอย่างเดียว</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
