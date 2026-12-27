import { areaLost, FACTS, grade, SOURCES, sourcesOf, heartAdvice, scanAdvice, type Advice, type Item } from "@/lib/options";
import { gapText, nearest, partOf, SITE_IDS, SITES, type Block, type Chart } from "@/lib/scan";

export type Tab = "finding" | "options";
type Props = {
  chart: Chart | null;
  /** Which finding is being looked at. */
  index: number;
  onIndex: (index: number) => void;
  block: Block;
  onBlock: (block: Block) => void;
  facts: Set<string>;
  onFact: (fact: string) => void;
  tab: Tab;
  onTab: (tab: Tab) => void;
  close: boolean;
  onClose: () => void;
  through: boolean;
  onThrough: () => void;
};

function Options({ advice, footnote }: { advice: Advice; footnote: string }) {
  const sources = sourcesOf(advice);
  const list = (items: Item[]) => (
    <ul className="options">
      {items.map((i) => (
        <li key={i.title}>
          <b>{i.title}</b> <sup>{sources.indexOf(i.from) + 1}</sup>
          <p>{i.text}</p>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {advice.urgent && (
        <div className="urgent" role="alert">
          <b>{advice.urgent.title}</b> <sup>{sources.indexOf(advice.urgent.from) + 1}</sup>
          <p>{advice.urgent.text}</p>
        </div>
      )}
      <h3>Next steps to weigh</h3>
      {list(advice.next)}
      {advice.later.map((l) => (
        <details key={l.when}>
          <summary>{l.when}</summary>
          {list(l.items)}
        </details>
      ))}
      <h3>Sources</h3>
      <ol className="sources">
        {sources.map((s) => (
          <li key={s}>
            <a href={SOURCES[s][1]} target="_blank" rel="noreferrer">
              {SOURCES[s][0]}
            </a>
          </li>
        ))}
      </ol>
      <p className="quiet small">{footnote}</p>
    </>
  );
}

export function Clinic({ chart, index, onIndex, block, onBlock, facts, onFact, tab, onTab, close, onClose, through, onThrough }: Props) {
  const finding = chart?.findings[index];
  const kind = chart?.kind ?? "heart";
  const site = SITES[block.site];
  const near = finding && nearest(finding);
  const advice = finding ? scanAdvice(chart.kind, finding, chart.findings, facts) : chart ? null : heartAdvice(block, facts);
  const buttons = (
    <div className="pair">
      <button className="button" aria-pressed={close} onClick={onClose}>
        Close-up
      </button>
      <button className="button" aria-pressed={through} onClick={onThrough}>
        X-ray
      </button>
    </div>
  );
  return (
    <>
      <div className="segments two tabs" role="group" aria-label="Show">
        <button aria-pressed={tab === "finding"} onClick={() => onTab("finding")}>
          {chart ? "Finding" : "Blockage"}
        </button>
        <button aria-pressed={tab === "options"} onClick={() => onTab("options")}>
          Options
        </button>
      </div>

      {chart && !finding ? (
        <>
          <h2>Nothing outlined</h2>
          <p>That is not an all-clear. The AI can miss disease, so the scan still needs a radiologist.</p>
        </>
      ) : tab === "options" && advice ? (
        <>
          <h3>What do you know about the patient?</h3>
          <div className="facts">
            {FACTS[kind].map(([id, label]) => (
              <label key={id}>
                <input type="checkbox" checked={facts.has(id)} onChange={() => onFact(id)} />
                {label}
              </label>
            ))}
          </div>
          <Options
            advice={advice}
            footnote="These are options from published guidance for a doctor to weigh, not a prescription. Drafted with AI help and not yet reviewed by a clinician."
          />
        </>
      ) : chart && finding ? (
        <>
          {chart.findings.length > 1 && (
            <div className="segments" role="group" aria-label="Finding" style={{ gridTemplateColumns: `repeat(${Math.min(chart.findings.length, 6)}, 1fr)` }}>
              {chart.findings.map((f, i) => (
                <button key={f.id} aria-pressed={i === index} onClick={() => onIndex(i)} aria-label={`Finding ${i + 1}`}>
                  {i + 1}
                </button>
              ))}
            </div>
          )}
          <h2>Possible finding {index + 1}</h2>
          <p className="latin">{partOf(chart, finding.in)?.name}</p>
          <dl className="facts-read">
            <div>
              <dt>Size</dt>
              <dd>
                {finding.long} × {finding.short} mm
              </dd>
            </div>
            <div>
              <dt>Volume</dt>
              <dd>{finding.ml} ml</dd>
            </div>
            {near && (
              <div>
                <dt>{partOf(chart, near.id)?.name}</dt>
                <dd>{gapText(near.mm)}</dd>
              </div>
            )}
            {finding.expert && (
              <div>
                <dt>Expert&apos;s size</dt>
                <dd>
                  {finding.expert.long} × {finding.expert.short} mm
                </dd>
              </div>
            )}
          </dl>
          <p>
            {finding.expert
              ? "An expert marked the same spot as a tumour. Compare the two outlines on the CT before trusting a size."
              : finding.expert === null
                ? "The expert who marked this scan did not mark this spot. It may be a false alarm."
                : "Nobody has checked this outline. A radiologist needs to confirm it."}
          </p>
          {buttons}
        </>
      ) : (
        <>
          <h2>{site.name}</h2>
          <p className="latin">{grade(block)}</p>
          <div className="segments sites" role="group" aria-label="Where it is narrowed">
            {SITE_IDS.map((id) => (
              <button key={id} aria-pressed={id === block.site} onClick={() => onBlock({ ...block, site: id })}>
                {SITES[id].short}
              </button>
            ))}
          </div>
          <label className="amount">
            <span>
              Narrowed by <b>{block.percent}%</b>
            </span>
            <input type="range" min={0} max={99} value={block.percent} onChange={(e) => onBlock({ ...block, percent: +e.target.value })} />
          </label>
          {buttons}
          <p>
            {site.feeds} Losing {block.percent}% of the width takes away {areaLost(block.percent)}% of the opening.
          </p>
          <p className="quiet">You enter this from the angiogram report. It is not read from a scan.</p>
        </>
      )}
    </>
  );
}
