"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Upload, Save, LogOut, Pencil, Trash2, Palette } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { brandingPath } from "@/lib/upload";
import { optimizeImage, MAX_DIMENSION } from "@/lib/image";
import { isReservedSlug, tournamentSlug } from "@/lib/slug";
import {
  ACTIVE_ROUND_DEFAULT_SIZE,
  ACTIVE_ROUND_MAX_SIZE,
  ACTIVE_ROUND_MIN_SIZE,
  activeRoundStyle,
} from "@/lib/active-round-style";
import AdminError from "@/components/AdminError";
import { useAdminTournament } from "@/components/admin/AdminTournament";
import type { AppTheme, Settings } from "@/lib/supabase/types";

const BUCKET = "branding";

// Editable part of a tournament (id, public path and creation date are not
// edited directly: the path is derived from title + subtitle).
type SettingsForm = Omit<Settings, "id" | "slug" | "created_at">;

const emptySettings: SettingsForm = {
  tournament_title: "Serie B - Girone 3",
  tournament_subtitle: "",
  logo_url: null,
  home_bg_url: null,
  header_bg_url: null,
  primary_color: "#e10f21",
  secondary_color: "#d4af37",
  active_round: "Girone di andata",
  info_text: "(c) 2026 Nicola De Santis - Waterpolo Shots. Tutti i diritti sono riservati.",
  info_image_url: null,
  info_email: null,
  theme: "classic",
};

type ImageField = "logo_url" | "home_bg_url" | "header_bg_url" | "info_image_url";

