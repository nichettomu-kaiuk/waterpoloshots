import Link from "next/link";
import Image from "next/image";
import type { Player, Team } from "@/lib/supabase/types";

// A player together with the team he plays for (needed for the logo).
type ScorerRow = Player & { team?: Team };

// Scorers ranking WITHOUT a podium. Players with the same number of goals
// share the same position, and the next distinct tally takes the next
// position ("dense" ranking: five players tied for 2nd are all 2nd, and the
// following group is 3rd). `scorers` must already be sorted by goals desc.
function withPositions(players: ScorerRow[]): { position: number; player: ScorerRow }[] {
  const rows: { position: number; player: ScorerRow }[] = [];
  let position = 0;
  let lastGoals: number | null = null;
  for (const player of players) {
    if (player.goals_count !== lastGoals) {
      position += 1;
      lastGoals = player.goals_count;
    }
    rows.push({ position, player });
  }
  return rows;
}

export default function ScorersList({ scorers, slug }: { scorers: ScorerRow[]; slug: string }) {
  const rows = withPositions(scorers);

  return (
    <ol className="space-y-2">
      {rows.map(({ position, player }) => (
        <li
          key={player.id}
          className="site-card flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2.5"
        >
          <div className="flex items-center gap-3">
            <span className="w-6 text-center font-display text-sm font-semibold text-muted">{position}</span>
            {/* Club logo (same look as the standings), or the team initials */}
            {player.team?.logo_url ? (
              <span className="cap-badge relative inline-block h-[22px] w-[22px] shrink-0">
                <Image
                  src={player.team.logo_url}
                  alt={player.team.name}
                  width={22}
                  height={22}
                  className="h-[22px] w-[22px] rounded-full border border-line object-cover"
                />
              </span>
            ) : (
              <span
                title={player.team?.name}
                className="cap-badge relative flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border border-line bg-surface-raised font-display text-[9px] text-muted"
              >
                {(player.team?.name ?? "??").slice(0, 2).toUpperCase()}
              </span>
            )}
            <Link href={`/${slug}/giocatore/${player.id}`} className="text-sm">
              {player.first_name} {player.last_name}
            </Link>
          </div>
          <span className="font-display tabular font-semibold text-gold">{player.goals_count}</span>
        </li>
      ))}
    </ol>
  );
}
