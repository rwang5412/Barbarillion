import { useRef, useSyncExternalStore } from "react";
import { type SettingKey, settings } from "../settings";
import { sound } from "../sound";
import { useMuted } from "../useSound";
import { useWorld, world, WORLDS, type WorldKey } from "../world";

function useSetting(name: SettingKey): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(settings.subscribe, () => settings.get(name), () => true);
  return [value, (next) => settings.set(name, next)];
}

function Switch({ id, on, onChange, title, children }: { id: string; on: boolean; onChange: (next: boolean) => void; title: string; children: React.ReactNode }) {
  return (
    <div className="setting">
      <div>
        <p id={`${id}-name`} className="setting__name">
          {title}
        </p>
        <p id={`${id}-note`} className="setting__note">
          {children}
        </p>
      </div>
      <button type="button" role="switch" className="switch" aria-checked={on} aria-labelledby={`${id}-name`} aria-describedby={`${id}-note`} onClick={() => onChange(!on)}>
        <span aria-hidden="true">{on ? "On" : "Off"}</span>
      </button>
    </div>
  );
}

/** The settings chip and its box. Every choice is kept in this browser only. */
export function Settings() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [muted, setMuted] = useMuted();
  const [spelling, setSpelling] = useSetting("spelling");
  const [shareLink, setShareLink] = useSetting("shareLink");
  const w = useWorld();

  return (
    <>
      <button type="button" className="chip chip--icon" aria-label="Settings" title="Settings" onClick={() => dialog.current?.showModal()}>
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
          <path d="M3 6h7M14 6h3M3 14h3M10 14h7" />
          <rect x="10.500" y="4" width="3" height="4" fill="currentColor" stroke="none" />
          <rect x="6.500" y="12" width="3" height="4" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <dialog ref={dialog} className="sheet" aria-labelledby="settings-title">
        <h2 id="settings-title">Settings</h2>
        <Switch
          id="set-sound"
          title="Sound"
          on={!muted}
          onChange={(on) => {
            setMuted(!on);
            if (on) sound.play("copy"); // turning sound on confirms itself
          }}
        >
          {w.words.sound}
        </Switch>
        <Switch id="set-spelling" title="Spelling fixes" on={spelling} onChange={setSpelling}>
          A near miss in spelling still counts as the answer you meant. Turn off to be held to the exact spelling.
        </Switch>
        <Switch id="set-link" title="Share link" on={shareLink} onChange={setShareLink}>
          Put the game&rsquo;s link under your result when you share it.
        </Switch>
        <div className="setting" role="radiogroup" aria-labelledby="set-scene-name">
          <div>
            <p id="set-scene-name" className="setting__name">Scene</p>
            <p className="setting__note">Same game, same score. Only the journey changes.</p>
          </div>
          <div className="pick">
            {(Object.keys(WORLDS) as WorldKey[]).map((key) => (
              <label key={key} className="pick__item">
                <input type="radio" name="world" checked={w.key === key} onChange={() => world.set(key)} />
                <span>{WORLDS[key].label}</span>
              </label>
            ))}
          </div>
        </div>
        <form method="dialog" className="sheet__actions">
          <button className="btn" autoFocus>
            Done
          </button>
        </form>
      </dialog>
    </>
  );
}
