// DEVELOPMENT SAMPLE CONTENT. Not game content.
//
// Writes seven general-knowledge prompts and a schedule into .dev-content/ so
// the API can be run and played before real UCSB content exists. Real content
// lives in content/, is checked against sources, and is never generated here.
//
//   pnpm dev:seed          (writes .dev-content/ and loads it)
import { mkdir, rm, writeFile } from "node:fs/promises";
import type { DraftFile } from "@barbarillion/db";
import { addDays, playDate } from "@barbarillion/rules";
import { parseArgs } from "./lib/args";
import { buildBank } from "./lib/bank";

type Entry = [text: string, ...aliases: string[]];

const STATES: Entry[] = `California:CA:Cali|Texas:TX|New York:NY|Florida:FL|Hawaii:HI|Alaska:AK|Washington:WA|Oregon:OR|Nevada:NV|Arizona:AZ|Colorado:CO|Illinois:IL|Massachusetts:MA:Mass|Georgia:GA|Michigan:MI|Ohio:OH|Pennsylvania:PA:Penn|New Jersey:NJ:Jersey|Virginia:VA|North Carolina:NC|Utah:UT|Tennessee:TN|Louisiana:LA|Minnesota:MN|Wisconsin:WI|Maine:ME|Montana:MT|Idaho:ID|New Mexico:NM|Kentucky:KY|Missouri:MO|Indiana:IN|Maryland:MD|South Carolina:SC|Alabama:AL|Oklahoma:OK|Kansas:KS|Iowa:IA|Connecticut:CT|Vermont:VT|Wyoming:WY|Mississippi:MS|Arkansas:AR|Nebraska:NE|New Hampshire:NH|West Virginia:WV|Rhode Island:RI|North Dakota:ND|South Dakota:SD|Delaware:DE`
  .split("|")
  .map((s) => s.split(":") as Entry);

const CAPITALS: Entry[] = `Sacramento|Austin|Boston|Honolulu|Denver|Atlanta|Phoenix|Nashville|Salt Lake City:SLC|Boise|Albany|Tallahassee|Olympia|Salem|Carson City|Santa Fe|Juneau|Columbus|Indianapolis|Oklahoma City:OKC|Little Rock|Baton Rouge|Raleigh|Richmond|Madison|Saint Paul:St Paul|Des Moines|Lansing|Springfield|Harrisburg|Trenton|Hartford|Providence|Montgomery|Jackson|Columbia|Annapolis|Dover|Charleston|Frankfort|Jefferson City|Topeka|Lincoln|Cheyenne|Helena|Bismarck|Pierre|Concord|Augusta|Montpelier`
  .split("|")
  .map((s) => s.split(":") as Entry);

const ELEMENTS: Entry[] = `Oxygen:O|Hydrogen:H|Carbon:C|Gold:Au|Iron:Fe|Helium:He|Nitrogen:N|Sodium:Na|Silver:Ag|Calcium:Ca|Copper:Cu|Neon:Ne|Lithium:Li|Chlorine:Cl|Potassium:K|Zinc:Zn|Aluminum:Al:Aluminium|Silicon:Si|Sulfur:S:Sulphur|Magnesium:Mg|Titanium:Ti|Uranium:U|Lead:Pb|Mercury:Hg|Tin:Sn|Nickel:Ni|Platinum:Pt|Fluorine:F|Phosphorus:P|Argon:Ar|Iodine:I|Cobalt:Co|Boron:B|Beryllium:Be|Chromium:Cr|Manganese:Mn|Arsenic:As|Krypton:Kr|Xenon:Xe|Radon:Rn|Plutonium:Pu|Tungsten:W|Barium:Ba|Bromine:Br|Selenium:Se|Scandium:Sc|Vanadium:V|Gallium:Ga|Germanium:Ge|Rubidium:Rb|Strontium:Sr|Yttrium:Y|Zirconium:Zr|Niobium:Nb|Molybdenum:Mo|Technetium:Tc|Ruthenium:Ru|Rhodium:Rh|Palladium:Pd|Cadmium:Cd`
  .split("|")
  .map((s) => s.split(":") as Entry);

