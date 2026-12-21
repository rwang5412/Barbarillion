// Supplied artwork, found by file name in `src/art/`. See the README there.
// When a file is missing the world falls back to its vector stand-in.
const files = import.meta.glob("../art/*.{webp,avif,png,jpg,jpeg}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export function art(name: string): string | undefined {
  const hit = Object.keys(files).find((path) => path.replace(/^.*\//, "").replace(/\.\w+$/, "") === name);
  return hit ? files[hit] : undefined;
}
