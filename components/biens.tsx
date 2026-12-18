"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Building2, FileCheck2, Plus, Send, UserRound, X } from "lucide-react";
import {
  DISPONIBILITES, ETAPES_BIEN, MANDATS, PIECES, TYPES_BIEN, etatPublication, filtrerBiens, prixAffiche,
  type BienListe, type FiltreBiens, type TypePiece,
} from "../lib/registre-biens";

const TRABAD = "bb05b6ec-8936-41aa-96a4-dbdec4416914";
const date = (iso: string | null | undefined, heure = false) => iso ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", ...(heure ? { timeStyle: "short" } : {}), timeZone: "Africa/Abidjan" }).format(new Date(iso)) : "—";
const lieu = (b: { quartier?: string | null; commune?: string | null; ville?: string | null }) => [b.quartier, b.commune, b.ville].filter(Boolean).join(", ");
const nombre = (v: string) => v.replace(/\s/g, "");
const chiffreValide = (v: string) => !nombre(v) || /^\d+([.,]\d+)?$/.test(nombre(v));
type Agent = { user_id: string; nom: string };
type Retour = { ton: "ok" | "erreur"; texte: string } | null;

const ONGLETS: [FiltreBiens, string][] = [["miens", "Mes biens"], ["tous", "Tous"], ["a_publier", "À publier"], ["en_ligne", "En ligne"], ["archives", "Archivés"]];

function Pastille({ b }: { b: Pick<BienListe, "publication" | "publication_demandee_at" | "renvoi_commentaire"> }) {
  const classe = b.publication === "publie" ? "on" : b.publication_demandee_at || b.renvoi_commentaire ? "warn" : "";
  return <span className={`vt-pill static ${classe}`}>{etatPublication(b)}</span>;
}

/**
 * Registre des biens dans l'app terrain (même règles que Loc Manager, /biens) : l'agent ajoute un bien,
 * suit son mandat, ses papiers et son étape, puis demande sa publication ; la vitrine publie ; le responsable
 * réattribue. Les droits sont vérifiés par la base (fonctions biens_*).
 */