const AFRICA: Entry[] = `Egypt|South Africa|Nigeria|Kenya|Morocco|Ethiopia|Ghana|Tanzania|Algeria|Madagascar|Uganda|Senegal|Tunisia|Libya|Sudan|Somalia|Zimbabwe|Rwanda|Angola|Cameroon|Mali|Zambia|Mozambique|Namibia|Botswana|Ivory Coast:Cote d'Ivoire|Democratic Republic of the Congo:DRC:DR Congo:Congo Kinshasa|Niger|Chad|Liberia|Sierra Leone|South Sudan|Malawi|Togo|Benin|Burkina Faso|Guinea|Gabon|Mauritania|Eritrea|Gambia|Lesotho|Mauritius|Seychelles|Djibouti|Burundi|Republic of the Congo:Congo:Congo Brazzaville|Central African Republic:CAR|Equatorial Guinea|Guinea-Bissau|Eswatini:Swaziland|Cabo Verde:Cape Verde|Comoros|Sao Tome and Principe:Sao Tome`
  .split("|")
  .map((s) => s.split(":") as Entry);

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty"];
const word = (n: number) => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`);
const NUMBERS: Entry[] = Array.from({ length: 60 }, (_, i) => [word(i + 1), String(i + 1)] as Entry);

const isPrime = (n: number) => n > 1 && Array.from({ length: Math.floor(Math.sqrt(n)) - 1 }, (_, i) => i + 2).every((d) => n % d);
const PRIMES: Entry[] = Array.from({ length: 250 }, (_, i) => i).filter(isPrime).map((n) => [String(n)] as Entry);
const SEVENS: Entry[] = Array.from({ length: 60 }, (_, i) => [String((i + 1) * 7)] as Entry);

const SAMPLES: { id: string; text: string; entries: Entry[] }[] = [
  { id: "sample-us-states", text: "SAMPLE: Name a US state", entries: STATES },
  { id: "sample-elements", text: "SAMPLE: Name a chemical element", entries: ELEMENTS },
  { id: "sample-state-capitals", text: "SAMPLE: Name a US state capital", entries: CAPITALS },
  { id: "sample-african-countries", text: "SAMPLE: Name a country in Africa", entries: AFRICA },
  { id: "sample-numbers", text: "SAMPLE: Name a whole number from 1 to 60", entries: NUMBERS },
  { id: "sample-primes", text: "SAMPLE: Name a prime number under 250", entries: PRIMES },
  { id: "sample-sevens", text: "SAMPLE: Name a multiple of 7 up to 420", entries: SEVENS },
];

/** Each list is in rough order of familiarity: 1, 3 and 6 answers fill bands 1 to 3, the last answer is band 5, the rest band 4. */
const bandFor = (index: number, count: number) => (index < 1 ? 1 : index < 4 ? 2 : index < 10 ? 3 : index < count - 1 ? 4 : 5);

export function samplePrompts() {
  return SAMPLES.map(({ id, text, entries }) => {
    const draft: DraftFile = {
      id,
      text,
      kind: "other",
      notes: "Development sample. Not game content.",
      answers: entries.map(([answer, ...aliases], i) => ({ text: answer, aliases, band: bandFor(i, entries.length) })),
    };
    return buildBank(draft, id);
  });
}

export function sampleSchedule(from: string, days: number): Record<string, string[]> {
  const ids = SAMPLES.map((s) => s.id);
  const schedule: Record<string, string[]> = {};
  // The same seven prompts every day, rotated so the order differs.
  for (let d = 0; d < days; d++) schedule[addDays(from, d)] = ids.map((_, i) => ids[(i + d) % ids.length]!);
  return schedule;
}

if (process.argv[1]?.endsWith("sample-content.ts")) {
  const { flags } = parseArgs(process.argv.slice(2));
  const dir = flags.dir ?? ".dev-content";
  const days = Number(flags.days ?? 30);
  await rm(dir, { recursive: true, force: true });
  await mkdir(`${dir}/prompts`, { recursive: true });
  for (const prompt of samplePrompts()) {
    await writeFile(`${dir}/prompts/${prompt.id}.json`, `${JSON.stringify(prompt, null, 2)}\n`);
  }
  // Start yesterday so a run can be tested across midnight.
  const from = addDays(playDate(new Date()), -1);
  await writeFile(`${dir}/schedule.json`, `${JSON.stringify(sampleSchedule(from, days + 1), null, 2)}\n`);
  console.log(`Wrote ${SAMPLES.length} sample prompts and ${days} days of schedule to ${dir}/.`);
}