// Public Supabase Storage URLs look like:
// https://<project>.supabase.co/storage/v1/object/public/branding/<path>
// We only ever store the public URL, so deleting/replacing needs the path
// pulled back out of it.
function pathFromPublicUrl(url: string): string | null {
  const marker = `/object/public/${BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(url.slice(idx + marker.length));
}

export default function AdminSettingsPage() {
  const supabase = createClient();
  const router = useRouter();
  const { current, tournaments, reload } = useAdminTournament();
  const [form, setForm] = useState<SettingsForm>(emptySettings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [busyField, setBusyField] = useState<ImageField | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The form edits the tournament currently selected in the Admin header.
  // Keyed on the id only, so reloading the tournament list after a save
  // doesn't wipe what's being typed.
  useEffect(() => {
    if (!current) return;
    const { id: _id, slug: _slug, created_at: _createdAt, ...rest } = current;
    setForm(rest);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  // Public path this tournament will have: title + subtitle. It only changes
  // when one of them was edited.
  const titleChanged =
    !!current &&
    (form.tournament_title !== current.tournament_title ||
      (form.tournament_subtitle ?? "") !== (current.tournament_subtitle ?? ""));
  const previewSlug = !current
    ? ""
    : titleChanged
      ? tournamentSlug(form.tournament_title, form.tournament_subtitle)
      : current.slug;

  // New tournaments start from a copy of another one's look, so several
  // tournaments can point at the same stored image. A file may only be
  // removed from storage when no other tournament still uses it.
  function usedByAnotherTournament(url: string): boolean {
    return tournaments.some(
      (t) =>
        t.id !== current?.id &&
        [t.logo_url, t.home_bg_url, t.header_bg_url, t.info_image_url].includes(url)
    );
  }

  async function uploadImage(file: File, folder: string) {
    // Shrunk and re-encoded in the browser first (see lib/image.ts): the two
    // background fields can be large, the others are logos / small pictures.
    const maxDimension =
      folder === "home_bg_url" || folder === "header_bg_url"
        ? MAX_DIMENSION.background
        : folder === "info_image_url"
          ? MAX_DIMENSION.news
          : MAX_DIMENSION.logo;
    const prepared = await optimizeImage(file, maxDimension);
    const path = brandingPath(folder, prepared.name);
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, prepared);
    if (uploadError) {
      setError(`Caricamento immagine non riuscito: ${uploadError.message}`);
      return null;
    }
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  // Replace: uploads the new file, swaps the field, then best-effort removes
  // the previous file from storage so old branding images don't pile up.
  async function handleReplace(field: ImageField, file: File | null) {
    if (!file) return;
    setBusyField(field);
    setError(null);
    const previousUrl = form[field];
    const url = await uploadImage(file, field);
    if (url) {
      setForm((f) => ({ ...f, [field]: url }));
      if (previousUrl) {
        const previousPath = pathFromPublicUrl(previousUrl);
        if (previousPath && !usedByAnotherTournament(previousUrl)) {
          await supabase.storage.from(BUCKET).remove([previousPath]);
        }
      }
    }
    setBusyField(null);
  }

  // Delete: removes the file from storage (if we can resolve its path) and
  // clears the field so the app falls back to the default styling.
  async function handleDelete(field: ImageField) {
    const url = form[field];
    if (!url) return;
    if (!confirm("Eliminare questa immagine?")) return;
    setBusyField(field);
    const path = pathFromPublicUrl(url);
    if (path && !usedByAnotherTournament(url)) await supabase.storage.from(BUCKET).remove([path]);
    setForm((f) => ({ ...f, [field]: null }));
    setBusyField(null);
  }

  async function handleSave() {
    if (!current) return;
    setError(null);
    if (!form.tournament_title.trim()) {
      setError("Il titolo del torneo non può essere vuoto.");
      return;
    }
    if (titleChanged) {
      if (isReservedSlug(previewSlug)) {
        setError(`L'indirizzo "/${previewSlug}" è riservato: cambia titolo o sottotitolo.`);
        return;
      }
      if (tournaments.some((t) => t.id !== current.id && t.slug === previewSlug)) {
        setError(`Esiste già un altro torneo con l'indirizzo "/${previewSlug}": cambia titolo o sottotitolo.`);
        return;
      }
    }
    setSaving(true);
    const { error: saveError } = await supabase
      .from("settings")
      .update({ ...form, slug: previewSlug })
      .eq("id", current.id);
    setSaving(false);
    if (saveError) {
      // Don't flash "salvato" when nothing was saved.
      setError(
        `Salvataggio non riuscito: ${saveError.message}. Se l'errore cita una colonna mancante, esegui il blocco di migrazione in fondo a supabase/schema.sql.`
      );
      return;
    }
    await reload();
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 1800);
    router.refresh();
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  const imageFields: { field: ImageField; label: string; hint: string }[] = [
    { field: "logo_url", label: "Logo torneo", hint: "Consigliato: quadrato, sfondo trasparente" },
    { field: "home_bg_url", label: "Sfondo Home", hint: "Sfondo dell'header/hero in cima alla home" },
    { field: "header_bg_url", label: "Bg home", hint: "Sfondo del corpo della home page, sotto l'header" },
    { field: "info_image_url", label: "Immagine Info", hint: "Mostrata nella finestra Informazioni (icona \"i\")" },
  ];

  return (
    <div className="max-w-4xl space-y-5">
      <h2 className="font-display text-lg font-bold">Branding &amp; impostazioni</h2>

      <AdminError message={error} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
            <p className="mb-1 text-xs uppercase tracking-widest text-muted">Informazioni torneo</p>
            <label className="block text-xs text-muted">Titolo torneo</label>
            <input
              value={form.tournament_title}
              onChange={(e) => setForm({ ...form, tournament_title: e.target.value })}
              className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <label className="block text-xs text-muted">Sottotitolo</label>
            <input
              value={form.tournament_subtitle ?? ""}
              onChange={(e) => setForm({ ...form, tournament_subtitle: e.target.value })}
              className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <p className="rounded-xl bg-surface-raised px-3 py-2 text-xs text-muted">
              Indirizzo pubblico: <span className="font-medium text-white">/{previewSlug || "…"}</span>
              {titleChanged && (
                <span className="mt-1 block text-gold">
                  Cambiando titolo o sottotitolo l&apos;indirizzo cambia: i vecchi link condivisi di questo torneo
                  smetteranno di funzionare.
                </span>
              )}
            </p>
            <label className="block text-xs text-muted">Giornata attiva</label>
            <input
              value={form.active_round ?? ""}
              onChange={(e) => setForm({ ...form, active_round: e.target.value })}
              className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
            />

            {/* Look of the "Giornata attiva" line shown at the top of every public page */}
            <div className="space-y-3 rounded-xl border border-line bg-surface-raised p-3" data-active-round-style>
              <p className="text-[11px] uppercase tracking-widest text-muted">Stile del testo</p>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-muted">
                  <label htmlFor="active-round-size">Dimensione</label>
                  <span data-active-round-size-value>
                    {form.active_round_size ?? ACTIVE_ROUND_DEFAULT_SIZE} px
                    {form.active_round_size == null && " (predefinita)"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted">A</span>
                  <input
                    id="active-round-size"
                    type="range"
                    min={ACTIVE_ROUND_MIN_SIZE}
                    max={ACTIVE_ROUND_MAX_SIZE}
                    step={1}
                    value={form.active_round_size ?? ACTIVE_ROUND_DEFAULT_SIZE}
                    onChange={(e) => setForm({ ...form, active_round_size: Number(e.target.value) })}
                    className="w-full"
                  />
                  <span className="text-base text-muted">A</span>
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs text-muted">Spessore</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "normal", label: "Normale", weight: 400 },
                      { value: "bold", label: "Grassetto", weight: 700 },
                    ] as const
                  ).map((o) => {
                    const active = (form.active_round_weight ?? "normal") === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setForm({ ...form, active_round_weight: o.value })}
                        style={{ fontWeight: o.weight }}
                        className={`rounded-xl border px-3 py-2 text-sm transition ${
                          active ? "border-primary bg-primary/15 text-white" : "border-line text-muted"
                        }`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs text-muted">Colore del testo</p>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Colore del testo della giornata attiva"
                    value={form.active_round_color ?? form.secondary_color ?? "#d4af37"}
                    onChange={(e) => setForm({ ...form, active_round_color: e.target.value })}
                    className="h-9 w-14 cursor-pointer rounded-lg border border-line bg-transparent p-0.5"
                  />
                  <span className="text-xs text-muted">
                    {form.active_round_color ?? "predefinito (colore secondario)"}
                  </span>
                  {form.active_round_color && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, active_round_color: null })}
                      className="ml-auto text-xs text-gold"
                    >
                      Usa il predefinito
                    </button>
                  )}
                </div>
              </div>

              {/* Live preview, on the same kind of background as the public hero */}
              <div
                data-active-round-preview
                className="rounded-lg px-4 py-3"
                style={{ background: form.theme.endsWith("-light") ? "#f5f5f5" : "#0a0a0a" }}
              >
                <p
                  className="text-xs uppercase tracking-[0.2em]"
                  style={{ color: form.secondary_color ?? "#d4af37", ...activeRoundStyle(form) }}
                >
                  {form.active_round || "Girone di andata"}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setForm({ ...form, active_round_size: null, active_round_weight: null, active_round_color: null })
                }
                className="text-xs text-gold"
              >
                Ripristina lo stile predefinito
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <p className="flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted">
              <Palette size={13} /> Aspetto grafico
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: "classic", label: "Classico", hint: "Card arrotondate, stile attuale", dark: true },
                  { value: "classic-light", label: "Classico Chiaro", hint: "Stesse forme, sfondo bianco", dark: false },
                  { value: "lane", label: "Corsia", hint: "Card a biglietto, hero diagonale", dark: true },
                  { value: "lane-light", label: "Corsia Chiara", hint: "Stesse forme, sfondo bianco", dark: false },
                  { value: "regulation", label: "Regolamento", hint: "Card piatte, badge a cuffia", dark: true },
                  { value: "regulation-light", label: "Regolamento Chiaro", hint: "Stesse forme, sfondo bianco", dark: false },
                  { value: "broadsheet", label: "Broadsheet", hint: "Giornale: serif, nessun box, filetti di testata", dark: true },
                  { value: "broadsheet-light", label: "Broadsheet Chiaro", hint: "Carta bianca, inchiostro nero, stile quotidiano", dark: false },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm({ ...form, theme: opt.value })}
                  className={`rounded-xl border px-3 py-3 text-left transition ${
                    form.theme === opt.value ? "border-primary bg-primary/10" : "border-line bg-surface-raised"
                  }`}
                >
                  <span
                    className={`mb-1.5 inline-block h-3 w-3 rounded-full border ${
                      opt.dark ? "border-line bg-ink" : "border-line bg-white"
                    }`}
                  />
                  <p className="text-sm font-semibold">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{opt.hint}</p>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted">
              Cambia l&apos;aspetto grafico dell&apos;intero sito. Le versioni &quot;Chiaro&quot; hanno le stesse forme
              e gli stessi colori d&apos;accento, solo con sfondo bianco e testo scuro al posto di sfondo nero e
              testo chiaro. Ricorda di premere &quot;Salva impostazioni&quot; qui sotto per rendere effettiva la
              scelta.
            </p>
          </div>

          <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs uppercase tracking-widest text-muted">Colori brand</p>
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] text-muted">Primario (CTA)</label>
                <input
                  type="color"
                  value={form.primary_color ?? "#e10f21"}
                  onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
                  className="h-10 w-full rounded-lg border border-line bg-surface-raised"
                />
              </div>
              <div className="flex-1">
                <label className="mb-1 block text-[11px] text-muted">Oro (podi)</label>
                <input
                  type="color"
                  value={form.secondary_color ?? "#d4af37"}
                  onChange={(e) => setForm({ ...form, secondary_color: e.target.value })}
                  className="h-10 w-full rounded-lg border border-line bg-surface-raised"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
            <p className="mb-1 text-xs uppercase tracking-widest text-muted">
              Informazioni (icona &quot;i&quot;)
            </p>
            <label className="block text-xs text-muted">Testo</label>
            <textarea
              value={form.info_text ?? ""}
              onChange={(e) => setForm({ ...form, info_text: e.target.value })}
              rows={3}
              className="w-full resize-none rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <label className="block text-xs text-muted">Email di contatto (opzionale)</label>
            <input
              type="email"
              value={form.info_email ?? ""}
              onChange={(e) => setForm({ ...form, info_email: e.target.value || null })}
              placeholder="info@esempio.it"
              className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-xs uppercase tracking-widest text-muted">Immagini</p>

          {imageFields.map(({ field, label, hint }) => {
            const url = form[field];
            const busy = busyField === field;
            return (
              <div key={field} className="rounded-xl border border-line bg-surface-raised p-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-ink">
                    {url ? (
                      <Image src={url} alt={label} width={64} height={64} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-[10px] text-muted">Nessuna</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{label}</p>
                    <p className="mb-2 text-[11px] text-muted">{hint}</p>

                    <div className="flex flex-wrap gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11px] font-medium text-muted hover:border-primary hover:text-white">
                        {url ? <Pencil size={12} /> : <Upload size={12} />}
                        {busy ? "Caricamento..." : url ? "Sostituisci" : "Carica"}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={busy}
                          onChange={(e) => handleReplace(field, e.target.files?.[0] ?? null)}
                        />
                      </label>

                      {url && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(field)}
                          className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11px] font-medium text-muted hover:border-primary hover:text-primary disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                          Elimina
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          <Save size={15} /> {saving ? "Salvataggio..." : savedMsg ? "Salvato ✓" : "Salva impostazioni"}
        </button>

        <button
          onClick={handleSignOut}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-line py-2.5 text-sm font-medium text-muted sm:flex-none sm:px-6"
        >
          <LogOut size={15} /> Esci
        </button>
      </div>
    </div>
  );
}
