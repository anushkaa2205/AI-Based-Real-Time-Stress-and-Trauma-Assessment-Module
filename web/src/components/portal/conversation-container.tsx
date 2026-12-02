"use client";

/**
 * ConversationContainer and MessageBubble (plan §6.3, 2 Dec 2026). One timeline for written and
 * spoken turns. It grows with the conversation (no fixed-height box); a new line is brought into
 * view only when the person is already near the bottom, so reading earlier lines is never
 * interrupted. The assistant's lines are scripted questions (P-D4), labelled "Nivara" with a small
 * N mark, never as a person and never as AI. While the next question is chosen, a quiet indicator.
 */
import { Keyboard, Mic } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import type { Turn } from "./journey-model";

export function NivaraMark({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-full bg-brand font-display text-[0.9375rem] font-semibold text-white ${className}`}>
      N
    </span>
  );
}

export function MessageBubble({ turn }: { turn: Turn }) {
  const t = useTranslations("portal");
  if (turn.who === "assistant") {
    return (
      <li className="flex items-start gap-3" data-testid={turn.closing ? "line-closing" : "line-assistant"} data-skipped={turn.skipped || undefined}>
        <NivaraMark className="mt-0.5" />
        <div className="min-w-0 max-w-[40rem] flex-1">
          <p className="text-xs font-semibold text-brand">{t("conv.assistant")}</p>
          <p className={`mt-0.5 whitespace-pre-wrap font-display text-[1.0625rem] leading-relaxed md:text-[1.125rem] ${turn.skipped ? "text-ink-3" : "text-ink"}`}>
            {turn.closing ? t("closing") : turn.text}
          </p>
          {turn.skipped && <p className="mt-1 text-xs font-medium text-ink-3">{t("conv.skipped")}</p>}
        </div>
      </li>
    );
  }
  const spoken = turn.via === "speak";
  return (
    <li className="flex justify-end" data-testid="line-person" data-via={turn.via ?? "write"}>
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-sage-soft px-4 py-3 text-ink ring-1 ring-sage/60 md:max-w-[34rem]">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
          {spoken ? <Mic className="size-3.5" aria-hidden /> : <Keyboard className="size-3.5" aria-hidden />}
          {spoken ? t("conv.weHeard") : t("conv.youWrote")}
        </p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed">{turn.text || (spoken ? t("speak.heardNothing") : "")}</p>
        {turn.state !== "sent" && (
          <p className={`mt-1 text-xs ${turn.state === "failed" ? "font-medium text-danger" : "text-ink-3"}`}>{turn.state === "sending" ? t("conv.sending") : t("conv.notSent")}</p>
        )}
      </div>
    </li>
  );
}

export function TypingIndicator() {
  const t = useTranslations("portal.conv");
  return (
    <li className="flex items-center gap-3" data-testid="thinking">
      <NivaraMark />
      <span className="flex items-center gap-1 rounded-full bg-surface-2 px-3 py-2.5" role="status" aria-label={t("thinking")}>
        {[0, 1, 2].map((i) => (
          <span key={i} className="typing-dot size-1.5 rounded-full bg-ink-3" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
    </li>
  );
}

export function ConversationContainer({ turns, thinking }: { turns: Turn[]; thinking: boolean }) {
  const endRef = useRef<HTMLDivElement>(null);
  const count = turns.length + (thinking ? 1 : 0);
  const prev = useRef(count);
  useEffect(() => {
    if (count <= prev.current) {
      prev.current = count;
      return;
    }
    prev.current = count;
    // Follow the conversation only if the person is already near the end of the page.
    const nearEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 320;
    if (nearEnd) endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [count]);
  return (
    <div>
      <ol className="flex flex-col gap-5" data-testid="chat" aria-live="polite" aria-relevant="additions">
        {turns.map((x) => (
          <MessageBubble key={x.key} turn={x} />
        ))}
        {thinking && <TypingIndicator />}
      </ol>
      <div ref={endRef} className="h-px scroll-mb-56" />
    </div>
  );
}