export function Biens({ client, utilisateurId, manager, agents, enLigne }: {
  client: SupabaseClient; utilisateurId: string; manager: boolean; agents: Agent[]; enLigne: boolean;
}) {
  const [biens, setBiens] = useState<BienListe[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [filtre, setFiltre] = useState<FiltreBiens>("miens");
  const [texte, setTexte] = useState("");
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);

  const charger = useCallback(async () => {
    const { data, error } = await client.rpc("biens_liste");
    if (error) setErreur(error.message); else { setErreur(""); setBiens((data ?? []) as BienListe[]); }
    setChargement(false);
  }, [client]);
  useEffect(() => { if (enLigne) void charger(); else setChargement(false); }, [charger, enLigne]);
  const visibles = useMemo(() => filtrerBiens(biens, filtre, utilisateurId, texte), [biens, filtre, utilisateurId, texte]);

  return <>
    <div className="page-title"><p className="eyebrow">REGISTRE</p><h1>Biens</h1><p>Biens à vendre ou à louer confiés à l’agence, publiés ou non.</p></div>
    {!enLigne && <div className="vt-feedback info">Le registre des biens nécessite le réseau.</div>}
    {enLigne && <button type="button" className="primary-button" onClick={() => setAjout(true)}><Plus size={17} /> Ajouter un bien</button>}
    <div className="vt-badges" style={{ marginTop: 14 }}>
      {ONGLETS.map(([k, t]) => <button key={k} type="button" className={filtre === k ? "active" : ""} onClick={() => setFiltre(k)}>{t} · {filtrerBiens(biens, k, utilisateurId).length}</button>)}
    </div>
    <label className="field" style={{ marginTop: 12 }}><input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Référence, titre, quartier…" /></label>
    {erreur && <div className="vt-feedback erreur">{erreur}</div>}
    {chargement ? <p className="field-help">Chargement…</p>
      : !visibles.length ? <div className="empty vt-empty"><span className="vt-empty-icon"><Building2 size={22} /></span><strong>Aucun bien ici</strong><p>{filtre === "miens" ? "Ajoutez un bien qu’un propriétaire vous confie." : "Rien dans cette liste."}</p></div>
      : <div className="vt-grid" style={{ marginTop: 12 }}>{visibles.map((b) => (
        <button key={b.bien_id} type="button" className="vt-card" onClick={() => setOuvert(b.bien_id)}>
          {b.photo && <span className="vt-card-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={client.storage.from("site-medias").getPublicUrl(b.photo).data.publicUrl} alt="" />
          </span>}
          <span style={{ display: "grid", gap: 5, padding: 14 }}>
            <span style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, color: "#708099" }}><span>{b.reference}</span><Pastille b={b} /></span>
            <strong>{b.titre}</strong>
            <span style={{ fontSize: 12, color: "#60718a" }}>{lieu(b) || "Lieu non renseigné"} · {prixAffiche(b)}</span>
            <span style={{ fontSize: 12, color: "#60718a" }}>{ETAPES_BIEN[b.etape as keyof typeof ETAPES_BIEN] ?? b.etape}{b.mandat_type ? ` · mandat ${MANDATS[b.mandat_type].toLowerCase()}` : ""}{b.pieces.length ? ` · ${b.pieces.map((p) => p.libelle).join(", ")}` : ""}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#8b99af" }}><UserRound size={13} /> {b.agent_nom ?? "Sans agent"}{b.demandes_site ? ` · ${b.demandes_site} demande${b.demandes_site > 1 ? "s" : ""} du site` : ""}</span>
          </span>
        </button>))}</div>}
    {ajout && <AjoutBien client={client} agents={agents} manager={manager} onFerme={() => setAjout(false)} onAjoute={(id) => { setAjout(false); void charger(); setOuvert(id); }} />}
    {ouvert && <FicheBien client={client} bienId={ouvert} agents={agents} onFerme={() => setOuvert(null)} onChange={() => void charger()} />}
  </>;
}

function Panneau({ titre, onFerme, children }: { titre: string; onFerme: () => void; children: React.ReactNode }) {
  return <div className="sheet-backdrop" onClick={onFerme}>
    <section className="sheet" role="dialog" aria-modal="true" aria-label={titre} onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <div className="sheet-head"><span>{titre.toUpperCase()}</span><button type="button" className="icon-button" onClick={onFerme} aria-label="Fermer"><X size={19} /></button></div>
      <div className="sheet-body">{children}</div>
    </section>
  </div>;
}

type Annonce = { categorie: string; type_bien: string; titre: string; quartier: string; commune: string; ville: string; prix: string; prix_sur_demande: boolean; surface: string; chambres: string; description: string };
const annonceVide: Annonce = { categorie: "vente", type_bien: "", titre: "", quartier: "", commune: "", ville: "Abidjan", prix: "", prix_sur_demande: false, surface: "", chambres: "", description: "" };
const versAnnonce = (a: Annonce, nouveau: boolean) => ({
  ...(nouveau ? { categorie: a.categorie } : {}), type_bien: a.type_bien, titre: a.titre, quartier: a.quartier, commune: a.commune, ville: a.ville,
  prix: a.prix_sur_demande ? "" : nombre(a.prix), prix_sur_demande: a.prix_sur_demande, surface: nombre(a.surface).replace(",", "."), chambres: nombre(a.chambres), description: a.description,
});

