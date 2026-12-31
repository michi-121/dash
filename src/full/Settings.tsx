import { useEffect, useRef, useState } from "react";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import {
  acceleratorToKeys,
  DEFAULT_HOTKEY,
  eventToChord,
  resumeHotkey,
  setHotkey,
  suspendHotkey,
} from "../lib/shortcut";
import { Presence } from "../components/motion/Presence";
import { Block, Choice, NumberField, Row, Section, SettingsTabs } from "../components/SettingsKit";
import { Switch } from "../components/Switch";
import {
  copySharedTasks,
  hasSharedList,
  isLinked,
  sharingSupported,
  startSharing,
  stopSharing,
  type Copied,
} from "../lib/link";
import {
  backupNow,
  dataDir,
  getSettings,
  openDataDir,
  saveSettings,
  type Settings as Saved,
  type SettingsPatch,
} from "../lib/settings";
import { missedEntries, type ChangelogEntry } from "../lib/changelog";
import { ReleaseEntries, ReleaseHistory } from "./WhatsNew";
import {
  appVersion,
  checkUpdate,
  installLabel,
  installUpdate,
  openDownloadPage,
  setCheckUpdates,
} from "../lib/updates";

type Tab = "general" | "quick" | "sharing" | "data";

const tasks = (n: number) => `${n} task${n === 1 ? "" : "s"}`;

function copiedNote({ added, updated }: Copied): string {
  if (added + updated === 0) return "Your list already has every shared task.";
  const parts = [
    added > 0 && `Copied ${tasks(added)} to your list.`,
    updated > 0 && `Updated ${tasks(updated)}.`,
  ];
  return parts.filter(Boolean).join(" ");
}

