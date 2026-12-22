// Asks the model to read a page and copy out the current members. The model
// reads; it does not recall. Every name it returns must appear on the page it
// was given, or the name is dropped (docs/PRD.md, Rules for people data).

import type { AiClient } from "@barbarillion/worker";
import { z } from "zod";
import type { Page } from "./fetch";

const MAX_PAGE_CHARS = 80_000;

export interface Member {
  name: string;
  role: string;
}

/** Lowercase, no accents, punctuation to spaces. Used to compare a name with page text. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** True when the name is written on the page, as "First Last" or "Last, First". */
export function appearsOn(name: string, foldedPage: string): boolean {
  const folded = fold(name);
  if (folded.length < 3 || !folded.includes(" ")) return false; // a full name, not a single word
  const page = ` ${foldedPage} `;
  if (page.includes(` ${folded} `)) return true;
  const parts = folded.split(" ");
  const reversed = `${parts.slice(1).join(" ")} ${parts[0]}`;
  const lastFirst = `${parts[parts.length - 1]} ${parts.slice(0, -1).join(" ")}`;
  return page.includes(` ${reversed} `) || page.includes(` ${lastFirst} `);
}

const membersReply = z.object({
  lists_current_members: z.boolean(),
  members: z.array(z.object({ name: z.string(), role: z.string() })),
});

const MEMBERS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["lists_current_members", "members"],
  properties: {
    lists_current_members: {
      type: "boolean",
      description: "True only if this page presents a list of the organization's current members, officers or players.",
    },
    members: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "role"],
        properties: {
          name: { type: "string", description: "The person's full name, copied exactly as written on the page." },
          role: { type: "string", description: "Officer title or playing position as written, or an empty string." },
        },
      },
    },
  },
};

const MEMBERS_SYSTEM = `You copy a membership list out of the text of a web page. The page is from the official website of a student organization or a varsity sports team at UC Santa Barbara.

Return the people the page presents as CURRENT members: active members, officers, or players on the current roster.
- Copy each name exactly as it is written on the page. Never complete, correct or guess a name. Never add a person who is not on the page.
- "role" is the person's officer title (President, VP Finance) or playing position (Forward, Setter) if the page gives one, otherwise an empty string. Do not put class year, major, hometown, height or any other detail in it.
- Leave out alumni, founders, advisors, coaches, staff, sponsors and anyone quoted or mentioned in passing.
- If the page does not list current members, set lists_current_members to false and return an empty list.`;

const FACULTY_SYSTEM = `You copy a faculty list out of the text of a web page. The page is an academic department's page in the official UC Santa Barbara General Catalog.

Return the people the page lists as CURRENT faculty of the department.
- Copy each name exactly as it is written on the page. Never complete, correct or guess a name. Never add a person who is not on the page.
- "role" is the person's academic title as written (Professor, Associate Professor, Assistant Professor, Teaching Professor, Lecturer), without degrees, universities, years or research areas.
- Leave out emeriti and emeritae, affiliated faculty whose home is another department, staff, advisors, and anyone named only as a contact.
- If the page does not list faculty, set lists_current_members to false and return an empty list.`;

export interface ExtractResult {
  listsMembers: boolean;
  members: Member[];
  /** Names the model returned that are not written on the page. They are not kept. */
  rejected: string[];
  truncated: boolean;
}

export async function extractMembers(
  ai: AiClient,
  orgName: string,
  page: Page,
  kind: "members" | "faculty" = "members",
): Promise<ExtractResult> {
  const truncated = page.text.length > MAX_PAGE_CHARS;
  const text = page.text.slice(0, MAX_PAGE_CHARS);
  const result = await ai.completeJson({
    purpose: "roster-extract",
    system: kind === "faculty" ? FACULTY_SYSTEM : MEMBERS_SYSTEM,
    user: `Organization: ${orgName}\nPage: ${page.url}\n\nPage text:\n${text}`,
    schemaName: "member_list",
    jsonSchema: MEMBERS_SCHEMA,
  });
  const reply = membersReply.safeParse(result.data);
  if (!reply.success) throw new Error("The model's reply did not match the member-list schema.");

  const foldedPage = fold(text);
  const seen = new Set<string>();
  const members: Member[] = [];
  const rejected: string[] = [];
  for (const raw of reply.data.members) {
    const name = raw.name.replace(/\s+/g, " ").trim();
    const key = fold(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    if (appearsOn(name, foldedPage)) members.push({ name, role: raw.role.replace(/\s+/g, " ").trim().slice(0, 60) });
    else rejected.push(name);
  }
  return { listsMembers: reply.data.lists_current_members && members.length > 0, members, rejected, truncated };
}

const linksReply = z.object({ links: z.array(z.number().int()) });
const LINKS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["links"],
  properties: {
    links: { type: "array", items: { type: "integer" }, description: "Numbers of the chosen links, best first. At most three." },
  },
};

/**
 * From a site's links, picks up to three pages most likely to list current
 * members. Only links on the same site are offered.
 */
export async function pickMemberLinks(ai: AiClient, orgName: string, page: Page): Promise<string[]> {
  const host = new URL(page.url).host.replace(/^www\./, "");
  const candidates: Page["links"] = [];
  const seen = new Set<string>([page.url.replace(/\/$/, "")]);
  for (const link of page.links) {
    const url = new URL(link.href);
    const key = link.href.replace(/\/$/, "");
    if (url.host.replace(/^www\./, "") !== host || seen.has(key)) continue;
    if (/\.(pdf|jpe?g|png|gif|zip|docx?)$/i.test(url.pathname)) continue;
    seen.add(key);
    candidates.push(link);
    if (candidates.length >= 120) break;
  }
  if (candidates.length === 0) return [];
  const result = await ai.completeJson({
    purpose: "roster-find-page",
    system:
      "You are given the navigation links of a student organization's or sports team's website. Choose the links most likely to lead to a page that lists the organization's CURRENT members: an actives, brothers, members, roster, executive board or officers page. Choose at most three, best first. Choose none if no link fits. Do not choose alumni, recruitment, events, gallery, contact or donation pages.",
    user: `Organization: ${orgName}\n\nLinks:\n${candidates.map((l, i) => `${i + 1}. ${l.text || "(no text)"} -> ${new URL(l.href).pathname}`).join("\n")}`,
    schemaName: "link_choice",
    jsonSchema: LINKS_SCHEMA,
  });
  const reply = linksReply.safeParse(result.data);
  if (!reply.success) return [];
  return [...new Set(reply.data.links)].flatMap((n) => (candidates[n - 1] ? [candidates[n - 1]!.href] : [])).slice(0, 3);
}
