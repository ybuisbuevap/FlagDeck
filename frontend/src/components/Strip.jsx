// The rollout bar: filled up to the percentage, grey when the flag is switched off.
export function Strip({ percent, active }) {
  return (
    <div className="strip" aria-hidden="true">
      <i className={active ? "" : "off"} style={{ width: `${percent}%` }} />
    </div>
  );
}
