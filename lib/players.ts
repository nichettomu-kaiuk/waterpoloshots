import type { Player } from "@/lib/supabase/types";

// The cap number is OPTIONAL and NOT unique: a team can have players with no
// number yet, and several players may share the same number.

// What to show where a number would go ("–" when there is none).
export function capLabel(capNumber: number | null | undefined): string {
  return capNumber === null || capNumber === undefined ? "–" : String(capNumber);
}

// Roster order: by cap number, players WITHOUT a number last; ties (same
// number, or both without one) alphabetical by surname, then first name.
export function compareByCap(
  a: Pick<Player, "cap_number" | "last_name" | "first_name">,
  b: Pick<Player, "cap_number" | "last_name" | "first_name">
): number {
  if (a.cap_number !== b.cap_number) {
    if (a.cap_number === null) return 1;
    if (b.cap_number === null) return -1;
    return a.cap_number - b.cap_number;
  }
  return a.last_name.localeCompare(b.last_name, "it") || a.first_name.localeCompare(b.first_name, "it");
}
