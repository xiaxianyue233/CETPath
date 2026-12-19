import type { IeltsMasteryRow } from "./types";

export type IeltsErrorKind = "unanswered" | "spelling" | "form" | "paraphrase" | "question";

export const IELTS_ERROR_LABEL: Record<IeltsErrorKind, string> = {
  unanswered: "未作答",
  spelling: "拼写",
  form: "词形/格式",
  paraphrase: "同义替换",
  question: "题型判断",
};

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = old;
    }
  }
  return prev[b.length];
}

/** Classify an IELTS listening/reading mistake for targeted review. */
export function classifyIeltsMistake(row: IeltsMasteryRow): IeltsErrorKind {
  const lastWrong = [...row.history].reverse().find((h) => !h.right);
  const user = lastWrong?.userText?.trim() ?? "";
  const correct = row.correctText.trim();
  if (!user) return "unanswered";

  const u = letters(user);
  const c = letters(correct);
  if (row.qtype === "fill") {
    if (u === c) return "form";
    if (distance(u, c) <= 2 || u.startsWith(c) || c.startsWith(u)) return "spelling";
    return "form";
  }
  if (row.qtype === "single" || row.qtype === "multi" || row.qtype === "tfng" || row.qtype.startsWith("match")) return "paraphrase";
  return "question";
}
