"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, ArrowRight, Check, CopyX, Users, X } from "lucide-react";
import { cleDePaire, ficheConseillee, fichesDe, RAISONS_DOUBLON, type FicheDoublon, type PaireDoublon, type Vague } from "../lib/doublons";

const ETAPES: Record<string, string> = {
  nouveau: "Nouveau", contacte: "Contact établi", rdv: "Rendez-vous", proposition: "Proposition",
  negociation: "Négociation", gagne: "Gagné", perdu: "Perdu", reporte: "Vivier",
};
const date = (iso: string | null) => iso ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Abidjan" }).format(new Date(iso)) : "—";
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/**
 * Vague de nettoyage des doublons. Pendant la vague, l'agent voit ses doublons dès la connexion et
 * choisit la fiche à garder ; l'autre est fusionnée puis supprimée. Le responsable traite les doublons
 * partagés entre deux agents, à tout moment, et ouvre ou ferme la vague.
 */
export function Doublons({ client, organisationId, utilisateurId, manager, agents, bandeau, onFusion }: {
  client: SupabaseClient; organisationId: string; utilisateurId: string; manager: boolean;
  agents: { user_id: string; nom: string }[]; bandeau: boolean; onFusion: () => void;
}) {
  const [vague, setVague] = useState<Vague | null>(null);
  const [paires, setPaires] = useState<PaireDoublon[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ton: "ok" | "erreur"; texte: string } | null>(null);

  const charger = useCallback(async () => {
    const [v, p] = await Promise.all([
      client.rpc("crm_vague_doublons", { p_organisation_id: organisationId }),
      client.rpc("crm_doublons_a_traiter", { p_organisation_id: organisationId, p_tout: manager }),
    ]);
    // Base pas encore à jour ou réseau coupé : on n'affiche rien plutôt qu'une erreur.
    if (v.error || p.error) return;
    setVague(((v.data ?? []) as Vague[])[0] ?? null);
    setPaires((p.data ?? []) as PaireDoublon[]);
  }, [client, organisationId, manager]);

  useEffect(() => { void charger(); }, [charger]);

  // Agent : ses paires, seulement pendant la vague (hors vague, il ne peut rien fusionner).
  // Responsable : les paires partagées entre deux agents et les siennes ; il suit le reste en nombre.
  const visibles = useMemo(() => manager
    ? paires.filter((p) => p.partage || (p.a_owner_id === utilisateurId && p.b_owner_id === utilisateurId))
    : vague ? paires : [], [paires, vague, manager, utilisateurId]);
  const chezAgents = manager ? paires.length - visibles.length : 0;

  // À la connexion : la fenêtre s'ouvre une fois par session si la vague est en cours et qu'il reste des
  // doublons. Mémorisé pour ne pas la rouvrir à chaque retour sur l'accueil.
  useEffect(() => {
    if (!vague || visibles.length === 0) return;
    const cle = `doublons-proposes:${vague.id}`;
    try { if (sessionStorage.getItem(cle)) return; sessionStorage.setItem(cle, "1"); } catch { /* navigation privée */ }
    setOuvert(true);
  }, [vague, visibles.length]);

  async function executer(cle: string, action: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    setOccupe(cle);
    setMessage(null);
    const { error } = await action();
    setOccupe(null);
    if (error) { setMessage({ ton: "erreur", texte: error.message }); return; }
    setMessage({ ton: "ok", texte: ok });
    await charger();
    onFusion();
  }

  const garder = (p: PaireDoublon, garde: FicheDoublon, supprimee: FicheDoublon, agent: string | null) =>
    executer(cleDePaire(p), () => client.rpc("crm_fusionner_contacts", {
      p_garder: garde.id, p_supprimer: supprimee.id, p_agent: p.partage ? agent : null,
    }), `« ${garde.nom} » gardée. Les dossiers et l’historique de « ${supprimee.nom} » y sont réunis.`);
  const ecarter = (p: PaireDoublon) => executer(cleDePaire(p),
    () => client.rpc("crm_ecarter_doublon", { p_contact_a: p.contact_a, p_contact_b: p.contact_b }),
    "Noté : ce sont deux personnes différentes. Cette paire ne sera plus proposée.");
  const ouvrirVague = () => executer("vague", () => client.rpc("crm_ouvrir_vague_doublons", { p_organisation_id: organisationId, p_jours: 7 }),
    "Vague ouverte pour 7 jours : chaque agent verra ses doublons à sa prochaine connexion.");
  const fermerVague = () => executer("vague", () => client.rpc("crm_fermer_vague_doublons", { p_organisation_id: organisationId }),
    "Vague fermée : les agents ne peuvent plus supprimer de fiche.");

  const aSuivre = visibles.length > 0 || (manager && (!!vague || chezAgents > 0));
  const suivi = [vague ? `Vague de nettoyage jusqu’au ${date(vague.fin_at)}` : manager ? "Aucune vague en cours" : "", chezAgents ? `${pluriel(chezAgents, "doublon")} chez les agents` : ""].filter(Boolean).join(" · ");
  if ((!bandeau || !aSuivre) && !ouvert) return null;

  return <>
    {bandeau && aSuivre && <button className="sans-suite-cta doublons-cta" onClick={() => setOuvert(true)}>
      <span className="sans-suite-icone"><CopyX size={20} /></span>
      <span>
        <strong>{visibles.length ? pluriel(visibles.length, "doublon") + " à traiter" : "Doublons"}</strong>
        <small>{suivi}</small>
      </span>
      <ArrowRight size={18} />
    </button>}

    {ouvert && <div className="sheet-backdrop" onClick={() => setOuvert(false)}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Doublons à traiter" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <button className="icon-button" onClick={() => setOuvert(false)} aria-label="Retour"><ArrowLeft size={20} /></button>
          <span>DOUBLONS À TRAITER</span>
          <button className="icon-button" onClick={() => setOuvert(false)} aria-label="Fermer"><X size={20} /></button>
        </div>
        <div className="sheet-body">
          <h2>Une personne, une fiche</h2>
          <p>{vague
            ? <>Jusqu’au <strong>{date(vague.fin_at)}</strong>, vous pouvez exceptionnellement supprimer vos fiches en double. Pour chaque paire, gardez la bonne fiche : les dossiers, échanges et actions de l’autre y sont réunis, puis elle est supprimée.</>
            : "Doublons partagés entre deux agents : choisissez la fiche à garder et l’agent qui la suit."}</p>

          {manager && <div className="doublons-vague">
            {vague
              ? <><span>Vague en cours jusqu’au {date(vague.fin_at)}{chezAgents ? ` · ${pluriel(chezAgents, "doublon")} encore chez les agents` : ""}</span><button type="button" className="text-action" disabled={!!occupe} onClick={() => void fermerVague()}>Fermer la vague</button></>
              : <><span>Aucune vague en cours{chezAgents ? ` · ${pluriel(chezAgents, "doublon")} chez les agents` : ""}.</span><button type="button" className="text-action" disabled={!!occupe} onClick={() => void ouvrirVague()}>Ouvrir une vague de 7 jours</button></>}
          </div>}

          {message && <div className={`vt-feedback ${message.ton}`} role="status">{message.texte}</div>}

          {visibles.length === 0
            ? <p className="doublons-vide"><Check size={16} /> Aucun doublon à traiter.</p>
            : visibles.map((p) => <PaireCarte key={cleDePaire(p)} paire={p} agents={agents} occupe={occupe === cleDePaire(p)} desactive={!!occupe}
              onGarder={(garde, supprimee, agent) => void garder(p, garde, supprimee, agent)} onEcarter={() => void ecarter(p)} />)}
        </div>
      </section>
    </div>}
  </>;
}

