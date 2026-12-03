"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, Pencil } from "lucide-react";
import { erreurTelephone } from "../lib/crm";

type Coordonnees = { email: string | null; telephone_2: string | null; budget: number | null };
const montant = (valeur: number) => `${new Intl.NumberFormat("fr-FR").format(valeur)} FCFA`;

/** E-mail et second téléphone du contact, budget du dossier : lus et modifiés en ligne (crm_modifier_coordonnees). */
export function CoordonneesDossier({ client, dossierId, contactId, modifiable, refreshKey = 0 }: {
  client: SupabaseClient; dossierId: string; contactId: string; modifiable: boolean; refreshKey?: number;
}) {
  const [valeurs, setValeurs] = useState<Coordonnees | null>(null);
  const [edition, setEdition] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let actif = true;
    void Promise.all([
      client.from("crm_contacts").select("email,telephone_2").eq("id", contactId).maybeSingle(),
      client.from("crm_opportunites").select("budget").eq("id", dossierId).maybeSingle(),
    ]).then(([contact, dossier]) => {
      if (!actif) return;
      if (contact.error || dossier.error) { setMessage(navigator.onLine ? "Coordonnées indisponibles." : "Coordonnées consultables une fois en ligne."); return; }
      setValeurs({ email: contact.data?.email ?? null, telephone_2: contact.data?.telephone_2 ?? null, budget: dossier.data?.budget ?? null });
    });
    return () => { actif = false; };
  }, [client, dossierId, contactId, refreshKey]);

  async function enregistrer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const budgetSaisi = String(form.get("budget") || "").replace(/\s/g, "");
    const suivant: Coordonnees = {
      email: String(form.get("email") || "").trim() || null,
      telephone_2: String(form.get("telephone_2") || "").trim() || null,
      budget: budgetSaisi ? Number(budgetSaisi) : null,
    };
    setEnvoi(true);
    setMessage("");
    const { error } = await client.rpc("crm_modifier_coordonnees", { p_id: dossierId, p_email: suivant.email, p_telephone_2: suivant.telephone_2, p_budget: suivant.budget });
    setEnvoi(false);
    if (error) { setMessage(navigator.onLine ? error.message : "Modification possible une fois en ligne."); return; }
    setValeurs(suivant);
    setEdition(false);
    setMessage("Coordonnées enregistrées.");
  }

  return <div className="detail-block">
    <small>COORDONNÉES ET BUDGET</small>
    {message && <p className="field-help" role="status">{message}</p>}
    {valeurs && !edition && <>
      <p>{valeurs.telephone_2 ? <a href={`tel:${valeurs.telephone_2}`}>Téléphone 2 : {valeurs.telephone_2}</a> : "Téléphone 2 : —"}</p>
      <p>{valeurs.email ? <a href={`mailto:${valeurs.email}`}>{valeurs.email}</a> : "E-mail : —"}</p>
      <p>Budget : {valeurs.budget !== null ? montant(valeurs.budget) : "—"}</p>
      {modifiable && <button type="button" className="text-action" onClick={() => { setMessage(""); setEdition(true); }}><Pencil size={15} /> Modifier</button>}
    </>}
    {valeurs && edition && <form className="new-form" onSubmit={(event) => void enregistrer(event)}>
      <label className="field">Téléphone 2<input name="telephone_2" type="tel" inputMode="tel" defaultValue={valeurs.telephone_2 ?? ""} onInput={(event) => event.currentTarget.setCustomValidity(erreurTelephone(event.currentTarget.value) ?? "")} /></label>
      <label className="field">E-mail<input name="email" type="email" defaultValue={valeurs.email ?? ""} /></label>
      <label className="field">Budget (FCFA)<input name="budget" type="number" min="0" step="1000" inputMode="numeric" defaultValue={valeurs.budget ?? ""} /></label>
      <div className="flow-actions"><button type="button" className="secondary-button" onClick={() => setEdition(false)}>Annuler</button><button className="primary-button" disabled={envoi}>Enregistrer <Check size={17} /></button></div>
    </form>}
  </div>;
}
