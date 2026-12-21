// A small robots.txt reader. Automated collection is used only where a site's
// robots.txt allows it (docs/PRD.md, Rules for people data).

interface Rule {
  allow: boolean;
  pattern: RegExp;
  length: number;
}

function toPattern(path: string): RegExp {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/**
 * Whether `path` may be fetched by `userAgent`. The group naming the agent
 * wins over the `*` group; within a group the longest matching rule wins, and
 * Allow wins a tie. No robots.txt, or no matching rule, means allowed.
 */
export function robotsAllows(robotsTxt: string, userAgent: string, path: string): boolean {
  const groups = new Map<string, Rule[]>();
  let agents: string[] = [];
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!lastWasAgent) agents = [];
      agents.push(value.toLowerCase());
      if (!groups.has(value.toLowerCase())) groups.set(value.toLowerCase(), []);
      lastWasAgent = true;
    } else if (field === "allow" || field === "disallow") {
      lastWasAgent = false;
      if (!value) continue; // "Disallow:" with nothing after it allows everything
      for (const agent of agents) {
        groups.get(agent)!.push({ allow: field === "allow", pattern: toPattern(value), length: value.length });
      }
    } else {
      lastWasAgent = false;
    }
  }
  const ua = userAgent.toLowerCase();
  const named = [...groups.keys()].filter((a) => a !== "*" && ua.includes(a)).sort((a, b) => b.length - a.length)[0];
  const rules = groups.get(named ?? "*") ?? [];
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!rule.pattern.test(path)) continue;
    if (!best || rule.length > best.length || (rule.length === best.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

/** Seconds a site asks crawlers to wait between requests, or 0. Read from the agent's group, else the `*` group. */
export function robotsCrawlDelay(robotsTxt: string, userAgent: string): number {
  const delays = new Map<string, number>();
  let agents: string[] = [];
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!lastWasAgent) agents = [];
      agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (field === "crawl-delay" && Number.isFinite(Number(value))) {
      for (const agent of agents) delays.set(agent, Number(value));
    }
  }
  const ua = userAgent.toLowerCase();
  const named = [...delays.keys()].filter((a) => a !== "*" && ua.includes(a)).sort((a, b) => b.length - a.length)[0];
  return Math.max(0, Math.min(120, delays.get(named ?? "*") ?? 0));
}
