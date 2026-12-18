// Registre des biens : libellés et types communs. Copie de loc-manager/lib/registre-biens.ts (garder identiques).
// Règles et droits : dans la base (fonctions biens_*), voir docs/registre-biens.md.

export const TYPES_BIEN = ["Terrain nu", "Terrain bâti", "Villa", "Villa duplex", "Villa triplex", "Appartement", "Cour", "Magasin", "Entrepôt"] as const;

export const ETAPES_BIEN = {
	a_qualifier: "À qualifier",
	mandat_signe: "Mandat signé",
	visites: "Visites",
	offre: "Offre reçue",
	compromis: "Compromis",
	notaire: "Chez le notaire",
	conclu: "Conclu",
	abandonne: "Abandonné",
} as const;
export type EtapeBien = keyof typeof ETAPES_BIEN;

export const MANDATS = { simple: "Simple", semi_exclusif: "Semi-exclusif", exclusif: "Exclusif" } as const;
export type TypeMandat = keyof typeof MANDATS;

export const PIECES = {
	attestation_villageoise: "Attestation villageoise",
	lettre_attribution: "Lettre d'attribution",
	acd: "ACD",
	cpf: "Certificat de propriété foncière",
	titre_foncier: "Titre foncier",
	permis_construire: "Permis de construire",
	plan: "Plan",
} as const;
export type TypePiece = keyof typeof PIECES;

export const DISPONIBILITES = { disponible: "Disponible", sous_option: "Sous option", vendu: "Vendu / loué", archive: "Archivé" } as const;

export interface BienListe {
	bien_id: string;
	reference: string;
	titre: string;
	categorie: "vente" | "location";
	type_bien: string;
	ville: string | null;
	commune: string | null;
	quartier: string | null;
	prix: number | null;
	prix_sur_demande: boolean;
	surface: number | null;
	chambres: number | null;
	statut: keyof typeof DISPONIBILITES | string;
	publication: string;
	photo: string | null;
	nb_photos: number;
	created_at: string;
	agent_id: string | null;
	agent_nom: string | null;
	etape: EtapeBien | string;
	mandat_type: TypeMandat | null;
	mandat_fin: string | null;
	pieces: { type: TypePiece; libelle: string; statut: "indiquee" | "verifiee" }[];
	publication_demandee_at: string | null;
	renvoi_commentaire: string | null;
	demandes_site: number;
	interne_visible: boolean;
	modifiable: boolean;
	dossier_id: string | null;
	dossier_contact: string | null;
	vendeur_nom: string | null;
	vendeur_telephone: string | null;
	prix_plancher: number | null;
}

export type FiltreBiens = "tous" | "miens" | "a_publier" | "en_ligne" | "non_publies" | "archives";

/** Filtre d'écran : les archivés ne sortent que dans leur onglet. */
export function filtrerBiens(biens: BienListe[], filtre: FiltreBiens, moi: string | null, texte = ""): BienListe[] {
	const t = texte.trim().toLowerCase();
	return biens.filter((b) => {
		if (filtre === "archives" ? b.statut !== "archive" : b.statut === "archive") return false;
		if (filtre === "miens" && b.agent_id !== moi) return false;
		if (filtre === "a_publier" && !b.publication_demandee_at) return false;
		if (filtre === "en_ligne" && b.publication !== "publie") return false;
		if (filtre === "non_publies" && b.publication === "publie") return false;
		return !t || `${b.reference} ${b.titre} ${b.quartier ?? ""} ${b.commune ?? ""} ${b.agent_nom ?? ""}`.toLowerCase().includes(t);
	});
}

/** État de publication tel que le voit l'équipe. */
export function etatPublication(b: Pick<BienListe, "publication" | "publication_demandee_at" | "renvoi_commentaire">) {
	if (b.publication === "publie") return b.publication_demandee_at ? "En ligne · modification demandée" : "En ligne";
	if (b.publication_demandee_at) return "À publier";
	if (b.renvoi_commentaire) return "Renvoyé par la vitrine";
	return "Non publié";
}

export const prixAffiche = (b: Pick<BienListe, "prix" | "prix_sur_demande" | "categorie">) =>
	b.prix_sur_demande ? "Prix sur demande" : b.prix == null ? "Prix non renseigné"
	: `${new Intl.NumberFormat("fr-FR").format(Number(b.prix))} F${b.categorie === "location" ? " / mois" : ""}`;
