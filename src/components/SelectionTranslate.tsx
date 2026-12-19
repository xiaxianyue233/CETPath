import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SpeakerHigh, X } from "@phosphor-icons/react";
import { agentHeaders } from "@/lib/agent";
import { speak } from "@/lib/speech";
import { cn } from "@/lib/utils";

export interface SelectionTranslationRequest {
  text: string;
  rect: DOMRect;
}

/** A small reusable translation card for selected text. */
export function SelectionTranslate({ request, onClose }: { request: SelectionTranslationRequest | null; onClose: () => void }) {
  const [state, setState] = useState<{ loading: boolean; zh: string; error: string | null }>({ loading: false, zh: "", error: null });

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    setState({ loading: true, zh: "", error: null });
    fetch("/api/agent/sent", {
      method: "POST",
      headers: agentHeaders(true),
      body: JSON.stringify({ sentence: request.text }),
    })
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as { zh?: string; error?: string };
        if (!r.ok) throw new Error(data.error || (r.status === 403 ? "请先激活 Agent" : "翻译失败"));
        return data.zh?.trim() || "暂无译文";
      })
      .then((zh) => !cancelled && setState({ loading: false, zh, error: null }))
      .catch((e) => !cancelled && setState({ loading: false, zh: "", error: e instanceof Error ? e.message : "翻译失败，请稍后再试" }));
    return () => {
      cancelled = true;
    };
  }, [request]);

  if (!request) return null;
  const cardWidth = Math.min(360, Math.max(240, window.innerWidth - 24));
  const left = Math.max(12, Math.min(request.rect.left, window.innerWidth - cardWidth - 12));
  const above = request.rect.top > 150;
  const top = above ? request.rect.top - 10 : request.rect.bottom + 10;
  return createPortal(
    <div
      className={cn("no-print fixed z-[70] w-[min(360px,calc(100vw-24px))] rounded-[12px] bg-white p-3 shadow-[var(--shadow-float),0_0_0_1px_var(--line)]", above ? "-translate-y-full" : "")}
      style={{ left, top }}
      role="dialog"
      aria-label="选区翻译"
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 font-serif text-[14px] leading-6 text-[var(--ink)]">{request.text}</p>
        <button type="button" onClick={() => void speak(request.text)} className="flex size-7 flex-none items-center justify-center rounded-full text-[var(--blue)] hover:bg-[var(--blue-tint)]" aria-label="朗读选区">
          <SpeakerHigh className="size-4" />
        </button>
        <button type="button" onClick={onClose} className="flex size-7 flex-none items-center justify-center rounded-full text-[var(--ink-500)] hover:bg-[var(--fill-quiet)]" aria-label="关闭翻译">
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-2 border-t border-[var(--line-soft)] pt-2 text-[14px] leading-6 text-[var(--ink-700)]">
        {state.loading ? "正在翻译…" : state.error ? <span className="text-[var(--red,#b3261e)]">{state.error}</span> : state.zh}
      </div>
    </div>,
    document.body,
  );
}
