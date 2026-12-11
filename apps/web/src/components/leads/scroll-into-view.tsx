"use client";

import { useEffect, useRef } from "react";

/** Below this width the inbox shows the preview instead of the list (Tailwind's `lg`). */
const SPLIT_VIEW_MIN_WIDTH = "(min-width: 64rem)";

/**
 * On small screens, where the preview replaces the list, brings the preview into view when it
 * opens. Wide screens keep their scroll position, so the list doesn't jump.
 */
export function ScrollIntoViewOnSmallScreens() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (window.matchMedia(SPLIT_VIEW_MIN_WIDTH).matches) return;
    ref.current?.parentElement?.scrollIntoView({ block: "start" });
  }, []);
  return <span ref={ref} hidden />;
}