function ChampsAnnonce({ a, set, nouveau }: { a: Annonce; set: (a: Annonce) => void; nouveau: boolean }) {
  const m = (k: keyof Annonce) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set({ ...a, [k]: e.target.value });
  return <div style={{ display: "grid", gap: 12 }}>
    {nouveau && <label className="field">Opération<select value={a.categorie} onChange={m("categorie")}><option value="vente">Vente</option><option value="location">Location</option></select></label>}
    <label className="field">Type de bien<select value={a.type_bien} onChange={m("type_bien")}><option value="">Choisir…</option>{TYPES_BIEN.map((t) => <option key={t}>{t}</option>)}
      {a.type_bien && !(TYPES_BIEN as readonly string[]).includes(a.type_bien) && <option value={a.type_bien}>{a.type_bien} (ancien type)</option>}</select></label>
    <label className="field">Titre (facultatif)<input value={a.titre} onChange={m("titre")} maxLength={120} placeholder={`${a.type_bien || "Type"} · ${a.quartier || a.commune || a.ville || "lieu"}`} /></label>
    <label className="field">Quartier<input value={a.quartier} onChange={m("quartier")} /></label>
    <label className="field">Commune<input value={a.commune} onChange={m("commune")} /></label>
    <label className="field">Ville<input value={a.ville} onChange={m("ville")} /></label>
    <label className="field">Prix affiché (F)<input inputMode="numeric" value={a.prix} onChange={m("prix")} disabled={a.prix_sur_demande} /></label>
    <label className="field" style={{ display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" style={{ width: "auto", minHeight: 0 }} checked={a.prix_sur_demande} onChange={(e) => set({ ...a, prix_sur_demande: e.target.checked })} /> Prix sur demande</label>
    <label className="field">Surface (m²)<input inputMode="decimal" value={a.surface} onChange={m("surface")} /></label>
    <label className="field">Chambres<input inputMode="numeric" value={a.chambres} onChange={m("chambres")} /></label>
    <label className="field">Description<textarea rows={4} value={a.description} onChange={m("description")} maxLength={5000} /></label>
  </div>;
}

function AjoutBien({ client, agents, manager, onFerme, onAjoute }: { client: SupabaseClient; agents: Agent[]; manager: boolean; onFerme: () => void; onAjoute: (id: string) => void }) {
  const [a, setA] = useState<Annonce>(annonceVide);
  const [v, setV] = useState({ nom: "", telephone: "", plancher: "", agent: "" });
  const [occupe, setOccupe] = useState(false);
  const [retour, setRetour] = useState<Retour>(null);
  async function ajouter() {
    if (!a.type_bien) return setRetour({ ton: "erreur", texte: "Choisissez le type de bien." });
    if (![a.prix, a.surface, a.chambres, v.plancher].every(chiffreValide)) return setRetour({ ton: "erreur", texte: "Prix, surface et chambres : des chiffres seulement." });
    setOccupe(true);
    const { data, error } = await client.rpc("biens_creer", {
      p_annonce: versAnnonce(a, true),
      p_interne: { vendeur_nom: v.nom, vendeur_telephone: v.telephone, prix_plancher: nombre(v.plancher), ...(manager ? { agent_id: v.agent } : {}) },
    });
    setOccupe(false);
    if (error) return setRetour({ ton: "erreur", texte: error.message });
    onAjoute(data as string);
  }
  return <Panneau titre="Ajouter un bien" onFerme={onFerme}>
    <p>Il entre non publié. Demandez ensuite sa publication : la vitrine complète l’annonce, ajoute les photos et la met en ligne.</p>
    <ChampsAnnonce a={a} set={setA} nouveau />
    <h3>Interne (jamais publié)</h3>
    <div style={{ display: "grid", gap: 12 }}>
      <label className="field">Vendeur / bailleur<input value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} /></label>
      <label className="field">Son téléphone<input inputMode="tel" value={v.telephone} onChange={(e) => setV({ ...v, telephone: e.target.value })} /></label>
      <label className="field">Prix plancher (F)<input inputMode="numeric" value={v.plancher} onChange={(e) => setV({ ...v, plancher: e.target.value })} /></label>
      {manager && <label className="field">Agent du bien<select value={v.agent} onChange={(e) => setV({ ...v, agent: e.target.value })}><option value="">Aucun</option>{agents.map((x) => <option key={x.user_id} value={x.user_id}>{x.nom}</option>)}</select></label>}
    </div>
    {retour && <div className={`vt-feedback ${retour.ton}`} role="status">{retour.texte}</div>}
    <button type="button" className="primary-button" style={{ marginTop: 16 }} disabled={occupe} onClick={() => void ajouter()}>{occupe ? "Ajout…" : "Ajouter le bien"}</button>
  </Panneau>;
}

type Fiche = {
  annonce: Record<string, any>; photos: string[]; agent_id: string | null; agent_nom: string | null; etape: string;
  publication_demandee_at: string | null; renvoi_commentaire: string | null; interne_visible: boolean; modifiable: boolean; vitrine: boolean; responsable: boolean;
  interne: { dossier_id: string | null; dossier_contact: string | null; vendeur_nom: string | null; vendeur_telephone: string | null; prix_plancher: number | null } | null;
  mandats: { id: string; type: keyof typeof MANDATS; debut: string; fin: string | null; commission_pct: number | null; commission_montant: number | null }[];
  pieces: { type: TypePiece; statut: "indiquee" | "verifiee"; verifie_par: string | null }[];
  historique: { type: string; details: string | null; le: string; auteur: string | null }[];
  demandes_site: { nom: string; telephone: string; le: string; type: string; statut: string }[] | number;
};

function FicheBien({ client, bienId, agents, onFerme, onChange }: { client: SupabaseClient; bienId: string; agents: Agent[]; onFerme: () => void; onChange: () => void }) {
  const [f, setF] = useState<Fiche | null>(null);
  const [retour, setRetour] = useState<Retour>(null);
  const [occupe, setOccupe] = useState(false);
  const [annonce, setAnnonce] = useState<Annonce | null>(null);
  const [interne, setInterne] = useState({ vendeur_nom: "", vendeur_telephone: "", prix_plancher: "" });
  const [mandat, setMandat] = useState<{ type: string; debut: string; fin: string; pct: string } | null>(null);
  const [demande, setDemande] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [dossiers, setDossiers] = useState<{ id: string; libelle: string }[]>([]);

  const charger = useCallback(async () => {
    const { data, error } = await client.rpc("biens_fiche", { p_bien_id: bienId });
    if (error) return setRetour({ ton: "erreur", texte: error.message });
    const x = data as Fiche; const b = x.annonce;
    setF(x);
    setAnnonce({ categorie: b.categorie, type_bien: b.type_bien ?? "", titre: b.titre ?? "", quartier: b.quartier ?? "", commune: b.commune ?? "", ville: b.ville ?? "",
      prix: b.prix == null ? "" : String(b.prix), prix_sur_demande: !!b.prix_sur_demande, surface: b.surface == null ? "" : String(b.surface), chambres: b.chambres == null ? "" : String(b.chambres), description: b.description ?? "" });
    setInterne({ vendeur_nom: x.interne?.vendeur_nom ?? "", vendeur_telephone: x.interne?.vendeur_telephone ?? "", prix_plancher: x.interne?.prix_plancher == null ? "" : String(x.interne.prix_plancher) });
  }, [client, bienId]);
  useEffect(() => { void charger(); }, [charger]);

  async function agir(action: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>, ok: string | ((d: unknown) => string)) {
    setOccupe(true); setRetour(null);
    const { error, data } = await action();
    setOccupe(false);
    if (error) { setRetour({ ton: "erreur", texte: error.message }); return false; }
    setRetour({ ton: "ok", texte: typeof ok === "function" ? ok(data) : ok });
    await charger(); onChange();
    return true;
  }

  useEffect(() => {
    const t = recherche.trim();
    if (t.length < 3) { setDossiers([]); return; }
    const minuteur = setTimeout(async () => {
      const motif = `%${t.replace(/[%_,()]/g, " ")}%`;
      const c = await client.from("crm_contacts").select("id,nom,telephone").eq("organisation_id", TRABAD).or(`nom.ilike.${motif},telephone.ilike.${motif}`).limit(10);
      const ids = (c.data ?? []).map((x) => x.id);
      if (!ids.length) { setDossiers([]); return; }
      const o = await client.from("crm_opportunites").select("id,contact_id,etape,type_bien").in("contact_id", ids).limit(20);
      setDossiers((o.data ?? []).map((d) => { const ct = c.data!.find((x) => x.id === d.contact_id); return { id: d.id, libelle: `${ct?.nom ?? "?"} · ${ct?.telephone ?? ""}${d.type_bien ? ` · ${d.type_bien}` : ""}` }; }));
    }, 300);
    return () => clearTimeout(minuteur);
  }, [recherche, client]);

  if (!f || !annonce) return <Panneau titre="Bien" onFerme={onFerme}>{retour ? <div className={`vt-feedback ${retour.ton}`}>{retour.texte}</div> : <p>Chargement…</p>}</Panneau>;
  const b = f.annonce;
  const enLigne = b.publication === "publie";
  const demandes = Array.isArray(f.demandes_site) ? f.demandes_site : null;

  return <Panneau titre={b.reference} onFerme={onFerme}>
    <h2>{b.titre}</h2>
    <p>{b.categorie === "vente" ? "Vente" : "Location"} · {lieu(b) || "lieu non renseigné"} · {prixAffiche(b as BienListe)}</p>
    <p><Pastille b={{ publication: b.publication, publication_demandee_at: f.publication_demandee_at, renvoi_commentaire: f.renvoi_commentaire }} /> · {f.photos.length} photo{f.photos.length > 1 ? "s" : ""}</p>
    {retour && <div className={`vt-feedback ${retour.ton}`} role="status">{retour.texte}</div>}
    {f.renvoi_commentaire && <div className="vt-feedback erreur">Renvoyé par la vitrine : {f.renvoi_commentaire}</div>}
    {f.modifiable && demande === null && <button type="button" className="primary-button" style={{ marginTop: 12 }} disabled={occupe} onClick={() => setDemande("")}><Send size={16} /> {enLigne ? "Demander une modification de l’annonce" : f.publication_demandee_at ? "Relancer la demande" : "Demander la publication"}</button>}
    {demande !== null && <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
      <label className="field">Message pour la vitrine (facultatif)<textarea rows={3} value={demande} onChange={(e) => setDemande(e.target.value)} maxLength={500} /></label>
      <button type="button" className="primary-button" disabled={occupe} onClick={async () => { if (await agir(() => client.rpc("biens_demander_publication", { p_bien_id: bienId, p_message: demande }),
        (d) => { const manque = (d as string[] | null) ?? []; return manque.length ? `Demande envoyée. La vitrine devra compléter : ${manque.join(", ")}.` : "Demande envoyée à la vitrine."; })) setDemande(null); }}>Envoyer à la vitrine</button>
      <button type="button" className="text-action" onClick={() => setDemande(null)}>Annuler</button>
    </div>}

    <h3>Suivi</h3>
    <div style={{ display: "grid", gap: 12 }}>
      <label className="field">Agent du bien{f.responsable
        ? <select value={f.agent_id ?? ""} disabled={occupe} onChange={(e) => void agir(() => client.rpc("biens_reattribuer", { p_bien_id: bienId, p_agent_id: e.target.value || null }), enLigne ? "Bien réattribué ; le contact de l’annonce a suivi." : "Bien réattribué.")}>
          <option value="">Aucun</option>{agents.map((x) => <option key={x.user_id} value={x.user_id}>{x.nom}</option>)}
          {f.agent_id && !agents.some((x) => x.user_id === f.agent_id) && <option value={f.agent_id}>{f.agent_nom ?? "Agent inactif"}</option>}</select>
        : <span>{f.agent_nom ?? "Aucun"}</span>}</label>
      <label className="field">Étape{f.modifiable
        ? <select value={f.etape} disabled={occupe} onChange={(e) => void agir(() => client.rpc("biens_modifier", { p_bien_id: bienId, p_annonce: {}, p_interne: { etape: e.target.value } }), "Étape enregistrée.")}>{Object.entries(ETAPES_BIEN).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        : <span>{ETAPES_BIEN[f.etape as keyof typeof ETAPES_BIEN] ?? f.etape}</span>}</label>
      <label className="field">Disponibilité{(f.vitrine || f.responsable || (f.modifiable && !enLigne))
        ? <select value={b.statut} disabled={occupe} onChange={(e) => void agir(() => client.rpc("biens_modifier", { p_bien_id: bienId, p_annonce: { statut: e.target.value } }), e.target.value === "archive" ? "Bien archivé." : "Disponibilité enregistrée.")}>
          {Object.entries(DISPONIBILITES).filter(([k]) => k !== "archive" || f.vitrine || f.responsable || b.statut === "archive").map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        : <span>{DISPONIBILITES[b.statut as keyof typeof DISPONIBILITES] ?? b.statut}</span>}</label>
    </div>

    {f.interne_visible && f.interne && <>
      <h3>Interne (jamais publié)</h3>
      <div style={{ display: "grid", gap: 12 }}>
        <label className="field">Vendeur / bailleur<input disabled={!f.modifiable} value={interne.vendeur_nom} onChange={(e) => setInterne({ ...interne, vendeur_nom: e.target.value })} /></label>
        <label className="field">Son téléphone<input disabled={!f.modifiable} inputMode="tel" value={interne.vendeur_telephone} onChange={(e) => setInterne({ ...interne, vendeur_telephone: e.target.value })} /></label>
        <label className="field">Prix plancher (F)<input disabled={!f.modifiable} inputMode="numeric" value={interne.prix_plancher} onChange={(e) => setInterne({ ...interne, prix_plancher: e.target.value })} /></label>
        {f.modifiable && <button type="button" className="secondary-button" disabled={occupe || !chiffreValide(interne.prix_plancher)} onClick={() => void agir(() => client.rpc("biens_modifier", { p_bien_id: bienId, p_annonce: {}, p_interne: { ...interne, prix_plancher: nombre(interne.prix_plancher) } }), "Fiche interne enregistrée.")}>Enregistrer</button>}
        <p className="field-help">Dossier du CRM : {f.interne.dossier_contact ?? "aucun (facultatif)"}{f.modifiable && f.interne.dossier_id && <> · <button type="button" className="text-action" disabled={occupe} onClick={() => void agir(() => client.rpc("biens_modifier", { p_bien_id: bienId, p_annonce: {}, p_interne: { dossier_id: "" } }), "Dossier détaché.")}>Détacher</button></>}</p>
        {f.modifiable && <label className="field">Lier un dossier<input placeholder="Nom ou téléphone du contact" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></label>}
        {dossiers.map((d) => <button key={d.id} type="button" className="secondary-button" disabled={occupe} onClick={async () => { if (await agir(() => client.rpc("biens_modifier", { p_bien_id: bienId, p_annonce: {}, p_interne: { dossier_id: d.id } }), "Dossier lié.")) { setRecherche(""); setDossiers([]); } }}>{d.libelle}</button>)}
      </div>
    </>}

    <h3>Mandat</h3>
    {!f.mandats.length && !mandat && <p className="field-help">Aucun mandat enregistré.</p>}
    {f.mandats.map((x) => <p key={x.id} className="field-help"><strong>{MANDATS[x.type]}</strong> · du {date(x.debut)}{x.fin ? ` au ${date(x.fin)}` : ""}{x.commission_pct != null ? ` · ${x.commission_pct} %` : ""}</p>)}
    {f.modifiable && !mandat && <button type="button" className="text-action" onClick={() => setMandat({ type: "simple", debut: new Date().toISOString().slice(0, 10), fin: "", pct: "" })}><Plus size={15} /> Enregistrer un mandat</button>}
    {mandat && <div style={{ display: "grid", gap: 12 }}>
      <label className="field">Type<select value={mandat.type} onChange={(e) => setMandat({ ...mandat, type: e.target.value })}>{Object.entries(MANDATS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <label className="field">Début<input type="date" value={mandat.debut} onChange={(e) => setMandat({ ...mandat, debut: e.target.value })} /></label>
      <label className="field">Fin (facultatif)<input type="date" value={mandat.fin} onChange={(e) => setMandat({ ...mandat, fin: e.target.value })} /></label>
      <label className="field">Commission (%)<input inputMode="decimal" value={mandat.pct} onChange={(e) => setMandat({ ...mandat, pct: e.target.value })} /></label>
      <button type="button" className="primary-button" disabled={occupe || !mandat.debut || !chiffreValide(mandat.pct)} onClick={async () => { if (await agir(() => client.rpc("biens_ajouter_mandat", { p_bien_id: bienId, p_type: mandat.type, p_debut: mandat.debut, p_fin: mandat.fin || null, p_commission_pct: nombre(mandat.pct) ? Number(nombre(mandat.pct).replace(",", ".")) : null }), "Mandat enregistré.")) setMandat(null); }}>Enregistrer le mandat</button>
      <button type="button" className="text-action" onClick={() => setMandat(null)}>Annuler</button>
    </div>}

    <h3><FileCheck2 size={16} /> Papiers</h3>
    <p className="field-help">Le site ne mentionne que les papiers indiqués ici.</p>
    <div style={{ display: "grid", gap: 10 }}>
      {(Object.keys(PIECES) as TypePiece[]).map((t) => {
        const p = f.pieces.find((x) => x.type === t);
        return <label key={t} className="field">{PIECES[t]}{f.modifiable
          ? <select value={p?.statut ?? ""} disabled={occupe} onChange={(e) => void agir(() => client.rpc("biens_definir_piece", { p_bien_id: bienId, p_type: t, p_statut: e.target.value || null }), "Papier enregistré.")}>
            <option value="">Non indiqué</option><option value="indiquee">Indiqué</option><option value="verifiee">Vérifié</option></select>
          : <span>{p ? (p.statut === "verifiee" ? "Vérifié" : "Indiqué") : "—"}</span>}</label>;
      })}
    </div>

    <h3>Annonce</h3>
    {(f.vitrine || (f.modifiable && !enLigne))
      ? <><ChampsAnnonce a={annonce} set={setAnnonce} nouveau={false} />
        <button type="button" className="secondary-button" style={{ marginTop: 12 }} disabled={occupe || ![annonce.prix, annonce.surface, annonce.chambres].every(chiffreValide)} onClick={() => void agir(() => client.rpc("biens_modifier", { p_bien_id: bienId, p_annonce: versAnnonce(annonce, false) }), "Annonce enregistrée.")}>Enregistrer l’annonce</button></>
      : <p className="field-help">{enLigne ? "Annonce en ligne : seule la vitrine la modifie. Demandez une modification ci-dessus." : b.description || "Pas de description."}</p>}

    <h3>Demandes reçues par le site</h3>
    {demandes ? (demandes.length ? demandes.map((d, i) => <p key={i} className="field-help">{date(d.le)} · {d.nom} · {d.telephone} · {d.type}</p>) : <p className="field-help">Aucune.</p>)
      : <p className="field-help">{String(f.demandes_site)} demande(s).</p>}

    <h3>Historique</h3>
    {f.historique.map((h, i) => <p key={i} className="field-help">{date(h.le, true)} · {h.details ?? h.type}{h.auteur ? ` — ${h.auteur}` : ""}</p>)}
  </Panneau>;
}
