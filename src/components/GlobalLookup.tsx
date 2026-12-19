import { useEffect, useRef, useState } from "react";
import { BookOpenText, Check, MagnifyingGlass, Plus, SpeakerHigh, X } from "@phosphor-icons/react";
import { lookup, type DictEntry } from "@/lib/dict";
import { lookupOnline } from "@/lib/youdao";
import { addToVocab } from "@/lib/learning";
import { db } from "@/lib/db";
import { agentEnabled, agentHeaders } from "@/lib/agent";
import { speak } from "@/lib/speech";
import { DefinitionLines } from "./WordPopover";
import { cn } from "@/lib/utils";

const OPEN_EVENT = "yz-open-global-lookup";

export function openGlobalLookup(query = "") {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: query }));
}

type Result = {
  query: string;
  lemma: string;
  entry: DictEntry;
  source: "离线词典" | "在线词典" | "AI 补全";
};

function cleanQuery(raw: string) {
  return raw.trim().replace(/[’‘]/g, "'").replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "").replace(/\s+/g, " ");
}

function validQuery(raw: string) {
  return raw.length > 0 && raw.length <= 60 && /^[A-Za-z][A-Za-z' -]*$/.test(raw);
}

async function lookupAi(word: string): Promise<DictEntry | null> {
  if (!(await agentEnabled())) return null;
  try {
    const response = await fetch("/api/agent/dict", {
      method: "POST",
      headers: agentHeaders(true),
      body: JSON.stringify({ word }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { entry?: DictEntry };
    return data.entry?.t ? { ...data.entry, w: data.entry.w || word } : null;
  } catch {
    return null;
  }
}

async function searchWord(raw: string): Promise<Result | null> {
  const query = cleanQuery(raw);
  if (!validQuery(query)) return null;

  const local = await lookup(query);
  let entry = local?.entry;
  let lemma = local?.lemma ?? query.toLowerCase();
  let source: Result["source"] = "离线词典";

  if (!entry?.t) {
    const online = await lookupOnline(query);
    if (online?.entry.t) {
      entry = online.entry;
      lemma = online.entry.w.toLowerCase();
      source = "在线词典";
    }
  }
  if (!entry?.t) {
    const ai = await lookupAi(query);
    if (ai?.t) return { query, lemma: ai.w.toLowerCase(), entry: ai, source: "AI 补全" };
    return null;
  }

  // 离线或在线词典经常没有例句。只在缺字段时请求 AI，并保留原有释义。
  if (!entry.example || !entry.exampleZh) {
    const ai = await lookupAi(query);
    if (ai) entry = { ...entry, ...ai, w: entry.w || ai.w };
  }
  return { query, lemma, entry, source };
}

export function GlobalLookup() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    const openFromEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setQuery(typeof detail === "string" ? detail : "");
      setResult(null);
      setError(null);
      setSaved(false);
      setOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "l") {
        event.preventDefault();
        const selected = window.getSelection()?.toString().trim() ?? "";
        openGlobalLookup(validQuery(cleanQuery(selected)) ? cleanQuery(selected) : "");
      }
    };
    window.addEventListener(OPEN_EVENT, openFromEvent);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(OPEN_EVENT, openFromEvent);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!result) return;
    let live = true;
    void db.vocab.get(result.lemma).then((item) => live && setSaved(!!item));
    return () => {
      live = false;
    };
  }, [result]);

  const close = () => {
    requestRef.current += 1;
    setOpen(false);
    setLoading(false);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = cleanQuery(query);
    if (!validQuery(clean)) {
      setError("请输入 60 个字符以内的英文单词或短语。");
      return;
    }
    const requestId = ++requestRef.current;
    setLoading(true);
    setResult(null);
    setError(null);
    setSaved(false);
    const found = await searchWord(clean);
    if (requestId !== requestRef.current) return;
    setLoading(false);
    if (found) setResult(found);
    else setError("离线词典、在线词典和 AI 都没有返回释义，请检查拼写与网络后再试。");
  };

  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 z-[80] grid place-items-center bg-black/30 px-4 py-6" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label="全局查词" className="max-h-[min(760px,calc(100dvh-3rem))] w-full max-w-[640px] overflow-y-auto rounded-[18px] bg-[var(--paper-100)] p-5 shadow-[0_24px_80px_-24px_rgba(15,23,42,.45)] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-[19px] font-semibold text-[var(--ink)]"><BookOpenText className="size-5 text-[var(--blue)]" />全局查词</h2>
            <p className="mt-1 text-[12.5px] text-[var(--ink-500)]">Ctrl / ⌘ + Shift + L 可随时打开。未收录的词会由在线词典和 AI 补全。</p>
          </div>
          <button type="button" onClick={close} aria-label="关闭" className="rounded-full p-1.5 text-[var(--ink-500)] hover:bg-white hover:text-[var(--ink)]"><X className="size-5" /></button>
        </div>

        <form onSubmit={submit} className="mt-4 flex items-center gap-2">
          <input ref={inputRef} value={query} onChange={(event) => { setQuery(event.target.value); setResult(null); setError(null); }} autoFocus spellCheck={false} autoCapitalize="none" placeholder="输入英文单词或短语，如 upstream" aria-label="输入要查的英文单词或短语" className="h-11 min-w-0 flex-1 rounded-[10px] bg-white px-3.5 text-[16px] shadow-[inset_0_0_0_1px_var(--line)] outline-none focus:shadow-[0_0_0_2px_var(--blue)]" />
          <button type="submit" disabled={loading || !query.trim()} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--blue)] px-4 text-[14px] font-medium text-white disabled:opacity-50"><MagnifyingGlass className="size-4" />查词</button>
        </form>

        <div className="mt-4 min-h-[130px]">
          {loading && <div className="flex min-h-[120px] items-center justify-center text-[14px] text-[var(--ink-500)]">正在查词…</div>}
          {!loading && error && <div role="alert" className="rounded-[10px] bg-[var(--paper-50)] px-4 py-3 text-[14px] leading-6 text-[var(--ink-700)]">{error}</div>}
          {!loading && result && (
            <div className="rounded-[12px] bg-[var(--paper-50)] p-4 shadow-[inset_0_0_0_1px_var(--line-soft)]">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="serif text-[27px] leading-tight font-semibold">{result.entry.w}</span>
                {result.entry.p && <span className="font-mono text-[13px] text-[var(--ink-500)]">/{result.entry.p}/</span>}
                <button type="button" onClick={() => void speak(result.entry.w)} aria-label={`朗读 ${result.entry.w}`} className="text-[var(--blue)]"><SpeakerHigh className="size-[18px]" /></button>
                <span className="ml-auto rounded-[4px] bg-[var(--blue-tint)] px-1.5 py-px text-[11px] font-semibold text-[var(--blue)]">{result.source}</span>
              </div>
              <div className="mt-3"><DefinitionLines lines={result.entry.t.split("\\n")} /></div>
              {result.entry.roots && <div className="mt-3 text-[13px] leading-6 text-[var(--ink-700)]"><span className="mr-2 font-semibold text-[var(--ink-500)]">词根与构词</span>{result.entry.roots}</div>}
              {!!result.entry.derivatives?.length && <div className="mt-1 text-[13px] leading-6 text-[var(--ink-700)]"><span className="mr-2 font-semibold text-[var(--ink-500)]">相关衍生词</span>{result.entry.derivatives.join(" · ")}</div>}
              {result.entry.example && <div className="mt-3 rounded-[9px] bg-white px-3 py-2 text-[13.5px] leading-6 shadow-[inset_0_0_0_1px_var(--line-soft)]"><div className="mb-1 text-[11px] font-semibold tracking-[.08em] text-[var(--ink-500)]">例句</div><div className="flex items-start gap-2"><div className="min-w-0 flex-1 font-serif text-[15px]">{result.entry.example}</div><button type="button" onClick={() => void speak(result.entry.example!)} aria-label="朗读例句" title="朗读例句" className="mt-0.5 flex-none text-[var(--blue)]"><SpeakerHigh className="size-[17px]" /></button></div>{result.entry.exampleZh && <div className="mt-0.5 text-[var(--ink-500)]">{result.entry.exampleZh}</div>}</div>}
              <div className="mt-4 flex justify-end">
                <button type="button" disabled={saved} onClick={async () => { if (saved) return; await addToVocab(result.lemma, undefined, result.entry); setSaved(true); }} className={cn("inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium", saved ? "bg-[var(--paper-200)] text-[var(--ink-500)]" : "bg-[var(--blue-tint)] text-[var(--blue)]")}>{saved ? <Check className="size-4" /> : <Plus className="size-4" />}{saved ? "已在生词本" : "加入生词本"}</button>
              </div>
            </div>
          )}
          {!loading && !error && !result && <div className="space-y-2 pt-2 text-[13.5px] leading-6 text-[var(--ink-500)]"><p>可以输入单词、固定搭配或短语。</p><p>查到后可朗读例句，也可以加入生词本。</p></div>}
        </div>
      </div>
    </div>
  );
}
