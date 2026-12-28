import type { Item, SourceId } from "./options";

/** Winter advice for someone having cancer treatment. Fixed rules written from the sources in options.ts. */
export const WINTER_FACTS: [id: string, label: string][] = [
  ["oxaliplatin", "Oxaliplatin in the last 14 days"],
  ["numb", "Numb hands or feet"],
  ["infection", "Having chemotherapy now"],
  ["anaemia", "Low red cells, or very tired"],
  ["platelets", "Low platelets"],
  ["fever", "Temperature of 38 °C or more"],
  ["throat", "Trouble breathing or swallowing"],
];

export type Plan = { urgent: Item[]; parts: { when: string; items: Item[] }[] };

const item = (title: string, text: string, from: SourceId): Item => ({ title, text, from });

export function winterPlan(temperature: number, facts: Set<string>): Plan {
  const has = (f: string) => facts.has(f);
  const urgent: Item[] = [];
  if (has("throat")) urgent.push(item("Struggling to breathe? Call an ambulance", "Cold can set off throat spasm after oxaliplatin, but trouble breathing can also be a serious reaction. Don't wait to find out.", "macmillan"));
  if (has("fever")) urgent.push(item("Call your cancer team now", "A fever of 38 °C or more during chemotherapy is a medical emergency, even if you feel well.", "fever"));

  const before = [item("Dress in warm layers", "Add a hat over your ears, heavy gloves or mittens, and warm, dry socks.", "rochester")];
  if (has("oxaliplatin")) before.unshift(item("Cover your nose and mouth", "Cold air can bring on tingling or tightness in the throat. A scarf helps keep it out.", "macmillan"));
  else before.push(item("Wrap a scarf over your nose and mouth", "It helps you avoid breathing problems in cold air.", "rochester"));
  if (has("infection")) before.push(item("Ask about the flu shot", "The shot, not the nasal spray. Ask the people you live with to have it too.", "flu"));

  const out: Item[] = [];
  if (has("oxaliplatin")) out.push(item("Keep your gloves on", "Avoid bare metal, such as railings. Cold objects can set off tingling in the hands.", "nurses"));
  if (has("numb")) out.push(item("Check your fingers and toes", "Numb skin can't warn you that it is freezing, so frostbite is easier to miss.", "rochester"));
  if (has("numb") || has("platelets") || temperature <= 0)
    out.push(item(temperature <= 0 ? "Watch for ice" : "Take care not to fall", has("platelets") ? "With low platelets, a fall can cause serious bleeding. Wear shoes with grip." : "Wear shoes with grip. Numb feet make a fall more likely.", has("platelets") ? "rochester" : "northwestern"));
  if (has("anaemia")) out.push(item("Keep trips short", "Anaemia and tiredness make it easier to lose heat faster than your body can make it.", "northwestern"));
  if (!out.length) out.push(item("Go in as soon as you feel chilled", "Cancer treatment can make it easier to lose heat faster than your body can make it.", "northwestern"));

  const home: Item[] = [];
  if (has("oxaliplatin")) {
    home.push(item("Skip cold drinks and ice", "Room temperature or warm is safer for the first days after a dose.", "macmillan"));
    home.push(item("Wear gloves at the fridge", "Keep a pair beside it for the fridge and freezer.", "nurses"));
    home.push(item("Tell your team about any symptoms", "They may give the next dose more slowly to lower the risk.", "macmillan"));
  }
  if (has("infection") || !home.length) home.push(item("Take your temperature if you feel unwell", "Also if you feel warm, flushed or chilled. Call your team at 38 °C or more.", "fever"));
  return { urgent, parts: [{ when: "Before you go out", items: before }, { when: "While you're out", items: out }, { when: "At home", items: home }] };
}

/** Today's temperature near the user. The position is rounded to about 10 km before it is sent. */
export async function temperatureHere(): Promise<number> {
  const at = await new Promise<GeolocationPosition>((done, fail) => navigator.geolocation.getCurrentPosition(done, fail, { timeout: 15000 }));
  const { latitude, longitude } = at.coords;
  const reply = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(1)}&longitude=${longitude.toFixed(1)}&current=temperature_2m`);
  if (!reply.ok) throw new Error("No weather");
  return Math.round((await reply.json()).current.temperature_2m);
}
