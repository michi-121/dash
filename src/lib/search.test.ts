import { describe, expect, it } from "vitest";
import { keepSameTasks, matches } from "./search";
import type { Task } from "./types";

const task = (id: number, title: string, notes = ""): Task => ({
  id, title, notes, dueDate: null, completed: false, important: false, folderId: null,
  attachments: [{ id: "a", name: "Offerte.pdf", size: 1 }], createdAt: "", updatedAt: "",
});

describe("matches", () => {
  it("finds words in any order, in the title, notes and file names", () => {
    const t = task(1, "Über Mittag anrufen", "Nummer 044");
    expect(matches(t, "anrufen über")).toBe(true);
    expect(matches(t, "044 OFFERTE")).toBe(true);
    expect(matches(t, "anrufen abend")).toBe(false);
    expect(matches(t, "")).toBe(true);
  });
});

describe("keepSameTasks", () => {
  it("keeps the objects that did not change", () => {
    const prev = [task(1, "a"), task(2, "b")];
    expect(keepSameTasks(prev, [task(1, "a"), task(2, "b")])).toBe(prev);
    const next = keepSameTasks(prev, [task(2, "b"), task(1, "changed")]);
    expect(next[0]).toBe(prev[1]);
    expect(next[1].title).toBe("changed");
  });
});
