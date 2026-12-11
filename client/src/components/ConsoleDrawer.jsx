import React, { useEffect, useRef } from 'react';
import { Terminal, X, Trash2 } from 'lucide-react';

export default function ConsoleDrawer({ open, onClose, logs, onClear }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, open]);

  if (!open) return null;

  const levelColor = (level) => {
    switch (level) {
      case 'cmd':
        return 'text-sky-300';
      case 'success':
        return 'text-emerald-400';
      case 'error':
        return 'text-rose-400';
      case 'stderr':
        return 'text-amber-300';
      default:
        return 'text-slate-300';
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-700/80 bg-[#06090f]/95 backdrop-blur-md shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <Terminal className="h-3.5 w-3.5 text-sky-400" />
          라이브 명령 실행 콘솔 ({logs.length})
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" /> 비우기
          </button>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="h-52 overflow-y-auto px-4 py-2.5 font-mono text-[11px] space-y-1">
        {logs.length === 0 ? (
          <div className="text-slate-600">실행 중인 도구 로그가 여기에 실시간 표시됩니다.</div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="flex gap-2 leading-relaxed">
              <span className="text-slate-600 shrink-0">
                {new Date(log.ts).toLocaleTimeString('ko-KR', { hour12: false })}
              </span>
              <span className="text-indigo-400 shrink-0">[{log.source}]</span>
              <span className={`${levelColor(log.level)} break-all`}>{log.message}</span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