export default function Settings() {
  const [tab, setTab] = useState<Tab>("general");
  /** Null until the saved settings arrive from Rust. */
  const [saved, setSaved] = useState<Saved | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [folder, setFolder] = useState("");
  const [backup, setBackup] = useState<{ busy: boolean; text: string }>({ busy: false, text: "" });
  // Empty until the saved settings arrive from Rust.
  const [hotkey, setHotkeyValue] = useState("");
  const [recording, setRecording] = useState(false);
  // Live preview of keys held while recording (modifiers, then the final key).
  const [preview, setPreview] = useState<string>("");
  const [status, setStatus] = useState<string | null>(null);
  const [autostart, setAutostart] = useState(false);
  // Account linking: whether this platform offers it, whether it's on, and a
  // line of feedback after the merge that runs on first link.
  const [sharing, setSharing] = useState(false);
  const [linked, setLinkedState] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  /** Turning sharing off first asks what happens to the shared tasks. */
  const [leaving, setLeaving] = useState(false);
  /** A shared list this account isn't using: its tasks can be copied over. */
  const [sharedList, setSharedList] = useState(false);
  const recorderRef = useRef<HTMLButtonElement>(null);
  // Tracks whether a recording is in progress so we can restore the previous
  // hotkey if the panel closes mid-record (but never after a real commit).
  const recordingRef = useRef(false);

  useEffect(() => {
    getSettings()
      .then((s) => {
        // A recording may already have committed a newer binding.
        setHotkeyValue((current) => current || s.hotkey);
        setSaved(s);
      })
      .catch((e) => console.error("Failed to load settings:", e));

    dataDir()
      .then(setFolder)
      .catch(() => setFolder(""));

    isEnabled()
      .then(setAutostart)
      .catch((e) => console.error("autostart isEnabled failed:", e));

    sharingSupported()
      .then(setSharing)
      .catch(() => setSharing(false));
    isLinked()
      .then(setLinkedState)
      .catch(() => setLinkedState(false));
    hasSharedList()
      .then(setSharedList)
      .catch(() => setSharedList(false));

    // Safety net: if Settings unmounts while still listening, give the old
    // hotkey back so the user is never left without a working shortcut.
    return () => {
      if (recordingRef.current) void resumeHotkey();
    };
  }, []);

  const flash = (msg: string) => {
    setStatus(msg);
    setTimeout(() => setStatus(null), 2200);
  };

  // Commit a new binding (re-registers the global shortcut as a side effect).
  const apply = async (accelerator: string) => {
    recordingRef.current = false;
    try {
      await setHotkey(accelerator);
      setHotkeyValue(accelerator);
      flash("Saved");
    } catch (err) {
      flash(`Couldn't bind: ${String(err)}`);
      void resumeHotkey();
    }
  };

  // Abort recording without changing the binding; restore the old shortcut.
  const cancelRecording = () => {
    recordingRef.current = false;
    setRecording(false);
    setPreview("");
    void resumeHotkey();
  };

  // While recording, intercept every keydown and translate it to an accelerator.
  useEffect(() => {
    if (!recording) return;

    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        cancelRecording();
        return;
      }

      const chord = eventToChord(e);
      setPreview(chord.accelerator);

      // Only commit once it's a real, modifier-backed shortcut.
      if (chord.complete && chord.hasModifier) {
        setRecording(false);
        setPreview("");
        void apply(chord.accelerator);
      }
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording]);

  const startRecording = async () => {
    setPreview("");
    // Free the OS-level shortcut first so we can capture ANY combo — including
    // the one that's currently bound — without the OS swallowing it.
    await suspendHotkey();
    recordingRef.current = true;
    setRecording(true);
    recorderRef.current?.focus();
  };

  // Copying a long list, or its files, can take a moment, so everything about
  // sharing stays disabled until it is done.
  const changeLink = async (action: () => Promise<string>, failed: string) => {
    setLinking(true);
    setLinkNote(null);
    try {
      setLinkNote(await action());
    } catch (err) {
      console.error(failed, err);
      setLinkNote(`${failed} ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLinking(false);
    }
  };

  const share = () =>
    changeLink(async () => {
      const copied = await startSharing();
      setLinkedState(true);
      setSharedList(true);
      return copied > 0
        ? `Shared. Copied ${tasks(copied)} across.`
        : "Shared. Nothing new to copy.";
    }, "Couldn't start sharing.");

  const unshare = (copy: boolean) =>
    changeLink(
      async () => {
        const copied = await stopSharing(copy);
        setLinkedState(false);
        setLeaving(false);
        return copied
          ? `Sharing is off. ${copiedNote(copied)}`
          : "Sharing is off. The shared tasks are still in the shared list.";
      },
      copy
        ? "Couldn't copy the tasks, so sharing is still on."
        : "Couldn't stop sharing.",
    );

  const copyShared = () =>
    changeLink(
      async () => copiedNote(await copySharedTasks()),
      "Couldn't copy all the tasks. You can try again.",
    );

  const toggleAutostart = async (next: boolean) => {
    try {
      if (next) await enable();
      else await disable();
      setAutostart(next);
    } catch (err) {
      console.error("autostart toggle failed:", err);
    }
  };

  const change = async (patch: SettingsPatch) => {
    setSaveError(null);
    try {
      setSaved(await saveSettings(patch));
    } catch (err) {
      setSaveError(`Couldn't save that: ${String(err)}`);
    }
  };

  const backUp = async () => {
    setBackup({ busy: true, text: "" });
    try {
      setBackup({ busy: false, text: `Backup written: ${await backupNow()}` });
    } catch (err) {
      setBackup({ busy: false, text: String(err) });
    }
  };

  const keys = acceleratorToKeys(
    recording ? preview || "…" : hotkey,
  );

  if (!saved) return null;

  const tabs: [Tab, string][] = [
    ["general", "General"],
    ["quick", "Quick add"],
    ...(sharing ? ([["sharing", "Sharing"]] as [Tab, string][]) : []),
    ["data", "Data"],
  ];

  return (
    <SettingsTabs tabs={tabs} tab={tab} onTab={setTab}>
      {saveError && (
        <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
          {saveError}
        </p>
      )}

      <Section tab="general" title="Look">
        <Row label="Theme" find="light dark mode colour appearance">
          <Choice
            label="Theme"
            value={saved.theme}
            onChange={(theme) => void change({ theme })}
            options={[
              ["system", "System"],
              ["light", "Light"],
              ["dark", "Dark"],
            ]}
          />
        </Row>
        <Row label="Animations" find="motion" hint="Off: everything appears at once.">
          <Switch
            label="Animations"
            on={saved.motion !== "off"}
            onChange={(on) => void change({ motion: on ? "full" : "off" })}
          />
        </Row>
      </Section>

      <Section tab="general" title="System">
        <Row
          label="Start with the computer"
          find="autostart launch login"
          hint="Starts hidden in the tray, ready for your hotkey."
        >
          <Switch label="Start with the computer" on={autostart} onChange={(next) => void toggleAutostart(next)} />
        </Row>
        <Updates />
      </Section>

      <Section tab="quick" title="Quick add">
        <Row
          label="Hotkey"
          find="shortcut keyboard global"
          hint={
            status ??
            (recording
              ? "Hold modifiers and a key. Esc cancels."
              : "Opens the panel from any app. Pressing it again closes it.")
          }
        >
          {hotkey && hotkey !== DEFAULT_HOTKEY && !recording && (
            <button type="button" className="set-btn" onClick={() => void apply(DEFAULT_HOTKEY)}>
              Default
            </button>
          )}
          <button
            ref={recorderRef}
            type="button"
            title="Click, then press the keys you want"
            onClick={() => (recording ? cancelRecording() : void startRecording())}
            onBlur={() => {
              if (recording) cancelRecording();
            }}
            className={`set-btn no-press${recording ? " accent-soft" : ""}`}
          >
            {recording && !preview ? "Press keys…" : keys.join(" + ")}
          </button>
        </Row>
        <Row
          label="Keep unsent text"
          find="draft"
          hint="Close the panel before adding the task and it is still there next time. Off: the panel opens empty."
        >
          <Switch
            label="Keep unsent text"
            on={saved.keepQuickDraft}
            onChange={(keepQuickDraft) => void change({ keepQuickDraft })}
          />
        </Row>
        <Row
          label="Stay on top of fullscreen apps"
          hint="Keeps the panel above games and fullscreen video, even when they pull themselves back in front."
        >
          <Switch
            label="Stay on top of fullscreen apps"
            on={saved.stayOnTopFullscreen}
            onChange={(stayOnTopFullscreen) => void change({ stayOnTopFullscreen })}
          />
        </Row>
      </Section>

      {sharing && (
        <Section tab="sharing" title="Sharing">
          <Row
            label="Share with other Windows accounts"
            find="account linking public folder"
            hint="Moves this account onto one shared task list in the PC's Public folder, and copies your current tasks into it. Turn it on in each Windows account you want to share with."
            below={
              <>
        <Presence when={linked && leaving} motion="fold">
          <div className="pt-3">
            <div
              role="group"
              aria-labelledby="leave-sharing"
              className="rounded-lg border border-neutral-900/10 p-3 dark:border-white/10"
            >
              <p id="leave-sharing">Take the shared tasks with you?</p>
              <p className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                Copying adds every shared task to your own list, finished
                ones too, with folders, notes and files. Without it you go
                back to your own list without the tasks added while
                sharing. Either way the shared list stays as it is.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={linking}
                  onClick={() => void unshare(true)}
                  className="accent accent-hover rounded-md px-2.5 py-1 text-[12px] font-medium disabled:opacity-60"
                >
                  {linking ? "Working…" : "Copy and stop sharing"}
                </button>
                <button
                  type="button"
                  disabled={linking}
                  onClick={() => void unshare(false)}
                  className="rounded-md px-2.5 py-1 text-[12px] text-neutral-600 hover:bg-neutral-100 disabled:opacity-60 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Stop without copying
                </button>
                <button
                  type="button"
                  disabled={linking}
                  onClick={() => setLeaving(false)}
                  className="rounded-md px-2.5 py-1 text-[12px] text-neutral-500 hover:bg-neutral-100 disabled:opacity-60 dark:text-neutral-400 dark:hover:bg-neutral-800"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </Presence>

                <p key={linkNote} role="status" className="set-hint fx-appear">
                  {linkNote ??
                    (linked
                      ? "Changes from the other account appear within a few seconds while both are signed in."
                      : "Your tasks stay private to this Windows account.")}
                </p>
              </>
            }
          >
            <Switch
              label="Share with other Windows accounts"
              on={linked}
              disabled={linking}
              onChange={(next) => {
                if (next) void share();
                else setLeaving((asking) => !asking);
              }}
            />
          </Row>
          {!linked && sharedList && (
            <Row
              label="Copy tasks from the shared list"
              hint="Adds its tasks to your own list. Nothing is deleted, and the shared list stays as it is."
            >
              <button type="button" className="set-btn" disabled={linking} onClick={() => void copyShared()}>
                {linking ? "Working…" : "Copy"}
              </button>
            </Row>
          )}
        </Section>
      )}

      <Section tab="data" title="Backups">
        <Row
          label="Daily backup"
          hint="A copy of your tasks, folders and notes once a day and before each new version. Attached files are not in it."
        >
          <Switch label="Daily backup" on={saved.autoBackup} onChange={(autoBackup) => void change({ autoBackup })} />
        </Row>
        <Row label="Backups to keep">
          <NumberField
            label="Backups to keep"
            value={saved.backupsKept}
            min={1}
            max={90}
            onChange={(backupsKept) => void change({ backupsKept })}
          />
        </Row>
        <Row label="Back up now" hint={backup.text || undefined}>
          <button type="button" className="set-btn" disabled={backup.busy} onClick={() => void backUp()}>
            {backup.busy ? "Saving…" : "Back up"}
          </button>
        </Row>
        <Row
          label="Data folder"
          find="open location files"
          hint={
            <>
              Your list is dash.db; the copies are in “backups”. To go back to one, quit Dash and put it in place of
              dash.db. <span className="set-path">{folder}</span>
            </>
          }
        >
          <button type="button" className="set-btn" onClick={() => void openDataDir().catch((e) => setSaveError(String(e)))}>
            Open
          </button>
        </Row>
      </Section>
    </SettingsTabs>
  );
}

