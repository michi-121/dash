import { useEffect, useState } from "react";
import { Presence } from "../components/motion/Presence";
import type { Task } from "../lib/types";

/** How long a deleted task can be brought back. */
const UNDO_MS = 6000;

interface Props {
  /** Deleted since the notice came up. */
  tasks: Task[];
  onUndo: () => void;
  /** Time is up: delete them for good. */
  onDone: () => void;
}

/** "Task deleted · Undo", at the bottom of the window. Waits under the mouse. */
export default function DeletedNotice({ tasks, onUndo, onDone }: Props) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (tasks.length === 0) {
      setHeld(false);
      return;
    }
    if (held) return;
    const t = setTimeout(onDone, UNDO_MS);
    return () => clearTimeout(t);
  }, [tasks, held, onDone]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-5 z-40 flex justify-center px-4">
      <Presence when={tasks.length > 0 && tasks} motion="pop" className="min-w-0">
        {(gone) => (
          <div
            role="status"
            onPointerEnter={() => setHeld(true)}
            onPointerLeave={() => setHeld(false)}
            className="float pointer-events-auto flex min-w-0 items-center gap-3 rounded-lg py-1.5 pl-3.5 pr-1.5 text-[13px]"
          >
            <span className="max-w-[320px] truncate">
              {gone.length === 1 ? `Deleted “${gone[0].title}”` : `Deleted ${gone.length} tasks`}
            </span>
            <button
              type="button"
              onClick={onUndo}
              className="shrink-0 rounded-md px-2.5 py-1 font-medium hover:bg-neutral-900/[0.06] dark:hover:bg-white/10"
            >
              Undo
            </button>
          </div>
        )}
      </Presence>
    </div>
  );
}
