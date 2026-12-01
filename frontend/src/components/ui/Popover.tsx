"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

const GAP = 4;
const MARGIN = 8;

type Place = { top: number; left: number; maxHeight: number };

/**
 * A floating panel pinned under (or above) its anchor button. It is drawn in
 * document.body, so a card with overflow hidden or a scrolling sheet can
 * never clip it, and it flips above the button when there is no room below.
 * Clicks outside both the panel and the anchor close it.
 */
export function Popover({
  anchor,
  onClose,
  className = "",
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const a = anchor.current;
      const p = panel.current;
      if (!a || !p) return;
      const box = a.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const width = p.offsetWidth;
      const height = p.scrollHeight;
      const below = vh - box.bottom - GAP - MARGIN;
      const above = box.top - GAP - MARGIN;
      const up = height > below && above > below;
      const room = Math.max(up ? above : below, 120);
      const left = Math.min(
        Math.max(box.right - width, MARGIN),
        Math.max(vw - width - MARGIN, MARGIN),
      );
      const top = up ? box.top - GAP - Math.min(height, room) : box.bottom + GAP;
      setPlace({ top, left, maxHeight: room });
    };

    measure();
    const p = panel.current;
    const watch = p && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (p) watch?.observe(p);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [anchor, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panel}
      style={
        place
          ? { top: place.top, left: place.left, maxHeight: place.maxHeight }
          : { top: 0, left: 0, visibility: "hidden" }
      }
      className={`fixed z-[60] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1.5 shadow-lg ${className}`}
    >
      {children}
    </div>,
    document.body,
  );
}
