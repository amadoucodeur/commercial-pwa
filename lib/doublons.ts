// Vague de nettoyage des doublons : types et libellés (copie dans loc-manager, lib/doublons.ts, à garder identique).
// Les règles (détection, droits, fusion) sont dans la base : crm_doublons_a_traiter, crm_fusionner_contacts.

export type Vague = { id: string; ouverte_at: string; fin_at: string };

export type PaireDoublon = {
  contact_a: string; contact_b: string; raison: "meme_numero" | "numero_decale" | "meme_nom"; partage: boolean;
  a_nom: string; a_telephone: string | null; a_telephone_2: string | null; a_owner_id: string | null; a_agent: string | null;
  a_cree_le: string; a_dossiers: number; a_etapes: string | null; a_dernier_echange: string | null;
  b_nom: string; b_telephone: string | null; b_telephone_2: string | null; b_owner_id: string | null; b_agent: string | null;
  b_cree_le: string; b_dossiers: number; b_etapes: string | null; b_dernier_echange: string | null;
};

export type FicheDoublon = {
  id: string; nom: string; telephones: string; ownerId: string | null; agent: string | null;
  creeLe: string; dossiers: number; etapes: string[]; dernierEchange: string | null;
};

export const RAISONS_DOUBLON: Record<PaireDoublon["raison"], string> = {
  meme_numero: "Même numéro",
  numero_decale: "Numéro mal saisi (décalé)",
  meme_nom: "Même nom",
};

export function fichesDe(p: PaireDoublon): [FicheDoublon, FicheDoublon] {
  const fiche = (c: "a" | "b"): FicheDoublon => ({
    id: c === "a" ? p.contact_a : p.contact_b,
    nom: p[`${c}_nom`],
    telephones: [p[`${c}_telephone`], p[`${c}_telephone_2`]].filter(Boolean).join(" · ") || "Sans numéro",
    ownerId: p[`${c}_owner_id`], agent: p[`${c}_agent`], creeLe: p[`${c}_cree_le`],
    dossiers: p[`${c}_dossiers`], etapes: (p[`${c}_etapes`] ?? "").split(",").filter(Boolean),
    dernierEchange: p[`${c}_dernier_echange`],
  });
  return [fiche("a"), fiche("b")];
}

/** Fiche proposée à garder : celle qui a un dossier en cours, puis le plus de dossiers, puis le dernier échange, puis la plus ancienne. */
export function ficheConseillee(p: PaireDoublon): string {
  const [a, b] = fichesDe(p);
  const enCours = (f: FicheDoublon) => f.etapes.some((e) => e !== "perdu" && e !== "gagne");
  if (enCours(a) !== enCours(b)) return enCours(a) ? a.id : b.id;
  if (a.dossiers !== b.dossiers) return a.dossiers > b.dossiers ? a.id : b.id;
  if ((a.dernierEchange ?? "") !== (b.dernierEchange ?? "")) return (a.dernierEchange ?? "") > (b.dernierEchange ?? "") ? a.id : b.id;
  return a.creeLe <= b.creeLe ? a.id : b.id;
}

export const cleDePaire = (p: Pick<PaireDoublon, "contact_a" | "contact_b">) => `${p.contact_a}:${p.contact_b}`;
