import type { Chart } from "@/lib/scan";

export type Outlines = { ai: boolean; expert: boolean };
type Props = { chart: Chart; at: number; onMove: (slice: number) => void; show: Outlines; onShow: (show: Outlines) => void; matching: boolean; onMatch: () => void };

/** The CT itself: one axial slice at a time, with the outlines the model was built from. */
export function Slices({ chart, at, onMove, show, onShow, matching, onMatch }: Props) {
  const { columns, heights, lines } = chart.slices;
  const rows = Math.ceil(heights.length / columns);
  const move = (to: number) => onMove(Math.max(0, Math.min(heights.length - 1, to)));
  const share = (n: number, of: number) => (of > 1 ? `${(n / (of - 1)) * 100}%` : "0%");
  return (
    <div className="slices">
      <p className="caption">
        CT slice {at + 1} of {heights.length}
      </p>
      <div className="film" onWheel={(e) => move(at + Math.sign(e.deltaY))}>
        <div
          role="img"
          aria-label={`CT slice ${at + 1}, seen from the feet`}
          style={{
            backgroundImage: `url(${chart.base}/${chart.id}.webp)`,
            backgroundSize: `${columns * 100}% ${rows * 100}%`,
            backgroundPosition: `${share(at % columns, columns)} ${share(Math.floor(at / columns), rows)}`,
          }}
        >
          <svg viewBox="0 0 1 1" aria-hidden="true">
            {(["expert", "ai"] as const).map(
              (who) => show[who] && lines[who]?.[at]?.map((line, i) => <polygon key={who + i} className={who} points={line.map((p) => p.join()).join(" ")} />),
            )}
          </svg>
          <span>R</span>
          <span>L</span>
        </div>
      </div>
      <div className="reel">
        <input type="range" aria-label="CT slice" min={0} max={heights.length - 1} value={at} onChange={(e) => move(+e.target.value)} />
        <div className={lines.expert ? "segments" : "segments two"} role="group" aria-label="Outlines">
          <button aria-pressed={show.ai} onClick={() => onShow({ ...show, ai: !show.ai })}>
            <i className="ai" />
            AI
          </button>
          {lines.expert && (
            <button aria-pressed={show.expert} onClick={() => onShow({ ...show, expert: !show.expert })}>
              <i className="expert" />
              Expert
            </button>
          )}
          <button aria-pressed={matching} onClick={onMatch}>
            Cut model
          </button>
        </div>
      </div>
    </div>
  );
}
