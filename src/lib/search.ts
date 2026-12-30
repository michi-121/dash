import type { Task } from "./types";

/** Whether every word typed is somewhere in the task's title, notes or files. */
export function matches(task: Task, query: string): boolean {
  const text = [task.title, task.notes, ...task.attachments.map((a) => a.name)]
    .join("\n")
    .toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/**
 * `next`, but with the objects of `prev` for tasks that are the same, and
 * `prev` itself when nothing changed: only rows that differ are drawn again.
 */
export function keepSameTasks(prev: Task[], next: Task[]): Task[] {
  const known = new Map(prev.map((t) => [t.id, t]));
  const merged = next.map((t) => {
    const was = known.get(t.id);
    return was && JSON.stringify(was) === JSON.stringify(t) ? was : t;
  });
  return merged.length === prev.length && merged.every((t, i) => t === prev[i]) ? prev : merged;
}
