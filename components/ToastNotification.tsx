import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

interface ToastNotificationProps {
  toast: { message: string; type: 'success' | 'error' | 'info' };
  onClose: () => void;
}

/** Notifikasi toast di penjuru kanan atas. */
export default function ToastNotification({ toast, onClose }: ToastNotificationProps) {
  return (
    <div className="fixed top-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md animate-fade-in no-print">
      <div
        className={`px-4 py-3 rounded-2xl shadow-lg border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
          toast.type === 'error'
            ? 'bg-rose-900 text-white border-rose-800'
            : toast.type === 'info'
              ? 'bg-slate-900 text-white border-slate-800'
              : 'bg-emerald-900 text-white border-emerald-800'
        }`}
      >
        <div className="flex items-center gap-2">
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : toast.type === 'info' ? (
            <Info className="w-4 h-4 text-sky-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
        <button onClick={onClose} className="text-white/70 hover:text-white p-0.5">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
