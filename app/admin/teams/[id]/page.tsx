"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Plus, Trash2, Pencil, Upload, X, Move, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchGoalCounts, withGoalCounts } from "@/lib/goals";
import { uploadToBranding } from "@/lib/upload";
import { capLabel } from "@/lib/players";
import AdminError from "@/components/AdminError";
import { useAdminTournament } from "@/components/admin/AdminTournament";
import type { Player, PlayerRole, Team, Venue } from "@/lib/supabase/types";

// An empty value means "role unknown" and is stored as NULL.
const roles: PlayerRole[] = ["portiere", "difensore", "centrovasca", "centroboa", "attaccante", "universale"];

const inputClass =
  "w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary";

const emptyPlayerForm = { first_name: "", last_name: "", cap_number: "", position: "" as PlayerRole | "" };

// One team: its own data (name, coach, pool, logo) AND its roster, where
// players can be added, edited and deleted.
export default function AdminTeamPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { current, select } = useAdminTournament();

  const [team, setTeam] = useState<Team | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── team form
  const [name, setName] = useState("");
  const [coachName, setCoachName] = useState("");
  const [venueId, setVenueId] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoScale, setLogoScale] = useState(100);
  const [logoX, setLogoX] = useState(50);
  const [logoY, setLogoY] = useState(50);
  const [teamSaving, setTeamSaving] = useState(false);
  const [teamSaved, setTeamSaved] = useState(false);

  // ── player form (add / edit)
  const [pForm, setPForm] = useState(emptyPlayerForm);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerSaving, setPlayerSaving] = useState(false);
  const playerFormRef = useRef<HTMLFormElement>(null);

  async function loadPlayers(teamId: string) {
    const { data, error: playersError } = await supabase
      .from("players")
      .select("*")
      .eq("team_id", teamId)
      .order("cap_number")
      .order("last_name");
    if (playersError) setError(`Impossibile caricare i giocatori: ${playersError.message}`);
    // Season goals are derived from the goal ledger (see lib/goals.ts).
    const counts = await fetchGoalCounts(supabase);
    setPlayers(withGoalCounts((data as Player[]) ?? [], counts));
  }

  async function load() {
    const { data: t, error: teamError } = await supabase.from("teams").select("*").eq("id", params.id).maybeSingle();
    if (teamError) setError(`Impossibile caricare la squadra: ${teamError.message}`);
    if (t) {
      const team = t as Team;
      setTeam(team);
      setName(team.name);
      setCoachName(team.coach_name ?? "");
      setVenueId(team.venue_id ?? "");
      setLogoScale(team.logo_large_scale ?? 100);
      setLogoX(team.logo_large_x ?? 50);
      setLogoY(team.logo_large_y ?? 50);
      // Only the pools of this team's own tournament can be picked.
      const { data: v } = await supabase
        .from("venues")
        .select("*")
        .eq("tournament_id", team.tournament_id)
        .order("name");
      setVenues((v as Venue[]) ?? []);
      await loadPlayers(team.id);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  // The Admin header shows the tournament being managed: follow the team.
  useEffect(() => {
    if (team && current && current.id !== team.tournament_id) select(team.tournament_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id, current?.id]);

  // ── team: save
  async function handleSaveTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!team) return;
    setError(null);
    if (!name.trim()) {
      setError("Il nome della squadra non può essere vuoto.");
      return;
    }
    setTeamSaving(true);

    let logo_url: string | undefined = undefined;
    if (logoFile) {
      const upload = await uploadToBranding(supabase, "teams", logoFile);
      if (upload.error || !upload.url) {
        setError(`Caricamento logo non riuscito: ${upload.error}. La squadra non è stata salvata.`);
        setTeamSaving(false);
        return;
      }
      logo_url = upload.url;
    }

    const { error: updateError } = await supabase
      .from("teams")
      .update({
        name: name.trim(),
        coach_name: coachName.trim() || null,
        venue_id: venueId || null,
        logo_large_scale: logoScale,
        logo_large_x: logoX,
        logo_large_y: logoY,
        ...(logo_url !== undefined ? { logo_url } : {}),
      })
      .eq("id", team.id);
    setTeamSaving(false);
    if (updateError) {
      setError(`Salvataggio non riuscito: ${updateError.message}`);
      return;
    }
    setLogoFile(null);
    setTeam({
      ...team,
      name: name.trim(),
      coach_name: coachName.trim() || null,
      venue_id: venueId || null,
      logo_large_scale: logoScale,
      logo_large_x: logoX,
      logo_large_y: logoY,
      ...(logo_url !== undefined ? { logo_url } : {}),
    });
    setTeamSaved(true);
    setTimeout(() => setTeamSaved(false), 1800);
  }

  // ── players: add / edit / delete
  function startEditPlayer(p: Player) {
    setEditingPlayerId(p.id);
    setPForm({
      first_name: p.first_name,
      last_name: p.last_name,
      cap_number: p.cap_number === null ? "" : String(p.cap_number),
      position: (p.position ?? "") as PlayerRole | "",
    });
    setPhotoFile(null);
    setError(null);
    playerFormRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }

  function cancelEditPlayer() {
    setEditingPlayerId(null);
    setPForm(emptyPlayerForm);
    setPhotoFile(null);
  }

  async function handleSubmitPlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!team) return;
    setError(null);
    if (!pForm.first_name.trim() || !pForm.last_name.trim()) {
      setError("Nome e cognome sono obbligatori.");
      return;
    }
    // The cap number is optional, and several players may share the same one.
    let capNumber: number | null = null;
    if (pForm.cap_number.trim() !== "") {
      capNumber = Number(pForm.cap_number);
      if (!Number.isInteger(capNumber) || capNumber < 0) {
        setError("Il numero di calottina deve essere un numero intero (oppure lascialo vuoto).");
        return;
      }
    }
    setPlayerSaving(true);

    let photo_url: string | undefined = undefined;
    if (photoFile) {
      const upload = await uploadToBranding(supabase, "players", photoFile);
      if (upload.error || !upload.url) {
        setError(`Caricamento foto non riuscito: ${upload.error}. Il giocatore non è stato salvato.`);
        setPlayerSaving(false);
        return;
      }
      photo_url = upload.url;
    }

    const fields = {
      first_name: pForm.first_name.trim(),
      last_name: pForm.last_name.trim(),
      cap_number: capNumber,
      position: pForm.position || null,
    };
    const { error: writeError } = editingPlayerId
      ? await supabase
          .from("players")
          .update({ ...fields, ...(photo_url !== undefined ? { photo_url } : {}) })
          .eq("id", editingPlayerId)
      : await supabase.from("players").insert({ ...fields, team_id: team.id, photo_url: photo_url ?? null, goals_count: 0 });
    setPlayerSaving(false);
    if (writeError) {
      setError(`Salvataggio non riuscito: ${writeError.message}`);
      return;
    }
    cancelEditPlayer();
    await loadPlayers(team.id);
  }

  async function handleDeletePlayer(p: Player) {
    if (!team) return;
    if (!confirm(`Eliminare ${p.first_name} ${p.last_name}? Verranno rimossi anche i gol che ha segnato.`)) return;
    setError(null);
    const { error: deleteError } = await supabase.from("players").delete().eq("id", p.id);
    if (deleteError) {
      setError(`Eliminazione non riuscita: ${deleteError.message}`);
      return;
    }
    if (editingPlayerId === p.id) cancelEditPlayer();
    await loadPlayers(team.id);
  }

  if (loading) return <p className="text-sm text-muted">Caricamento...</p>;

  if (!team) {
    return (
      <div>
        <AdminError message={error} />
        <p className="mb-3 text-sm text-muted">Squadra non trovata.</p>
        <Link href="/admin/teams" className="inline-flex items-center gap-1.5 text-sm text-gold">
          <ArrowLeft size={14} /> Torna alle squadre
        </Link>
      </div>
    );
  }

  return (
    <div>
      <Link href="/admin/teams" className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted hover:text-white">
        <ArrowLeft size={14} /> Squadre
      </Link>
      <div className="mb-4 flex items-center gap-3">
        {team.logo_url ? (
          <Image src={team.logo_url} alt={team.name} width={44} height={44} className="h-11 w-11 rounded-full object-cover" />
        ) : (
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-raised text-sm text-muted">
            {team.name.slice(0, 2).toUpperCase()}
          </div>
        )}
        <h2 className="font-display text-xl font-bold">{team.name}</h2>
      </div>

      <AdminError message={error} />

      <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
        {/* ── Dati squadra ───────────────────────────────────────────── */}
        <section>
          <h3 className="mb-2 text-[11px] uppercase tracking-widest text-gold">Dati squadra</h3>
          <form onSubmit={handleSaveTeam} className="space-y-2 rounded-2xl border border-line bg-surface p-4">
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
              {logoFile ? logoFile.name : "Sostituisci logo (opzionale)"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
              />
            </label>

            {team.logo_url && (
              <div className="rounded-xl border border-line bg-surface-raised p-3">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted">
                  <Move size={12} /> Logo grande — scheda giocatore
                </p>
                <div className="relative mb-3 h-28 w-full overflow-hidden rounded-lg bg-ink">
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundImage: `url(${team.logo_url})`,
                      backgroundRepeat: "no-repeat",
                      backgroundSize: `${logoScale}%`,
                      backgroundPosition: `${logoX}% ${logoY}%`,
                      opacity: 0.18,
                    }}
                  />
                </div>
                <label className="mb-1 flex justify-between text-[11px] text-muted">
                  <span>Dimensione</span>
                  <span>{logoScale}%</span>
                </label>
                <input
                  type="range"
                  min={40}
                  max={300}
                  value={logoScale}
                  onChange={(e) => setLogoScale(Number(e.target.value))}
                  className="mb-2 w-full"
                />
                <label className="mb-1 flex justify-between text-[11px] text-muted">
                  <span>Posizione orizzontale</span>
                  <span>{logoX}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={logoX}
                  onChange={(e) => setLogoX(Number(e.target.value))}
                  className="mb-2 w-full"
                />
                <label className="mb-1 flex justify-between text-[11px] text-muted">
                  <span>Posizione verticale</span>
                  <span>{logoY}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={logoY}
                  onChange={(e) => setLogoY(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={teamSaving}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              <Save size={15} /> {teamSaving ? "Salvataggio..." : teamSaved ? "Salvato ✓" : "Salva dati squadra"}
            </button>
          </form>
        </section>

        {/* ── Giocatori ──────────────────────────────────────────────── */}
        <section>
          <h3 className="mb-2 text-[11px] uppercase tracking-widest text-gold">Giocatori ({players.length})</h3>

          <form
            ref={playerFormRef}
            onSubmit={handleSubmitPlayer}
            className="mb-4 max-w-xl space-y-2 rounded-2xl border border-line bg-surface p-4"
          >
            <div className="mb-1 flex items-center justify-between text-xs text-gold">
              <span>{editingPlayerId ? "Modifica giocatore" : "Aggiungi giocatore"}</span>
              {editingPlayerId && (
                <button type="button" onClick={cancelEditPlayer} className="flex items-center gap-1 text-muted hover:text-white">
                  <X size={13} /> Annulla
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                value={pForm.first_name}
                onChange={(e) => setPForm({ ...pForm, first_name: e.target.value })}
                placeholder="Nome"
                className={`${inputClass} w-1/2`}
              />
              <input
                value={pForm.last_name}
                onChange={(e) => setPForm({ ...pForm, last_name: e.target.value })}
                placeholder="Cognome"
                className={`${inputClass} w-1/2`}
              />
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={pForm.cap_number}
                onChange={(e) => setPForm({ ...pForm, cap_number: e.target.value })}
                placeholder="N. calottina (opzionale)"
                className={`${inputClass} w-1/2`}
              />
              <select
                value={pForm.position}
                onChange={(e) => setPForm({ ...pForm, position: e.target.value as PlayerRole | "" })}
                className={`${inputClass} w-1/2`}
              >
                <option value="">Ruolo non specificato</option>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
              <Upload size={14} />
              {photoFile ? photoFile.name : editingPlayerId ? "Sostituisci foto (opzionale)" : "Carica foto (opzionale)"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <button
              type="submit"
              disabled={playerSaving}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              <Plus size={15} />{" "}
              {playerSaving ? "Salvataggio..." : editingPlayerId ? "Salva modifiche giocatore" : "Aggiungi giocatore"}
            </button>
          </form>

          {players.length === 0 ? (
            <p className="text-sm text-muted">Nessun giocatore in questa squadra.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
              {players.map((p) => (
                <div
                  key={p.id}
                  data-player-row={p.id}
                  className={`flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5 ${
                    editingPlayerId === p.id ? "border-primary" : "border-line"
                  }`}
                >
                  {p.photo_url ? (
                    <Image src={p.photo_url} alt={p.first_name} width={36} height={36} className="h-9 w-9 rounded-full object-cover" />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-raised text-xs text-muted">
                      {capLabel(p.cap_number)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {p.first_name} {p.last_name}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {p.cap_number !== null ? `N. ${p.cap_number} · ` : ""}
                      {p.position ?? "ruolo non specificato"} · {p.goals_count} gol
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEditPlayer(p)}
                    aria-label={`Modifica ${p.first_name} ${p.last_name}`}
                    className="text-muted hover:text-gold"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePlayer(p)}
                    aria-label={`Elimina ${p.first_name} ${p.last_name}`}
                    className="text-muted hover:text-primary"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
