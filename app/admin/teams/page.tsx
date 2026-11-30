"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Plus, Trash2, Pencil, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadToBranding } from "@/lib/upload";
import AdminError from "@/components/AdminError";
import { useAdminTournament } from "@/components/admin/AdminTournament";
import type { Team, Venue } from "@/lib/supabase/types";

const inputClass =
  "w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary";

// Teams list + "new team" form. Editing a team (its data AND its players)
// happens on its own page: /admin/teams/<id>.
export default function AdminTeamsPage() {
  const supabase = createClient();
  const [teams, setTeams] = useState<(Team & { venue?: Venue })[]>([]);
  const [playerCounts, setPlayerCounts] = useState<Record<string, number>>({});
  const [venues, setVenues] = useState<Venue[]>([]);
  const [name, setName] = useState("");
  const [coachName, setCoachName] = useState("");
  const [venueId, setVenueId] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { current } = useAdminTournament();
  const tournamentId = current?.id;

  async function load() {
    if (!tournamentId) return;
    const [{ data: t, error: teamsError }, { data: v, error: venuesError }] = await Promise.all([
      supabase.from("teams").select("*, venue:venues(*)").eq("tournament_id", tournamentId).order("name"),
      supabase.from("venues").select("*").eq("tournament_id", tournamentId).order("name"),
    ]);
    if (teamsError || venuesError) {
      setError(`Impossibile caricare i dati: ${(teamsError ?? venuesError)!.message}`);
    }
    const teamList = (t as any[]) ?? [];
    setTeams(teamList);
    setVenues(v ?? []);

    // How many players each team has (shown on the cards).
    if (teamList.length > 0) {
      const { data: p } = await supabase
        .from("players")
        .select("team_id")
        .in("team_id", teamList.map((x) => x.id));
      const counts: Record<string, number> = {};
      for (const row of (p as { team_id: string }[]) ?? []) counts[row.team_id] = (counts[row.team_id] ?? 0) + 1;
      setPlayerCounts(counts);
    } else {
      setPlayerCounts({});
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !tournamentId) return;
    setSaving(true);
    setError(null);

    let logo_url: string | null = null;
    if (logoFile) {
      const upload = await uploadToBranding(supabase, "teams", logoFile);
      if (upload.error) {
        setError(`Caricamento logo non riuscito: ${upload.error}. La squadra non è stata salvata.`);
        setSaving(false);
        return;
      }
      logo_url = upload.url;
    }

    const { error: insertError } = await supabase.from("teams").insert({
      tournament_id: tournamentId,
      name: name.trim(),
      coach_name: coachName.trim() || null,
      venue_id: venueId || null,
      logo_url,
    });
    setSaving(false);
    if (insertError) {
      setError(`Salvataggio non riuscito: ${insertError.message}`);
      return;
    }
    setName("");
    setCoachName("");
    setVenueId("");
    setLogoFile(null);
    load();
  }

  async function handleDelete(id: string) {
    setError(null);
    // Deleting a team cascades to its players AND to every match it plays
    // (with their goals), which changes the standings and everyone's
    // scorer tally — so say exactly how much is about to disappear.
    const { count: matchCount } = await supabase
      .from("matches")
      .select("id", { count: "exact", head: true })
      .or(`home_team_id.eq.${id},away_team_id.eq.${id}`);
    const matchesNote =
      matchCount && matchCount > 0
        ? ` ${matchCount === 1 ? "Verrà eliminata anche 1 partita" : `Verranno eliminate anche ${matchCount} partite`} della squadra, con i relativi gol e risultati (la classifica cambierà).`
        : "";
    if (!confirm(`Eliminare questa squadra e tutti i giocatori collegati?${matchesNote} L'operazione non è reversibile.`)) return;
    const { error: deleteError } = await supabase.from("teams").delete().eq("id", id);
    if (deleteError) {
      setError(`Eliminazione non riuscita: ${deleteError.message}`);
      return;
    }
    load();
  }

  return (
    <div>
      <h2 className="mb-4 font-display text-lg font-bold">Squadre</h2>

      <AdminError message={error} />

      <form onSubmit={handleCreate} className="mb-6 max-w-xl space-y-2 rounded-2xl border border-line bg-surface p-4">
        <p className="mb-1 text-xs text-gold">Nuova squadra</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome squadra" className={inputClass} />
        <input
          value={coachName}
          onChange={(e) => setCoachName(e.target.value)}
          placeholder="Allenatore (opzionale)"
          className={inputClass}
        />
        <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className={inputClass}>
          <option value="">Piscina di riferimento (opzionale)</option>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
          <Upload size={14} />
          {logoFile ? logoFile.name : "Carica logo (opzionale)"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)} />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          <Plus size={15} /> {saving ? "Salvataggio..." : "Aggiungi squadra"}
        </button>
      </form>

      <p className="mb-2 text-xs text-muted">Clicca su una squadra per modificarla e gestire i suoi giocatori.</p>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 xl:grid-cols-3">
        {teams.map((t) => {
          const n = playerCounts[t.id] ?? 0;
          return (
            <div key={t.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
              <Link href={`/admin/teams/${t.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                {t.logo_url ? (
                  <Image src={t.logo_url} alt={t.name} width={36} height={36} className="h-9 w-9 rounded-full object-cover" />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-raised text-xs text-muted">
                    {t.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.name}</p>
                  <p className="truncate text-[11px] text-muted">
                    {n} {n === 1 ? "giocatore" : "giocatori"}
                    {t.coach_name ? ` · All. ${t.coach_name}` : ""}
                  </p>
                  {t.venue && <p className="truncate text-[11px] text-muted">{t.venue.name}</p>}
                </div>
              </Link>
              <Link
                href={`/admin/teams/${t.id}`}
                aria-label={`Modifica ${t.name}`}
                className="text-muted hover:text-gold"
              >
                <Pencil size={16} />
              </Link>
              <button
                type="button"
                onClick={() => handleDelete(t.id)}
                aria-label={`Elimina ${t.name}`}
                className="text-muted hover:text-primary"
              >
                <Trash2 size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
