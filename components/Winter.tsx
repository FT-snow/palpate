import { useState } from "react";
import { SOURCES } from "@/lib/options";
import { temperatureHere, WINTER_FACTS, winterPlan } from "@/lib/winter";
import type { Tab } from "./Clinic";

type Props = { temperature: number; onTemperature: (t: number) => void; facts: Set<string>; onFact: (fact: string) => void; tab: Tab; onTab: (tab: Tab) => void };

export const degrees = (t: number) => `${t < 0 ? "−" : ""}${Math.abs(t)} °C`;

/** A plan for going out in the cold during cancer treatment. */
export function Winter({ temperature, onTemperature, facts, onFact, tab, onTab }: Props) {
  const [weather, setWeather] = useState<"idle" | "asking" | "failed">("idle");
  const plan = winterPlan(temperature, facts);
  const sources = [...new Set([...plan.urgent, ...plan.parts.flatMap((p) => p.items)].map((i) => i.from))];
  const mark = (from: (typeof sources)[number]) => <sup>{sources.indexOf(from) + 1}</sup>;

  const askWeather = async () => {
    setWeather("asking");
    try {
      onTemperature(Math.max(-30, Math.min(20, await temperatureHere())));
      setWeather("idle");
    } catch {
      setWeather("failed");
    }
  };

  const urgent = plan.urgent.map((i) => (
    <div className="urgent" role="alert" key={i.title}>
      <b>{i.title}</b> {tab === "options" && mark(i.from)}
      <p>{i.text}</p>
    </div>
  ));

  return (
    <>
      <div className="segments two tabs" role="group" aria-label="Show">
        <button aria-pressed={tab === "finding"} onClick={() => onTab("finding")}>
          Today
        </button>
        <button aria-pressed={tab === "options"} onClick={() => onTab("options")}>
          My plan
        </button>
      </div>
      {tab === "finding" ? (
        <>
          <h2>Going out in the cold</h2>
          <label className="amount">
            <span>
              Outside it is <b>{degrees(temperature)}</b>
            </span>
            <input type="range" min={-30} max={20} value={temperature} onChange={(e) => onTemperature(+e.target.value)} />
          </label>
          <button className="button wide" onClick={askWeather} disabled={weather === "asking"}>
            {weather === "asking" ? "Checking the weather" : "Use the weather here"}
          </button>
          <p className="quiet small">{weather === "failed" ? "Couldn't get the weather. Set it with the slider." : (
              <>
                Sends your rough location to <a href="https://open-meteo.com">Open-Meteo</a>.
              </>
            )}</p>
          <h3>What applies to you?</h3>
          <div className="facts">
            {WINTER_FACTS.map(([id, label]) => (
              <label key={id}>
                <input type="checkbox" checked={facts.has(id)} onChange={() => onFact(id)} />
                {label}
              </label>
            ))}
          </div>
          {urgent}
        </>
      ) : (
        <div className="plan">
          <h2>My winter plan</h2>
          <p className="latin">{degrees(temperature)} outside</p>
          {urgent}
          {plan.parts.map((p) => (
            <section key={p.when}>
              <h3>{p.when}</h3>
              <ul className="options">
                {p.items.map((i) => (
                  <li key={i.title}>
                    <b>{i.title}</b> {mark(i.from)}
                    <p>{i.text}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <button className="button wide" onClick={() => window.print()}>
            Print my plan
          </button>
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
          <p className="quiet small">General advice, not a prescription. Your own cancer team&apos;s advice comes first. Drafted with AI help and not yet reviewed by a clinician.</p>
        </div>
      )}
    </>
  );
}
