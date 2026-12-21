/** Reads `--name value` pairs and bare words from the command line. */
export function parseArgs(argv: string[]): { words: string[]; flags: Record<string, string> } {
  const words: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[arg.slice(2)] = next;
        i += 1;
      } else {
        flags[arg.slice(2)] = "true";
      }
    } else {
      words.push(arg);
    }
  }
  return { words, flags };
}

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
  if (!url) {
    console.error("Set DATABASE_URL_DIRECT or DATABASE_URL (see .env.example).");
    process.exit(1);
  }
  return url;
}