function PaireCarte({ paire, agents, occupe, desactive, onGarder, onEcarter }: {
  paire: PaireDoublon; agents: { user_id: string; nom: string }[]; occupe: boolean; desactive: boolean;
  onGarder: (garde: FicheDoublon, supprimee: FicheDoublon, agent: string | null) => void; onEcarter: () => void;
}) {
  const [a, b] = fichesDe(paire);
  const conseillee = ficheConseillee(paire);
  const [choix, setChoix] = useState<string | null>(null);
  const garde = choix === a.id ? a : choix === b.id ? b : null;
  const supprimee = garde ? (garde.id === a.id ? b : a) : null;
  const [agent, setAgent] = useState<string>("");
  const agentFinal = agent || garde?.ownerId || "";

  return <article className="doublon-paire">
    <div className="doublon-raison"><Users size={14} /> {RAISONS_DOUBLON[paire.raison]}{paire.partage && <b> · deux agents</b>}</div>
    <div className="doublon-fiches">
      {[a, b].map((f) => <div key={f.id} className={`doublon-fiche${choix === f.id ? " choisie" : ""}`}>
        <strong>{f.nom}{f.id === conseillee && <small className="doublon-conseil">Conseillée</small>}</strong>
        <span>{f.telephones}</span>
        <span>{f.agent ?? "Sans agent"} · créée le {date(f.creeLe)}</span>
        <span>{f.dossiers ? `${pluriel(f.dossiers, "dossier")} (${f.etapes.map((e) => ETAPES[e] ?? e).join(", ")})` : "Aucun dossier"}</span>
        <span>Dernier échange : {date(f.dernierEchange)}</span>
        <button type="button" className={choix === f.id ? "primary-button" : "secondary-button"} disabled={desactive} onClick={() => setChoix(choix === f.id ? null : f.id)}>
          {choix === f.id ? <><Check size={16} /> Fiche à garder</> : "Garder cette fiche"}
        </button>
      </div>)}
    </div>

    {garde && supprimee && <div className="doublon-confirmation">
      {paire.partage && <label className="field">Agent qui garde la fiche et ses dossiers
        <select value={agentFinal} onChange={(event) => setAgent(event.target.value)} disabled={desactive}>
          {!agentFinal && <option value="" disabled>Choisir un agent</option>}
          {agents.map((x) => <option key={x.user_id} value={x.user_id}>{x.nom}</option>)}
        </select>
      </label>}
      <p>« {supprimee.nom} » sera supprimée. {supprimee.dossiers ? `Ses ${pluriel(supprimee.dossiers, "dossier")} passent sur « ${garde.nom} ».` : "Elle n’a aucun dossier."}</p>
      <button type="button" className="primary-button" disabled={desactive || (paire.partage && !agentFinal)}
        onClick={() => onGarder(garde, supprimee, paire.partage ? agentFinal : null)}>
        {occupe ? "Fusion…" : `Garder « ${garde.nom} » et supprimer l’autre`}
      </button>
    </div>}

    <button type="button" className="text-action" disabled={desactive} onClick={onEcarter}>Ce sont deux personnes différentes</button>
  </article>;
}
