import { useCallback, useMemo, useState } from "react";
import { typedDate } from "../lib/typedDate";

/**
 * The due date of a task being written: read from the end of its title until
 * one is picked, or cleared, by hand.
 */
export function useDue(typed: string) {
  /** Undefined until the calendar was used. */
  const [picked, pick] = useState<string | null | undefined>(undefined);
  const found = useMemo(() => (picked === undefined ? typedDate(typed) : null), [typed, picked]);
  const reset = useCallback(() => pick(undefined), []);
  return {
    /** The title to save: without a date that was read from it. */
    title: found ? found.title : typed.trim(),
    due: found ? found.due : (picked ?? null),
    pick,
    reset,
  };
}
