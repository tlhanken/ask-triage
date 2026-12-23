import { useState } from "react";
import { formatUnits, type Sprint } from "../domain/schema";

/** Release settings: when it freezes, when it ships, and what it can hold. */

interface Props {
  sprint: Sprint;
  /** The capacity a release has when it sets none of its own. */
  defaultCapacity: number;
  onSave: (patch: { freeze: string | null; release: string | null; capacity: number | null }) => void;
  onDelete: () => void;
  onCancel: () => void;
}

export default function SprintForm({ sprint, defaultCapacity, onSave, onDelete, onCancel }: Props) {
  const [freeze, setFreeze] = useState(sprint.freeze ?? "");
  const [release, setRelease] = useState(sprint.release ?? "");
  // Blank means "use the default", so changing the default in Settings still reaches it.
  const [capacity, setCapacity] = useState(sprint.capacity === null ? "" : String(sprint.capacity));

  const clash = !!freeze && !!release && freeze > release;
  const cap = capacity.trim() === "" ? null : Number(capacity);
  const badCap = cap !== null && !(Number.isFinite(cap) && cap > 0);

  return (
    <div className="modal" role="dialog" aria-label={`Edit ${sprint.name}`}>
      <div className="sheet" style={{ width: "min(560px, 100%)" }}>
        <div className="sheet-head">
          <h2>{sprint.name}</h2>
          <button className="dim" onClick={onCancel}>close ✕</button>
        </div>

        <div className="form">
          <label>Feature freeze
            <input type="date" value={freeze} onChange={(e) => setFreeze(e.target.value)} />
          </label>
          <label>Release date
            <input type="date" value={release} onChange={(e) => setRelease(e.target.value)} />
          </label>
          <div className="wide small dim">
            {clash
              ? "Freeze is after the release date — freeze should come first."
              : "After the freeze date, adding work here is allowed but reported as scope after freeze."}
          </div>
          <label>Capacity (FTE-sprints)
            <input type="number" min={0} step="any" inputMode="decimal" value={capacity}
                   placeholder={`${formatUnits(defaultCapacity)} (default)`} aria-invalid={badCap || undefined}
                   onChange={(e) => setCapacity(e.target.value)} />
            {badCap && <span className="small tag Decline">FTE-sprints, more than 0 — or blank for the default</span>}
          </label>
          <div className="small dim" style={{ alignSelf: "end" }}>
            Blank uses the default of {formatUnits(defaultCapacity)}, set in Settings. Set a number when this
            release has more or fewer people on it.
          </div>
        </div>

        <div className="sheet-foot">
          <button className="danger" onClick={onDelete}>Delete release</button>
          <div className="spacer" />
          <button onClick={onCancel}>Cancel</button>
          <button className="pick" disabled={clash || badCap}
                  onClick={() => onSave({ freeze: freeze || null, release: release || null, capacity: cap })}>
            Save release
          </button>
        </div>
      </div>
    </div>
  );
}
