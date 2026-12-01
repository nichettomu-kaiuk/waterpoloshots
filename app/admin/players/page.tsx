"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Plus, Trash2, Pencil, Upload, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchGoalCounts, withGoalCounts } from "@/lib/goals";
import { uploadToBranding } from "@/lib/upload";
import { capLabel } from "@/lib/players";
import AdminError from "@/components/AdminError";
import { useAdminTournament } from "@/components/admin/AdminTournament";
import type { Player, PlayerRole, Team } from "@/lib/supabase/types";

// An empty value means "role unknown" and is stored as NULL.
const roles: PlayerRole[] = ["portiere", "difensore", "centrovasca", "centroboa", "attaccante", "universale"];

export default function AdminPlayersPage() {
  const supabase = createClient();
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<(Player & { team?: Team })[]>([]);
  const [form, setForm] = useState({
    team_id: "",
    first_name: "",
    last_name: "",
    cap_number: "",
    position: "" as PlayerRole | "", // default: ruolo non specificato
  });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { current } = useAdminTournament();
  const tournamentId = current?.id;

  async function load() {
    if (!tournamentId) return;
    // Players belong to a tournament through their team.
    const { data: teamsData, error: teamsError } = await supabase
      .from("teams")
      .select("*")
      .eq("tournament_id", tournamentId)
      .order("name");
    const teamIds = (teamsData ?? []).map((t: Team) => t.id);
    const { data: playersData, error: playersError } = teamIds.length
      ? await supabase.from("players").select("*, team:teams(*)").in("team_id", teamIds).order("last_name")
      : { data: [], error: null };
    if (teamsError || playersError) {
      setError(`Impossibile caricare i dati: ${(teamsError ?? playersError)!.message}`);
    }
    const counts = await fetchGoalCounts(supabase);
    setTeams(teamsData ?? []);
    setPlayers(withGoalCounts((playersData as any) ?? [], counts));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  function startEdit(player: Player) {
    setEditingId(player.id);
    setForm({
      team_id: player.team_id,
      first_name: player.first_name,
      last_name: player.last_name,
      cap_number: player.cap_number === null ? "" : String(player.cap_number),
      position: (player.position ?? "") as PlayerRole | "",
    });
    setPhotoFile(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm({ team_id: "", first_name: "", last_name: "", cap_number: "", position: "" });
    setPhotoFile(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.team_id || !form.first_name.trim() || !form.last_name.trim()) return;
    // The cap number is optional, and several players may share the same one.
    let capNumber: number | null = null;
    if (form.cap_number.trim() !== "") {
      capNumber = Number(form.cap_number);
      if (!Number.isInteger(capNumber) || capNumber < 0) {
        setError("Il numero di calottina deve essere un numero intero (oppure lascialo vuoto).");
        return;
      }
    }
    setSaving(true);
    setError(null);

    let photo_url: string | null | undefined = undefined;
    if (photoFile) {
      const upload = await uploadToBranding(supabase, "players", photoFile);
      if (upload.error) {
        setError(`Caricamento foto non riuscito: ${upload.error}. Il giocatore non è stato salvato.`);
        setSaving(false);
        return;
      }
      photo_url = upload.url;
    }

    let writeError: { message: string } | null = null;
    if (editingId) {
      const { error: updateError } = await supabase
        .from("players")
        .update({
          team_id: form.team_id,
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          cap_number: capNumber,
          position: form.position || null,
          ...(photo_url !== undefined ? { photo_url } : {}),
        })
        .eq("id", editingId);
      writeError = updateError;
    } else {
      const { error: insertError } = await supabase.from("players").insert({
        team_id: form.team_id,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        cap_number: capNumber,
        position: form.position || null,
        photo_url: photo_url ?? null,
        goals_count: 0,
      });
      writeError = insertError;
    }

    setSaving(false);
    if (writeError) {
      setError(`Salvataggio non riuscito: ${writeError.message}`);
      return;
    }
    cancelEdit();
    load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Eliminare questo giocatore? Verranno rimossi anche i gol che ha segnato.")) return;
    setError(null);
    const { error: deleteError } = await supabase.from("players").delete().eq("id", id);
    if (deleteError) {
      setError(`Eliminazione non riuscita: ${deleteError.message}`);
      return;
    }
    if (editingId === id) cancelEdit();
    load();
  }

  return (
    <div>
      <h2 className="mb-4 font-display text-lg font-bold">Giocatori</h2>

      <AdminError message={error} />

      <form onSubmit={handleSubmit} className="mb-6 max-w-xl space-y-2 rounded-2xl border border-line bg-surface p-4">
        {editingId && (
          <div className="mb-1 flex items-center justify-between text-xs text-gold">
            <span>Modifica giocatore</span>
            <button type="button" onClick={cancelEdit} className="flex items-center gap-1 text-muted hover:text-white">
              <X size={13} /> Annulla
            </button>
          </div>
        )}
        <select
          value={form.team_id}
          onChange={(e) => setForm({ ...form, team_id: e.target.value })}
          className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">Seleziona squadra</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <input
            value={form.first_name}
            onChange={(e) => setForm({ ...form, first_name: e.target.value })}
            placeholder="Nome"
            className="w-1/2 rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <input
            value={form.last_name}
            onChange={(e) => setForm({ ...form, last_name: e.target.value })}
            placeholder="Cognome"
            className="w-1/2 rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>
        <div className="flex gap-2">
          <input
            type="number"
            value={form.cap_number}
            onChange={(e) => setForm({ ...form, cap_number: e.target.value })}
            placeholder="N. calottina (opzionale)"
            className="w-1/2 rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <select
            value={form.position}
            onChange={(e) => setForm({ ...form, position: e.target.value as PlayerRole | "" })}
            className="w-1/2 rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
          >
            <option value="">Ruolo non specificato</option>
            {roles.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
          <Upload size={14} />
          {photoFile ? photoFile.name : editingId ? "Sostituisci foto (opzionale)" : "Carica foto (opzionale)"}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          <Plus size={15} /> {saving ? "Salvataggio..." : editingId ? "Salva modifiche" : "Aggiungi giocatore"}
        </button>
      </form>

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 xl:grid-cols-3">
        {players.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
            {p.photo_url ? (
              <Image src={p.photo_url} alt={p.first_name} width={36} height={36} className="h-9 w-9 rounded-full object-cover" />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-raised text-xs text-muted">
                {capLabel(p.cap_number)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.first_name} {p.last_name}</p>
              <p className="truncate text-[11px] text-muted">{p.team?.name} · {p.goals_count} gol</p>
            </div>
            <button onClick={() => startEdit(p)} className="text-muted hover:text-gold">
              <Pencil size={16} />
            </button>
            <button onClick={() => handleDelete(p.id)} className="text-muted hover:text-primary">
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
