// DEV FIXTURES ONLY. Not game content.
//
// Real content lives in `content/` and reaches the game only through the
// loader (rule 7). These short lists and made-up seed counts exist so the
// screens can be exercised before the API exists. This file is imported only
// by the Vite dev-server plugin, never by anything under `src/`.

export interface MockAnswer {
  canonical: string;
  seed: number;
  aliases?: string[];
}

export interface MockPrompt {
  id: string;
  text: string;
  answers: MockAnswer[];
}

export const MOCK_PROMPTS: MockPrompt[] = [
  {
    id: "mock-res-hall",
    text: "Name a UCSB residence hall",
    answers: [
      { canonical: "Anacapa", seed: 220 },
      { canonical: "Santa Cruz", seed: 200 },
      { canonical: "San Nicolas", seed: 170, aliases: ["san nic"] },
      { canonical: "Santa Rosa", seed: 150 },
      { canonical: "Manzanita Village", seed: 110, aliases: ["manzanita", "manzi"] },
      { canonical: "San Miguel", seed: 80 },
      { canonical: "Santa Catalina", seed: 45, aliases: ["ftown", "francisco torres"] },
      { canonical: "San Rafael", seed: 21 },
      { canonical: "Tropicana Gardens", seed: 4, aliases: ["trop", "tropicana"] },
    ],
  },
  {
    id: "mock-iv-street",
    text: "Name a street in Isla Vista",
    answers: [
      { canonical: "Del Playa", seed: 330, aliases: ["dp", "del playa drive"] },
      { canonical: "Sabado Tarde", seed: 170, aliases: ["sabado"] },
      { canonical: "Trigo", seed: 130 },
      { canonical: "Pardall", seed: 120 },
      { canonical: "El Colegio", seed: 80 },
      { canonical: "Embarcadero del Mar", seed: 60 },
      { canonical: "Embarcadero del Norte", seed: 40 },
      { canonical: "Camino Pescadero", seed: 30 },
      { canonical: "Sueno", seed: 18 },
      { canonical: "Camino del Sur", seed: 12 },
      { canonical: "Picasso", seed: 6 },
      { canonical: "Abrego", seed: 3 },
      { canonical: "El Nido", seed: 1 },
    ],
  },
  {
    id: "mock-campus-building",
    text: "Name a building on the UCSB campus",
    answers: [
      { canonical: "Davidson Library", seed: 240, aliases: ["library", "davidson"] },
      { canonical: "Storke Tower", seed: 200, aliases: ["storke"] },
      { canonical: "University Center", seed: 160, aliases: ["ucen"] },
      { canonical: "Campbell Hall", seed: 120, aliases: ["campbell"] },
      { canonical: "Phelps Hall", seed: 80, aliases: ["phelps"] },
      { canonical: "Broida Hall", seed: 60, aliases: ["broida"] },
      { canonical: "Girvetz Hall", seed: 45, aliases: ["girvetz"] },
      { canonical: "Buchanan Hall", seed: 35, aliases: ["buchanan"] },
      { canonical: "HSSB", seed: 30, aliases: ["humanities and social sciences building"] },
      { canonical: "Ellison Hall", seed: 15, aliases: ["ellison"] },
      { canonical: "Elings Hall", seed: 9, aliases: ["elings"] },
      { canonical: "Kerr Hall", seed: 4, aliases: ["kerr"] },
      { canonical: "Harold Frank Hall", seed: 2, aliases: ["harold frank"] },
    ],
  },
  {
    id: "mock-beach",
    text: "Name a beach in Santa Barbara County",
    answers: [
      { canonical: "Campus Point", seed: 230 },
      { canonical: "Goleta Beach", seed: 190, aliases: ["goleta"] },
      { canonical: "Sands Beach", seed: 150, aliases: ["sands"] },
      { canonical: "Devereux", seed: 110, aliases: ["devereux beach", "dev"] },
      { canonical: "East Beach", seed: 90 },
      { canonical: "Leadbetter Beach", seed: 70, aliases: ["leadbetter"] },
      { canonical: "Hendry's Beach", seed: 60, aliases: ["hendrys", "arroyo burro"] },
      { canonical: "Butterfly Beach", seed: 40, aliases: ["butterfly"] },
      { canonical: "Refugio", seed: 30, aliases: ["refugio state beach"] },
      { canonical: "El Capitan", seed: 15, aliases: ["el cap"] },
      { canonical: "Rincon", seed: 9 },
      { canonical: "Jalama", seed: 4, aliases: ["jalama beach"] },
      { canonical: "Gaviota", seed: 2 },
    ],
  },
  {
    id: "mock-dining",
    text: "Name a UCSB dining commons",
    answers: [
      { canonical: "De La Guerra", seed: 400, aliases: ["dlg"] },
      { canonical: "Carrillo", seed: 300 },
      { canonical: "Ortega", seed: 200 },
      { canonical: "Portola", seed: 100 },
    ],
  },
  {
    id: "mock-channel-island",
    text: "Name one of California's Channel Islands",
    answers: [
      { canonical: "Santa Cruz Island", seed: 300, aliases: ["santa cruz"] },
      { canonical: "Santa Catalina Island", seed: 250, aliases: ["catalina", "santa catalina"] },
      { canonical: "Anacapa Island", seed: 180, aliases: ["anacapa"] },
      { canonical: "Santa Rosa Island", seed: 120, aliases: ["santa rosa"] },
      { canonical: "San Miguel Island", seed: 80, aliases: ["san miguel"] },
      { canonical: "San Nicolas Island", seed: 40, aliases: ["san nicolas"] },
      { canonical: "Santa Barbara Island", seed: 26, aliases: ["santa barbara"] },
      { canonical: "San Clemente Island", seed: 4, aliases: ["san clemente"] },
    ],
  },
  {
    id: "mock-sb-town",
    text: "Name a city or town in Santa Barbara County",
    answers: [
      { canonical: "Santa Barbara", seed: 280, aliases: ["sb"] },
      { canonical: "Goleta", seed: 230 },
      { canonical: "Isla Vista", seed: 160, aliases: ["iv"] },
      { canonical: "Montecito", seed: 90 },
      { canonical: "Solvang", seed: 70 },
      { canonical: "Carpinteria", seed: 60, aliases: ["carp"] },
      { canonical: "Santa Maria", seed: 45 },
      { canonical: "Lompoc", seed: 30 },
      { canonical: "Buellton", seed: 15 },
      { canonical: "Summerland", seed: 9 },
      { canonical: "Los Olivos", seed: 6 },
      { canonical: "Santa Ynez", seed: 3 },
      { canonical: "Guadalupe", seed: 2 },
    ],
  },
];