/** Version, the daily update check switch, and a manual check. */
function Updates() {
  const [enabled, setEnabled] = useState(true);
  const [version, setVersion] = useState("");
  const [checking, setChecking] = useState(false);
  /** While an update downloads: percent, or -1 while the size is unknown. */
  const [installing, setInstalling] = useState<number | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [result, setResult] = useState<
    | { kind: "newer"; latest: string; notes: ChangelogEntry[] }
    | { kind: "current" }
    | { kind: "error"; message: string }
    | null
  >(null);

  useEffect(() => {
    appVersion()
      .then(setVersion)
      .catch(() => setVersion(""));
    getSettings()
      .then((s) => setEnabled(s.checkUpdates))
      .catch(() => {});
  }, []);

  const install = async () => {
    setInstalling(-1);
    setInstallError(null);
    try {
      // Restarts the app when it is done, so this only returns on a failure.
      await installUpdate(setInstalling);
    } catch (err) {
      setInstallError(`${String(err)} You can still get it from the download page.`);
      setInstalling(null);
    }
  };

  const checkNow = async () => {
    setChecking(true);
    setResult(null);
    setInstallError(null);
    try {
      const info = await checkUpdate();
      setResult(
        info.newer && info.latest
          ? { kind: "newer", latest: info.latest, notes: missedEntries(info.missed) }
          : { kind: "current" },
      );
    } catch (err) {
      setResult({ kind: "error", message: String(err) });
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <Row
        label="Check for updates"
        hint="Once a day, asks GitHub for the newest version and what is new since yours. Nothing about you or your tasks is sent, and nothing is downloaded until you press Install."
      >
        <Switch
          label="Check for updates"
          on={enabled}
          onChange={(next) => {
            setEnabled(next);
            setCheckUpdates(next).catch((err) => {
              console.error("Failed to save the update check switch:", err);
              setEnabled(!next);
            });
          }}
        />
      </Row>
      <Row
        label={version ? `Version ${version}` : "Version"}
        find="update install download"
        hint={
          installError ??
          (result?.kind === "newer"
            ? `Version ${result.latest} is available.`
            : result?.kind === "current"
              ? "You have the newest version."
              : result?.kind === "error"
                ? result.message
                : undefined)
        }
      >
        {result?.kind === "newer" ? (
          <>
            <button
              type="button"
              className="set-btn"
              title="The release page on GitHub, to download the installer yourself"
              onClick={() => void openDownloadPage()}
            >
              Download page
            </button>
            <button type="button" className="set-btn is-main" disabled={installing !== null} onClick={() => void install()}>
              {installLabel(result.latest, installing)}
            </button>
          </>
        ) : (
          <button type="button" className="set-btn" disabled={checking} onClick={() => void checkNow()}>
            {checking ? "Checking…" : "Check now"}
          </button>
        )}
      </Row>
      {result?.kind === "newer" && result.notes.length > 0 && (
        <Block find="what's new">
          <section aria-labelledby="update-notes-title" className="fx-appear text-[13px]">
            <h3
              id="update-notes-title"
              className="font-medium text-neutral-900 dark:text-neutral-100"
            >
              {result.notes.length > 1 && version
                ? `What's new since ${version}`
                : `What's new in ${result.latest}`}
            </h3>
            <div className="tidy-scroll mt-2 max-h-80 overflow-y-auto pr-1">
              <ReleaseEntries entries={result.notes} />
            </div>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              Install downloads it from GitHub, checks it is signed by Dash,
              installs it and restarts Dash. Your tasks stay.
            </p>
          </section>
        </Block>
      )}
      <Block find="release history changelog what's new older versions">
        <ReleaseHistory version={version ?? ""} />
      </Block>
    </>
  );
}
