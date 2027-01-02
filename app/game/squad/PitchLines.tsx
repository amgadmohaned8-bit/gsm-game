/** where a point of the flat pitch lands on the drawn one: the far end is narrower */
const at = (x: number, y: number) => {
  const inset = 11 * (1 - y);
  return `${(inset + x * (100 - 2 * inset)).toFixed(2)},${(y * 100).toFixed(2)}`;
};
const quad = (x0: number, y0: number, x1: number, y1: number) => `${at(x0, y0)} ${at(x1, y0)} ${at(x1, y1)} ${at(x0, y1)}`;

/** The grass and its markings, seen from behind the near goal. */
export default function PitchLines() {
  return (
    <svg className="tsh-grass" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => <polygon key={i} points={quad(0, i / 8, 1, (i + 1) / 8)} fill={i % 2 ? "#11633f" : "#0e5636"} />)}
      <g fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="2">
        <polygon vectorEffect="non-scaling-stroke" points={quad(0.02, 0.012, 0.98, 0.988)} />
        <polyline vectorEffect="non-scaling-stroke" points={`${at(0.02, 0.5)} ${at(0.98, 0.5)}`} />
        <ellipse vectorEffect="non-scaling-stroke" cx="50" cy="50" rx="9" ry="10" />
        <polygon vectorEffect="non-scaling-stroke" points={quad(0.3, 0.012, 0.7, 0.15)} />
        <polygon vectorEffect="non-scaling-stroke" points={quad(0.3, 0.85, 0.7, 0.988)} />
      </g>
    </svg>
  );
}
