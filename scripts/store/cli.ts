// Tiny shared argv parser for the store:* CLIs (no dependencies).
export interface Args { flags: Map<string, string | true>; positional: string[] }

export function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { positional.push(a); continue; }
    const eq = a.indexOf("=");
    if (eq > 0) { flags.set(a.slice(2, eq), a.slice(eq + 1)); continue; }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) { flags.set(a.slice(2), next); i++; } else flags.set(a.slice(2), true);
  }
  return { flags, positional };
}

export function str(args: Args, name: string, fallback?: string): string | undefined {
  const v = args.flags.get(name);
  return typeof v === "string" ? v : fallback;
}
