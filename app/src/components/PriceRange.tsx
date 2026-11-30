interface Props {
  lower: number;
  upper: number;
  current: number;
}

export function PriceRange({
  lower,
  upper,
  current,
}: Props) {
  if (
    ![lower, upper, current].every(Number.isFinite) ||
    upper <= lower
  ) {
    return <p className="muted">Range unavailable</p>;
  }

  const inRange = current >= lower && current < upper;

  const percent = Math.max(
    0,
    Math.min(100, ((current - lower) / (upper - lower)) * 100)
  );

  return (
    <div className="range-card">
      <p className="eyebrow">POSITION RANGE</p>

      <div className="range-values">
        <div>
          <span>Lower price</span>
          <strong>{lower.toFixed(6)}</strong>
        </div>

        <div>
          <span>Upper price</span>
          <strong>{upper.toFixed(6)}</strong>
        </div>
      </div>

      <div className="range-track">
        <div
          className="range-marker"
          style={{ left: `${percent}%` }}
        />
      </div>

      <div className="range-caption">
        <span>Current: {current.toFixed(6)}</span>

        <span className={inRange ? "success-text" : "warn"}>
          {inRange ? "In range" : "Out of range"}
        </span>
      </div>
    </div>
  );
}