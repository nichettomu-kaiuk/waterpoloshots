import type { Settings } from "@/lib/supabase/types";

// The "Giornata attiva" line looks like this unless the admin changes it.
export const ACTIVE_ROUND_DEFAULT_SIZE = 12; // px (Tailwind text-xs)
export const ACTIVE_ROUND_MIN_SIZE = 10;
export const ACTIVE_ROUND_MAX_SIZE = 40;

// Inline style for the "Giornata attiva" text from the tournament settings.
// Only what the admin chose is set; everything else keeps the default
// classes (uppercase, wide tracking, gold).
export function activeRoundStyle(
  s: Pick<Settings, "active_round_size" | "active_round_weight" | "active_round_color"> | null | undefined
): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (s?.active_round_size) {
    style.fontSize = `${s.active_round_size}px`;
    style.lineHeight = 1.25; // the default line-height is sized for 12 px text
  }
  if (s?.active_round_weight) style.fontWeight = s.active_round_weight === "bold" ? 700 : 400;
  if (s?.active_round_color && /^#[0-9a-fA-F]{6}$/.test(s.active_round_color)) style.color = s.active_round_color;
  return style;
}
