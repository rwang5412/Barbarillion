import { setWorld, useWorld, WORLD_IDS, WORLDS } from "../worlds";

/** Beach or Campus. Changes the look only; the run is the same in both. */
export function WorldSwitch({ name }: { name: string }) {
  const world = useWorld();
  return (
    <fieldset className="switch">
      <legend className="sr-only">Choose a look</legend>
      {WORLD_IDS.map((id) => (
        <label key={id} className="switch__option">
          <input type="radio" name={name} value={id} checked={world === id} onChange={() => setWorld(id)} />
          <span>{WORLDS[id].name}</span>
        </label>
      ))}
    </fieldset>
  );
}
