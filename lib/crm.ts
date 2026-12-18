export type Localite = {
  id: string;
  nom: string;
  type: "commune" | "localite";
  actif: boolean;
};

export type Contact = {
  id: string;
  owner_id: string | null;
  nom: string;
  telephone: string | null;
  telephone_normalise: string;
  localisation: string | null;
  role_contact?: string | null;
};

export type ProspectPayload = {
  nom: string;
  telephone: string;
  contactId: string | null;
  ownerId: string | null;
  services: string[];
  source: string;
  localiteId: string;
  roleContact: string;
  typeBien: string | null;
  adresseBien: string | null;
  agenceEnPlace: string | null;
  besoin: string | null;
  temperature: string | null;
  action: string | null;
  echeanceAt: string | null;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsPrecisionM: number | null;
  gpsSource: "automatique" | "manuel" | null;
  email: string | null;
  telephone2: string | null;
  budget: number | null;
};

/** Une action se prévoit à 12 mois au plus (règle de la base) : borne des champs date. */
export const maxEcheance = () => new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 16);

export const services = [
  ["gestion_locative", "Gestion locative"],
  ["vente", "Vente"],
  ["location", "Location"],
  ["construction", "Construction"],
  ["rehabilitation", "Réhabilitation"],
  ["assistance_juridique", "Assistance juridique"],
  ["partenaire", "Partenaire"],
  ["autre", "Autre"],
] as const;

export const sources = [
  ["terrain", "Terrain"],
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["linkedin", "LinkedIn"],
  ["ads", "Publicité en ligne"],
  ["whatsapp", "WhatsApp"],
  ["site", "Site web"],
  ["recommandation", "Recommandation"],
  ["appel", "Appel entrant"],
  ["autre", "Autre"],
] as const;

export const typesBien = [
  "Appartement", "Villa", "Immeuble", "Terrain", "Commerce",
  "Bureau", "Entrepôt", "Autre",
] as const;

export const actions = [
  "Rappeler", "Organiser une visite", "Fixer un rendez-vous",
  "Envoyer un message", "Préparer une proposition", "Relancer", "Autre",
] as const;

// Fiche à écarter plutôt que vraie perte : ces dossiers perdus ne comptent pas dans les pertes ni dans le
// taux de réussite (même liste que la fonction SQL crm_motif_fiche_erronee).
export const motifsFicheErronee = [
  "Doublon", "Coordonnées erronées", "Hors zone d’intervention", "Contact non pertinent",
] as const;
export const motifsPerte = [
  "Honoraires ou prix jugés trop élevés", "A choisi une autre agence", "Projet abandonné",
  "Injoignable après plusieurs relances", "Bien déjà loué ou vendu", "Demande non conforme à nos services",
  "Pas de besoin réel", ...motifsFicheErronee, "Autre",
] as const;
export const motifsReport = [
  "Pas disponible pour le moment", "Budget pas encore prêt", "Attend une décision (famille, associés)",
  "Bien en travaux ou indisponible", "Autre",
] as const;
export const motifsTransfert = [
  "Départ de l’agent", "Rééquilibrage des portefeuilles", "Zone géographique", "Demande du client",
  "Absence prolongée", "Autre",
] as const;
export const motifsDesactivation = [
  "Ne fait plus partie de l’équipe", "Changement de poste", "Absence prolongée", "Autre",
] as const;

// Perdre un dossier ou le mettre au vivier exige d'en donner la raison (contrôlé aussi côté serveur).
export function motifsPour(etape: string | null): readonly string[] | null {
  if (etape === "perdu") return motifsPerte;
  if (etape === "reporte") return motifsReport;
  return null;
}

/**
 * Même règle que le déclencheur SQL crm_valider_telephone : null si le numéro est accepté,
 * sinon le message à afficher. Un champ vide est accepté (contact sans numéro).
 */
export function erreurTelephone(valeur: string): string | null {
  const texte = valeur.trim();
  if (!texte) return null;
  for (const numero of texte.split(/\s*[/;,]\s*|\s{2,}/)) {
    if (!numero.trim()) continue;
    let chiffres = numero.replace(/\D/g, "");
    if (numero.trim().startsWith("+") && !chiffres.startsWith("225")) {
      if (chiffres.length >= 8 && chiffres.length <= 15 && !/^(\d)\1+$/.test(chiffres)) continue;
    } else {
      chiffres = chiffres.replace(/^(00225|225)(\d{10})$/, "$2");
      if (/^(01|05|07|21|25|27)\d{8}$/.test(chiffres) && !/^\d\d(\d)\1{7}$/.test(chiffres)) continue;
    }
    return `Numéro invalide : ${numero.trim()}. Un numéro ivoirien compte 10 chiffres et commence par 01, 05, 07, 21, 25 ou 27.`;
  }
  return null;
}
