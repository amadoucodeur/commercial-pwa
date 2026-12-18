"use client";

import Image from "next/image";
import { createClient } from "@supabase/supabase-js";
import type { Session } from "next-auth";
import { signOut, useSession } from "next-auth/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Building2, CalendarClock, CalendarDays, Check, ChevronDown, ChevronRight, CirclePlus,
  Clock3, CloudOff, CloudUpload, Compass, Crosshair, Globe2, Home, LogOut, MapPin, MapPinned,
  Phone, PhoneCall, RefreshCw, Search, SlidersHorizontal, Sparkles, TrendingUp, Users, X, CalendarPlus, CircleAlert, Hourglass,
} from "lucide-react";
import { ProspectForm } from "./prospect-form";
import { ManagerLocalities } from "./manager-localities";
import { ManagerWorkspace } from "./manager-workspace";
import { DesktopDossierTable } from "./desktop-dossier-table";
import { CommercialDashboard } from "./commercial-dashboard";
import { CommercialActionsDetail } from "./commercial-actions-detail";
import { ReprogrammerAction, noteReprogrammee } from "./reprogrammer-action";
import { DonnerSuite } from "./donner-suite";
import { ApresAppel, etapeApresAppel, type CompteAppel } from "./apres-appel";
import { attendUneSuite, joursEndormi, RECUL_CONTACTS_JOURS } from "./pilotage";
import { ContactsDossier } from "./contacts-dossier";
import { Doublons } from "./doublons";
import { DossierHistory } from "./dossier-history";
import { MotifField, lireMotif } from "./motif-field";
import { VitrineWorkspace } from "./vitrine-workspace";
import { Biens } from "./biens";
import type { SectionVitrine } from "../lib/vitrine";
import { actions, maxEcheance, motifsPour, services, sources, type Contact, type Localite, type ProspectPayload } from "../lib/crm";
import { CoordonneesDossier } from "./coordonnees-dossier";
import {
  echecTemporaire, ecrireLocal, envoyerOperation, estLocal, idLocal, lireLocal, viderLocal,
  type OperationHorsLigne, type OperationSansMeta,
} from "../lib/offline";

type Dossier = {
  id: string;
  contact_id: string;
  owner_id: string | null;
  service: string;
  services: string[];
  source: string;
  etape: string;
  temperature: string | null;
  besoin: string | null;
  type_bien: string | null;
  adresse_bien: string | null;
  agence_en_place: string | null;
  localite_id: string | null;
  gps_latitude: number | null;
  gps_longitude: number | null;
  created_at: string;
};
type Tache = { id: string; opportunite_id: string; titre: string; echeance_at: string; notes: string | null };
type Vue = "accueil" | "dossiers" | "agenda" | "biens" | "pilotage" | "vitrine" | "compte" | "localites";
type Agent = { user_id: string; nom: string; actif: boolean; profil_existant?: boolean };
type DonneesLocales = {
  contacts: Contact[]; dossiers: Dossier[]; dossiersSuivants: boolean; taches: Tache[]; localites: Localite[];
  profilActif: boolean; manager: boolean; agents: { user_id: string; nom: string }[]; agentsTous: Agent[];
};
type FiltresDesktop = { etape: string; service: string; source: string; temperature: string; localite: string; agent: string; debut: string; fin: string };
const filtresDesktopVides: FiltresDesktop = { etape: "", service: "", source: "", temperature: "", localite: "", agent: "", debut: "", fin: "" };

const etapes = [
  ["nouveau", "Nouveau"], ["contacte", "Contact établi"], ["rdv", "Rendez-vous"],
  ["proposition", "Proposition"], ["negociation", "Négociation"],
  ["gagne", "Gagné"], ["perdu", "Perdu"], ["reporte", "Vivier"],
] as const;
const contactFields = "id,owner_id,nom,telephone,localisation,role_contact,telephone_normalise";
const dossierFields = "id,contact_id,owner_id,service,services,source,etape,temperature,besoin,type_bien,adresse_bien,agence_en_place,localite_id,gps_latitude,gps_longitude,created_at";
const taillePageDossiers = 500;
const label = (options: readonly (readonly [string, string])[], value: string) =>
  options.find(([key]) => key === value)?.[1] ?? value;
const day = (value: string) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Abidjan", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date(value));
const dateTime = (value: string) => new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Abidjan", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
}).format(new Date(value));
const nextReminder = () => {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setUTCHours(9, 0, 0, 0);
  return date.toISOString().slice(0, 16);
};

export function TerrainApp({ initialSession }: { initialSession: Session }) {
  const { data: refreshedSession, status: sessionStatus, update: actualiserSession } = useSession();
  const session = refreshedSession ?? initialSession;
  const client = useMemo(() => createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${session.accessToken}` } }, auth: { persistSession: false } },
  ), [session.accessToken]);
  const [vue, setVue] = useState<Vue>("accueil");
  const [sectionVitrine, setSectionVitrine] = useState<SectionVitrine>("biens");
  const [vitrineRefreshKey, setVitrineRefreshKey] = useState(0);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [dossiersSuivants, setDossiersSuivants] = useState(false);
  const [chargementSuite, setChargementSuite] = useState(false);
  const [taches, setTaches] = useState<Tache[]>([]);
  const [localites, setLocalites] = useState<Localite[]>([]);
  const [profilActif, setProfilActif] = useState(false);
  const [manager, setManager] = useState(false);
  const [agents, setAgents] = useState<{ user_id: string; nom: string }[]>([]);
  const [agentsTous, setAgentsTous] = useState<Agent[]>([]);
  const [selection, setSelection] = useState<string | null>(null);
  const [completion, setCompletion] = useState<Tache | null>(null);
  const [reprogrammation, setReprogrammation] = useState<Tache | null>(null);
  // « Sans suite » : dossiers actifs de l'agent sans aucune prochaine action programmée.
  const [suite, setSuite] = useState<string | null>(null);
  const [filtreSansSuite, setFiltreSansSuite] = useState(false);
  const [filtreEndormis, setFiltreEndormis] = useState(false);
  const [filtreNonAppeles, setFiltreNonAppeles] = useState(false);
  // Dernier échange noté par dossier (60 derniers jours) : sert à repérer les dossiers endormis.
  const [derniersContacts, setDerniersContacts] = useState<Map<string, string> | null>(null);
  // Appel lancé depuis l'application : au retour, on demande comment il s'est passé.
  const appelEnCours = useRef<{ dossierId: string; tacheId: string | null; depuis: number } | null>(null);
  const [apresAppel, setApresAppel] = useState<{ dossierId: string; tacheId: string | null } | null>(null);
  const [completionDecision, setCompletionDecision] = useState("programmer");
  const [completionEtape, setCompletionEtape] = useState("perdu");
  const [etapeAConfirmer, setEtapeAConfirmer] = useState<string | null>(null);
  const [historiqueVersion, setHistoriqueVersion] = useState(0);
  const [creation, setCreation] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [filtresDesktop, setFiltresDesktop] = useState<FiltresDesktop>(filtresDesktopVides);
  const [brouillonFiltres, setBrouillonFiltres] = useState<FiltresDesktop>(filtresDesktopVides);
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const boutonFiltresRef = useRef<HTMLButtonElement>(null);
  const boutonFiltresMobileRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [managerRefreshKey, setManagerRefreshKey] = useState(0);
  const [gestionAvancee, setGestionAvancee] = useState(false);
  const [agentGestion, setAgentGestion] = useState("");
  const [desktopLayout, setDesktopLayout] = useState(false);
  const requestVersions = useRef({ contacts: 0, dossiers: 0, taches: 0, localites: 0, access: 0 });
  const pageDossiers = useRef(1);
  const suiteEnCours = useRef(false);
  const premierChargement = useRef(true);
  const [enLigne, setEnLigne] = useState(true);
  const [pret, setPret] = useState(false);
  const [fileAttente, setFileAttente] = useState<OperationHorsLigne[]>([]);
  const [synchroEnCours, setSynchroEnCours] = useState(false);
  const fileRef = useRef<OperationHorsLigne[]>([]);
  const synchroActive = useRef(false);
  const cleDonnees = `donnees:${session.user.id}`;
  const cleFile = `file:${session.user.id}`;

  const chargerContactsManquants = useCallback(async (items: Dossier[], connus: Set<string>) => {
    const manquants = [...new Set(items.map((item) => item.contact_id))].filter((id) => !connus.has(id));
    for (let offset = 0; offset < manquants.length; offset += 75) {
      try {
        const { data, error } = await client.from("crm_contacts").select(contactFields).in("id", manquants.slice(offset, offset + 75));
        if (error) throw error;
        if (data?.length) setContacts((courants) => {
          const ids = new Set(courants.map((contact) => contact.id));
          return [...courants, ...data.filter((contact) => !ids.has(contact.id))];
        });
      } catch {
        if (navigator.onLine) setMessage("Certains contacts n’ont pas pu être chargés. Actualisez pour réessayer.");
        return;
      }
    }
  }, [client]);
  const chercherContacts = useCallback(async (telephone: string) => {
    const digits = telephone.replace(/\D/g, "");
    if (digits.length < 8) return [];
    const { data, error } = await client.from("crm_contacts").select(contactFields)
      .eq("organisation_id", session.user.organisationId)
      .ilike("telephone_normalise", `%${digits.slice(-8)}`)
      .limit(10);
    if (error) throw error;
    return (data ?? []) as Contact[];
  }, [client, session.user.organisationId]);

  const charger = useCallback(async (initial = false, scope: "all" | "crm" | "localites" | "dossiers" | "taches" = "all") => {
    if (initial) setLoading(true);
    const organisationId = session.user.organisationId;
    const chargerContacts = scope === "all" || scope === "crm";
    const chargerDossiers = chargerContacts || scope === "dossiers";
    const chargerTaches = chargerContacts || scope === "taches";
    const chargerLocalites = scope === "all" || scope === "localites";
    const versions = {
      contacts: chargerContacts ? ++requestVersions.current.contacts : 0,
      dossiers: chargerDossiers ? ++requestVersions.current.dossiers : 0,
      taches: chargerTaches ? ++requestVersions.current.taches : 0,
      localites: chargerLocalites ? ++requestVersions.current.localites : 0,
      access: scope === "all" ? ++requestVersions.current.access : 0,
    };
    try {
      const [contactsResult, dossiersResult, tachesResult, localiteResult, accessResults] = await Promise.all([
        chargerContacts ? client.from("crm_contacts").select(contactFields).eq("organisation_id", organisationId).order("created_at", { ascending: false }).limit(500) : null,
        chargerDossiers ? client.from("crm_opportunites").select(dossierFields).eq("organisation_id", organisationId).order("created_at", { ascending: false }).order("id").limit(taillePageDossiers + 1) : null,
        chargerTaches ? client.from("crm_taches").select("id,opportunite_id,titre,echeance_at,notes").eq("organisation_id", organisationId).eq("responsable_id", session.user.id).eq("statut", "a_faire").order("echeance_at").limit(500) : null,
        chargerLocalites ? client.from("crm_localites").select("id,nom,type,actif").eq("organisation_id", organisationId).order("nom") : null,
        scope === "all" ? Promise.all([
          client.from("crm_profiles").select("user_id").eq("user_id", session.user.id).maybeSingle(),
          client.rpc("crm_is_manager", { p_organisation_id: organisationId }),
        ]) : null,
      ]);
      const failure = [contactsResult, dossiersResult, tachesResult, localiteResult, ...(accessResults ?? [])]
        .find((result) => result?.error)?.error;
      const derniereRequete = (!contactsResult || versions.contacts === requestVersions.current.contacts)
        && (!dossiersResult || versions.dossiers === requestVersions.current.dossiers)
        && (!tachesResult || versions.taches === requestVersions.current.taches)
        && (!localiteResult || versions.localites === requestVersions.current.localites)
        && (!accessResults || versions.access === requestVersions.current.access);
      if (failure && derniereRequete && navigator.onLine) setMessage(`Certaines données n’ont pas pu être chargées : ${failure.message}`);
      if (contactsResult && versions.contacts === requestVersions.current.contacts && !contactsResult.error) setContacts(contactsResult.data ?? []);
      if (dossiersResult && versions.dossiers === requestVersions.current.dossiers && !dossiersResult.error) {
        const premiers = (dossiersResult.data ?? []).slice(0, taillePageDossiers);
        setDossiers(premiers);
        setDossiersSuivants((dossiersResult.data?.length ?? 0) > taillePageDossiers);
        pageDossiers.current = 1;
        if (contactsResult && !contactsResult.error) {
          void chargerContactsManquants(premiers, new Set((contactsResult.data ?? []).map((contact) => contact.id)));
        }
      }
      if (tachesResult && versions.taches === requestVersions.current.taches && !tachesResult.error) setTaches(tachesResult.data ?? []);
      if (chargerDossiers) void client.from("crm_activites").select("opportunite_id,effectuee_at")
        .eq("organisation_id", organisationId)
        .gte("effectuee_at", new Date(Date.now() - RECUL_CONTACTS_JOURS * 86_400_000).toISOString())
        .order("effectuee_at", { ascending: false }).limit(5000)
        .then(({ data, error }) => {
          if (error || !data) return;
          const carte = new Map<string, string>();
          for (const ligne of data) if (!carte.has(ligne.opportunite_id)) carte.set(ligne.opportunite_id, ligne.effectuee_at);
          setDerniersContacts(carte);
        });
      if (localiteResult && versions.localites === requestVersions.current.localites && !localiteResult.error) setLocalites((localiteResult.data ?? []) as Localite[]);
      if (accessResults && versions.access === requestVersions.current.access) {
        if (!accessResults[0].error) setProfilActif(!!accessResults[0].data);
        if (!accessResults[1].error) setManager(!!accessResults[1].data);
      }
    } catch {
      if (navigator.onLine && (versions.dossiers === 0 || versions.dossiers === requestVersions.current.dossiers)) {
        setMessage("Connexion indisponible. Vérifiez votre réseau puis actualisez.");
      }
    } finally {
      if (initial) setLoading(false);
    }
  }, [chargerContactsManquants, client, session.user.id, session.user.organisationId]);

  async function chargerSuiteDossiers() {
    if (suiteEnCours.current || !dossiersSuivants) return;
    suiteEnCours.current = true;
    setChargementSuite(true);
    const version = requestVersions.current.dossiers;
    const debut = pageDossiers.current * taillePageDossiers;
    try {
      const { data, error } = await client.from("crm_opportunites").select(dossierFields)
        .eq("organisation_id", session.user.organisationId)
        .order("created_at", { ascending: false }).order("id")
        .range(debut, debut + taillePageDossiers);
      if (error) throw error;
      if (version !== requestVersions.current.dossiers) return;
      const suivants = (data ?? []).slice(0, taillePageDossiers);
      await chargerContactsManquants(suivants, new Set(contacts.map((contact) => contact.id)));
      if (version !== requestVersions.current.dossiers) return;
      setDossiers((courants) => {
        const ids = new Set(courants.map((dossier) => dossier.id));
        return [...courants, ...suivants.filter((dossier) => !ids.has(dossier.id))];
      });
      setDossiersSuivants((data?.length ?? 0) > taillePageDossiers);
      pageDossiers.current += 1;
    } catch (error) {
      setMessage(error && typeof error === "object" && "message" in error ? String(error.message) : "Chargement des dossiers impossible.");
    } finally {
      suiteEnCours.current = false;
      setChargementSuite(false);
    }
  }

  const majFile = useCallback((file: OperationHorsLigne[]) => {
    fileRef.current = file;
    setFileAttente(file);
    void ecrireLocal(cleFile, file);
  }, [cleFile]);

  // Envoie dans l'ordre les saisies faites hors connexion ; s'arrête au premier échec réseau.
  const synchroniser = useCallback(async () => {
    if (synchroActive.current || fileRef.current.length === 0 || !navigator.onLine) return 0;
    synchroActive.current = true;
    setSynchroEnCours(true);
    let envoyees = 0;
    const rejets: string[] = [];
    try {
      while (fileRef.current.length) {
        const [operation] = fileRef.current;
        const { error, status } = await envoyerOperation(client, operation);
        if (error && echecTemporaire(status)) break;
        if (error) rejets.push(`${operation.libelle} : ${error.message}`);
        else envoyees++;
        majFile(fileRef.current.slice(1));
      }
    } catch { /* nouvel essai à la prochaine synchronisation */ } finally {
      synchroActive.current = false;
      setSynchroEnCours(false);
    }
    if (rejets.length) setMessage(`Synchronisation refusée — ${rejets.join(" ; ")}`);
    else if (envoyees) setMessage(`${envoyees} saisie${envoyees > 1 ? "s" : ""} hors ligne synchronisée${envoyees > 1 ? "s" : ""}.`);
    return envoyees + rejets.length;
  }, [client, majFile]);

  const actualiser = useCallback(async () => {
    await synchroniser();
    await charger();
  }, [charger, synchroniser]);

  useEffect(() => {
    const initial = premierChargement.current;
    premierChargement.current = false;
    if (!initial) { void charger(); return; }
    void (async () => {
      const [donnees, file] = await Promise.all([lireLocal<DonneesLocales>(cleDonnees), lireLocal<OperationHorsLigne[]>(cleFile)]);
      if (donnees) {
        setContacts(donnees.contacts); setDossiers(donnees.dossiers); setDossiersSuivants(donnees.dossiersSuivants);
        setTaches(donnees.taches); setLocalites(donnees.localites); setProfilActif(donnees.profilActif);
        setManager(donnees.manager); setAgents(donnees.agents); setAgentsTous(donnees.agentsTous);
        setLoading(false);
      }
      if (file?.length) { fileRef.current = file; setFileAttente(file); }
      setPret(true);
      await charger(!donnees);
    })();
  }, [charger, cleDonnees, cleFile]);
  useEffect(() => {
    if (!pret || loading) return;
    const timer = window.setTimeout(() => void ecrireLocal(cleDonnees, {
      contacts, dossiers, dossiersSuivants, taches, localites, profilActif, manager, agents, agentsTous,
    } satisfies DonneesLocales), 400);
    return () => window.clearTimeout(timer);
  }, [agents, agentsTous, cleDonnees, contacts, dossiers, dossiersSuivants, loading, localites, manager, pret, profilActif, taches]);
  useEffect(() => {
    const majReseau = () => {
      setEnLigne(navigator.onLine);
      if (navigator.onLine) void actualiserSession();
    };
    setEnLigne(navigator.onLine);
    window.addEventListener("online", majReseau);
    window.addEventListener("offline", majReseau);
    return () => {
      window.removeEventListener("online", majReseau);
      window.removeEventListener("offline", majReseau);
    };
  }, [actualiserSession]);
  useEffect(() => {
    if (!pret || !enLigne || fileAttente.length === 0) return;
    let active = true;
    const lancer = () => void synchroniser().then((traitees) => { if (active && traitees) void charger(); });
    lancer();
    const timer = window.setInterval(lancer, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [charger, enLigne, fileAttente.length, pret, synchroniser]);
  useEffect(() => {
    if (!manager) return;
    let active = true;
    void Promise.resolve(client.rpc("crm_utilisateurs_eligibles", { p_organisation_id: session.user.organisationId }))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { if (navigator.onLine) setMessage(`Agents indisponibles : ${error.message}`); }
        else {
          setAgentsTous((data ?? []) as Agent[]);
          setAgents((data ?? []).filter((item: { actif: boolean; profil_existant: boolean }) => item.actif && item.profil_existant));
        }
      }).catch(() => { if (active && navigator.onLine) setMessage("Agents indisponibles. Vérifiez votre connexion."); });
    return () => { active = false; };
  }, [client, manager, managerRefreshKey, session.user.organisationId]);
  useEffect(() => { setEtapeAConfirmer(null); }, [selection]);
  // Retour dans l'application après un appel lancé d'ici : on propose aussitôt le compte rendu.
  useEffect(() => {
    const retour = () => {
      const appel = appelEnCours.current;
      if (document.visibilityState !== "visible" || !appel) return;
      appelEnCours.current = null;
      const duree = Date.now() - appel.depuis;
      // Moins de 3 s : l'appel n'est pas vraiment parti. Plus de 3 h : trop tard pour s'en souvenir.
      if (duree < 3000 || duree > 3 * 3600_000) return;
      setMessage("");
      setApresAppel({ dossierId: appel.dossierId, tacheId: appel.tacheId });
    };
    document.addEventListener("visibilitychange", retour);
    return () => document.removeEventListener("visibilitychange", retour);
  }, []);
  // Droit commercial retiré mais vitrine conservée : l'accueil bascule vers l'espace vitrine.
  useEffect(() => {
    if (enLigne && refreshedSession?.accessToken && !refreshedSession.acces?.commercial) window.location.assign("/");
  }, [enLigne, refreshedSession?.accessToken, refreshedSession?.acces?.commercial]);
  useEffect(() => {
    if (sessionStatus !== "unauthenticated" && session.accessToken) return;
    // Hors connexion, la session ne peut pas être vérifiée : on garde celle de l'appareil.
    if (!enLigne) return;
    let active = true;
    void fetch("/api/auth/session", { cache: "no-store" }).then((reponse) => reponse.json() as Promise<Session | null>)
      .then((courante) => {
        if (!active) return;
        if (!courante?.accessToken) window.location.assign("/connexion");
        else void actualiserSession();
      }).catch(() => { /* réseau instable : nouvelle vérification au retour de la connexion */ });
    return () => { active = false; };
  }, [actualiserSession, enLigne, session.accessToken, sessionStatus]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then((registration) => {
      const ressources = performance.getEntriesByType("resource").map((entree) => entree.name)
        .filter((adresse) => adresse.startsWith(`${location.origin}/_next/`));
      registration.active?.postMessage({ type: "precharger", urls: ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", ...ressources] });
    }).catch(() => { /* l'application reste utilisable en ligne */ });
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const actualiser = () => setDesktopLayout(media.matches);
    actualiser();
    media.addEventListener("change", actualiser);
    return () => media.removeEventListener("change", actualiser);
  }, []);
  useEffect(() => {
    if (!filtresOuverts) return;
    const fermerEchap = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFiltresOuverts(false);
        (window.matchMedia("(min-width: 1024px)").matches ? boutonFiltresRef : boutonFiltresMobileRef).current?.focus();
      }
    };
    document.addEventListener("keydown", fermerEchap);
    return () => document.removeEventListener("keydown", fermerEchap);
  }, [filtresOuverts]);
  useEffect(() => {
    if (!filtresOuverts && !selection && !completion && !reprogrammation && !creation && !suite) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [filtresOuverts, selection, completion, reprogrammation, creation, suite]);

  const contactParId = useMemo(() => new Map(contacts.map((contact) => [contact.id, contact])), [contacts]);
  const dossierParId = useMemo(() => new Map(dossiers.map((dossier) => [dossier.id, dossier])), [dossiers]);
  const localiteParId = useMemo(() => new Map(localites.map((localite) => [localite.id, localite])), [localites]);
  const agentParId = useMemo(() => new Map(agentsTous.map((agent) => [agent.user_id, agent.nom])), [agentsTous]);
  const aujourdHui = day(new Date().toISOString());
  const retard = taches.filter((tache) => day(tache.echeance_at) < aujourdHui);
  const duJour = taches.filter((tache) => day(tache.echeance_at) === aujourdHui);
  const prochaines = taches.filter((tache) => day(tache.echeance_at) > aujourdHui);
  // Dossiers sans suite : à moi, ni gagnés ni perdus ni au vivier, et sans action ouverte. Les chauds d'abord, puis les plus anciens.
  const sansSuite = useMemo(() => {
    const suivis = new Set(taches.map((tache) => tache.opportunite_id));
    const rang = (temperature: string | null) => temperature === "chaud" ? 0 : temperature === "tiede" ? 1 : temperature ? 3 : 2;
    return dossiers
      .filter((dossier) => dossier.owner_id === session.user.id && attendUneSuite(dossier) && !suivis.has(dossier.id) && !estLocal(dossier.id))
      .sort((a, b) => rang(a.temperature) - rang(b.temperature) || a.created_at.localeCompare(b.created_at));
  }, [dossiers, taches, session.user.id]);
  const idsSansSuite = useMemo(() => new Set(sansSuite.map((dossier) => dossier.id)), [sansSuite]);
  // Dossiers endormis : sans contact depuis plus longtemps que la durée normale de leur étape (règle du pilotage).
  const endormis = useMemo(() => {
    const carte = new Map<string, number>();
    if (!derniersContacts) return carte;
    const maintenant = Date.now();
    for (const dossier of dossiers) {
      if (estLocal(dossier.id)) continue;
      const contact = derniersContacts.get(dossier.id);
      const jours = joursEndormi(dossier.etape, contact && contact > dossier.created_at ? contact : dossier.created_at, maintenant);
      if (jours !== null) carte.set(dossier.id, jours);
    }
    return carte;
  }, [dossiers, derniersContacts]);
  // Alertes dans l'app : nouveaux prospects sans appel depuis 24 h, et point de 16 h sur les actions du jour.
  const nonAppeles = useMemo(() => {
    if (!derniersContacts) return [] as Dossier[];
    const limite = new Date(Date.now() - 86_400_000).toISOString();
    return dossiers.filter((dossier) => dossier.etape === "nouveau" && dossier.created_at < limite && !estLocal(dossier.id)
      && (manager || dossier.owner_id === session.user.id) && !derniersContacts.has(dossier.id))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [dossiers, derniersContacts, manager, session.user.id]);
  const idsNonAppeles = useMemo(() => new Set(nonAppeles.map((dossier) => dossier.id)), [nonAppeles]);
  const heureAbidjan = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Abidjan", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const duJourPasFaites = duJour.filter((tache) => Date.parse(tache.echeance_at) < Date.now());
  const mesEndormis = useMemo(() => dossiers.filter((dossier) => endormis.has(dossier.id) && dossier.owner_id === session.user.id).length, [dossiers, endormis, session.user.id]);
  const dossierActif = selection ? dossierParId.get(selection) : null;
  const contactActif = dossierActif ? contactParId.get(dossierActif.contact_id) : null;
  const prenom = session.user.name?.split(/[\s@._-]/)[0] || "vous";
  const filtrerDossiersDesktop = useCallback((criteres: FiltresDesktop) => dossiers.filter((dossier) => {
    const contact = contactParId.get(dossier.contact_id);
    const localite = dossier.localite_id ? localiteParId.get(dossier.localite_id)?.nom : contact?.localisation;
    const texte = `${contact?.nom ?? ""} ${contact?.telephone ?? ""} ${(dossier.services ?? [dossier.service]).join(" ")} ${localite ?? ""}`;
    const jour = dossier.created_at.slice(0, 10);
    return texte.toLocaleLowerCase("fr-FR").includes(recherche.toLocaleLowerCase("fr-FR"))
      // Les perdus (dossiers clos) sont cachés, sauf filtre « Perdu » ou recherche (un ancien prospect qui rappelle).
      && (criteres.etape ? dossier.etape === criteres.etape : dossier.etape !== "perdu" || recherche.trim() !== "")
      && (!criteres.service || (dossier.services ?? [dossier.service]).includes(criteres.service))
      && (!criteres.source || dossier.source === criteres.source)
      && (!criteres.temperature || (dossier.temperature ?? "sans_temperature") === criteres.temperature)
      && (!criteres.localite || (dossier.localite_id ?? "sans_localite") === criteres.localite)
      && (!manager || !criteres.agent || (dossier.owner_id ?? "sans_agent") === criteres.agent)
      && (!criteres.debut || jour >= criteres.debut)
      && (!criteres.fin || jour <= criteres.fin);
  }), [dossiers, contactParId, localiteParId, recherche, manager]);
  const dossiersVisiblesDesktop = useMemo(() => filtrerDossiersDesktop(filtresDesktop), [filtrerDossiersDesktop, filtresDesktop]);
  const dossiersVisibles = filtreNonAppeles ? dossiersVisiblesDesktop.filter((dossier) => idsNonAppeles.has(dossier.id))
    : filtreSansSuite ? dossiersVisiblesDesktop.filter((dossier) => idsSansSuite.has(dossier.id))
    : filtreEndormis ? dossiersVisiblesDesktop.filter((dossier) => endormis.has(dossier.id)).sort((a, b) => (endormis.get(b.id) ?? 0) - (endormis.get(a.id) ?? 0))
      : dossiersVisiblesDesktop;
  const apercuFiltresDesktop = filtresOuverts ? filtrerDossiersDesktop(brouillonFiltres).length : dossiersVisiblesDesktop.length;
  const nombreFiltresDesktop = Object.values(filtresDesktop).filter(Boolean).length;
  const modifierFiltreDesktop = (champ: keyof FiltresDesktop, valeur: string) =>
    setBrouillonFiltres((courants) => ({ ...courants, [champ]: valeur }));
  const ouvrirFiltres = () => { setBrouillonFiltres(filtresDesktop); setFiltresOuverts(true); };
  const fermerFiltres = () => {
    setFiltresOuverts(false);
    (window.matchMedia("(min-width: 1024px)").matches ? boutonFiltresRef : boutonFiltresMobileRef).current?.focus();
  };

  // `local` reflète tout de suite la modification à l'écran, qu'elle parte maintenant ou à la prochaine connexion.
  // Verrou immédiat : un double clic ou un double « Entrée » ne doit jamais envoyer deux fois la même saisie,
  // même si l'écran n'a pas encore grisé le bouton.
  const envoiEnCours = useRef(false);
  async function executer(operation: OperationSansMeta, succes: string, scope: "crm" | "taches" | "none" = "crm", local?: () => void) {
    if (envoiEnCours.current) return false;
    envoiEnCours.current = true;
    setBusy(true);
    setMessage("");
    const mettreEnAttente = () => {
      majFile([...fileRef.current, { ...operation, id: crypto.randomUUID(), creeLe: new Date().toISOString() } as OperationHorsLigne]);
      local?.();
      setMessage("Enregistré sur l’appareil. Envoi automatique dès le retour du réseau.");
      return true;
    };
    try {
      // Tant que des saisies attendent, les suivantes passent derrière pour garder l'ordre.
      if (!navigator.onLine || fileRef.current.length) return mettreEnAttente();
      const { error, status } = await envoyerOperation(client, operation);
      if (error && echecTemporaire(status)) return mettreEnAttente();
      if (error) throw error;
      setMessage(succes);
      local?.();
      if (scope !== "none") await charger(false, scope);
      return true;
    } catch (error) {
      setMessage(error && typeof error === "object" && "message" in error
        ? String(error.message) : "L’opération a échoué.");
      return false;
    } finally { envoiEnCours.current = false; setBusy(false); }
  }

  const ajouterTacheLocale = (tache: Tache) =>
    setTaches((courantes) => [...courantes, tache].sort((a, b) => a.echeance_at.localeCompare(b.echeance_at)));

  async function creerDossier(payload: ProspectPayload) {
    const proprietaire = manager ? payload.ownerId : session.user.id;
    const success = await executer({ type: "rpc", fn: "crm_creer_dossier_multi", libelle: `Nouveau prospect ${payload.nom}`, args: {
      p_nom: payload.nom, p_telephone: payload.telephone,
      p_contact_id: payload.contactId, p_services: payload.services, p_source: payload.source,
      p_owner_id: manager ? payload.ownerId : null,
      p_localite_id: payload.localiteId, p_role_contact: payload.roleContact,
      p_type_bien: payload.typeBien, p_adresse_bien: payload.adresseBien,
      p_agence_en_place: payload.agenceEnPlace, p_besoin: payload.besoin,
      p_temperature: payload.temperature, p_action: payload.action,
      p_echeance_at: payload.echeanceAt,
      p_gps_latitude: payload.gpsLatitude, p_gps_longitude: payload.gpsLongitude,
      p_gps_precision_m: payload.gpsPrecisionM, p_gps_source: payload.gpsSource,
      // Envoyés seulement s'ils sont saisis, pour rester compatibles avec une base pas encore mise à jour.
      ...(payload.email ? { p_email: payload.email } : {}),
      ...(payload.telephone2 ? { p_telephone_2: payload.telephone2 } : {}),
      ...(payload.budget !== null ? { p_budget: payload.budget } : {}),
    } }, "Prospect ajouté avec succès.", "crm", () => {
      const contactId = payload.contactId ?? idLocal();
      const dossierId = idLocal();
      if (!payload.contactId) setContacts((courants) => [{
        id: contactId, owner_id: proprietaire, nom: payload.nom, telephone: payload.telephone || null,
        telephone_normalise: payload.telephone.replace(/\D/g, ""), localisation: null, role_contact: payload.roleContact,
      }, ...courants]);
      setDossiers((courants) => [{
        id: dossierId, contact_id: contactId, owner_id: proprietaire, service: payload.services[0], services: payload.services,
        source: payload.source, etape: "nouveau", temperature: payload.temperature, besoin: payload.besoin,
        type_bien: payload.typeBien, adresse_bien: payload.adresseBien, agence_en_place: payload.agenceEnPlace,
        localite_id: payload.localiteId, gps_latitude: payload.gpsLatitude, gps_longitude: payload.gpsLongitude,
        created_at: new Date().toISOString(),
      }, ...courants]);
      if (payload.action && payload.echeanceAt && proprietaire === session.user.id) {
        ajouterTacheLocale({ id: idLocal(), opportunite_id: dossierId, titre: payload.action, echeance_at: payload.echeanceAt, notes: null });
      }
    });
    if (success) { setCreation(false); setVue("dossiers"); setManagerRefreshKey((value) => value + 1); }
    return success;
  }

  async function terminerTache(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!completion) return;
    const form = new FormData(event.currentTarget);
    const decision = String(form.get("decision") || "programmer");
    const tache = completion;
    const prochaineAction = decision === "programmer" ? String(form.get("prochaine_action") || "") : null;
    const echeance = decision === "programmer" ? new Date(`${String(form.get("echeance"))}:00Z`).toISOString() : null;
    const etape = decision === "classer" ? String(form.get("etape")) : null;
    const motif = motifsPour(etape) ? lireMotif(form) : null;
    // Avec une prochaine action, le dossier peut aussi avancer d'étape (jamais clos sans raison).
    const dossierTache = dossierParId.get(tache.opportunite_id);
    const avance = decision === "programmer" ? String(form.get("etape_avance") || "") : "";
    const etapeAvance = avance && dossierTache && avance !== dossierTache.etape ? avance : null;
    const success = await executer({ type: "rpc", fn: "crm_clore_action", libelle: `Compte rendu « ${tache.titre} »`, args: {
      p_tache_id: tache.id,
      p_type_activite: String(form.get("type")),
      p_resultat: String(form.get("resultat") ?? "") || null,
      p_notes: String(form.get("notes") ?? "") || null,
      p_decision: decision,
      p_prochaine_action: prochaineAction,
      p_echeance_at: echeance,
      p_etape: etape,
      // Envoyé seulement s'il est requis, pour rester compatible avec l'ancienne signature serveur.
      ...(motif ? { p_motif: motif } : {}),
    } }, "Action terminée et suite enregistrée dans l’historique.", etapeAvance ? "none" : "crm", () => {
      setTaches((courantes) => courantes.filter((item) => item.id !== tache.id
        && !(etape === "perdu" && item.opportunite_id === tache.opportunite_id)));
      if (decision === "programmer" && prochaineAction && echeance) {
        ajouterTacheLocale({ id: idLocal(), opportunite_id: tache.opportunite_id, titre: prochaineAction, echeance_at: echeance, notes: null });
      }
      if (etape) setDossiers((courants) => courants.map((item) => item.id === tache.opportunite_id ? { ...item, etape } : item));
      setDerniersContacts((avant) => new Map(avant ?? []).set(tache.opportunite_id, new Date().toISOString()));
    });
    const temperature = decision === "programmer" ? String(form.get("temperature") || "") : "";
    if (success && temperature) {
      await executer({ type: "update", table: "crm_opportunites", ligneId: tache.opportunite_id, valeurs: { temperature }, libelle: "Température" },
        "Action terminée.", "none", () => setDossiers((courants) => courants.map((item) => item.id === tache.opportunite_id ? { ...item, temperature } : item)));
    }
    if (success && etapeAvance) {
      await executer({ type: "update", table: "crm_opportunites", ligneId: tache.opportunite_id, valeurs: { etape: etapeAvance }, libelle: `Étape « ${label(etapes, etapeAvance)} »` },
        `Action terminée. Dossier passé en « ${label(etapes, etapeAvance)} ».`, "crm",
        () => setDossiers((courants) => courants.map((item) => item.id === tache.opportunite_id ? { ...item, etape: etapeAvance } : item)));
    }
    if (success) { setCompletion(null); setHistoriqueVersion((value) => value + 1); }
  }

  // Décale l'action sans la clore : la note garde la trace de l'ancienne date et du motif.
  async function reprogrammerTache(tache: Tache, echeance: Date, motif: string) {
    const echeanceAt = echeance.toISOString();
    const notes = noteReprogrammee(tache.notes, new Date(tache.echeance_at), echeance, motif);
    const success = await executer({ type: "update", table: "crm_taches", ligneId: tache.id, libelle: `Reprogrammation « ${tache.titre} »`, valeurs: {
      echeance_at: echeanceAt, notes,
    } }, `Action reprogrammée au ${dateTime(echeanceAt)}.`, "taches", () => setTaches((courantes) => courantes
      .map((item) => item.id === tache.id ? { ...item, echeance_at: echeanceAt, notes } : item)
      .sort((a, b) => a.echeance_at.localeCompare(b.echeance_at))));
    if (success) setReprogrammation(null);
  }

  function changerEtape(dossier: Dossier, etape: string, motif?: string) {
    const local = () => {
      setDossiers((courants) => courants.map((item) => item.id === dossier.id ? { ...item, etape } : item));
      // Un dossier perdu n'a plus d'action prévue : le serveur les annule.
      if (etape === "perdu") setTaches((courantes) => courantes.filter((item) => item.opportunite_id !== dossier.id));
    };
    const operation: OperationSansMeta = motif
      ? { type: "rpc", fn: "crm_changer_etape", args: { p_id: dossier.id, p_etape: etape, p_motif: motif }, libelle: `Étape « ${label(etapes, etape)} »` }
      : { type: "update", table: "crm_opportunites", ligneId: dossier.id, valeurs: { etape }, libelle: `Étape « ${label(etapes, etape)} »` };
    void executer(operation, "Étape mise à jour.", "none", local).then((success) => {
      if (!success) return;
      setEtapeAConfirmer(null);
      setHistoriqueVersion((value) => value + 1);
      // Toujours une prochaine action : un dossier en cours sans action ouverte demande aussitôt sa suite.
      const enCours = !["gagne", "perdu", "reporte"].includes(etape);
      if (enCours && dossier.owner_id && !taches.some((tache) => tache.opportunite_id === dossier.id)) {
        setSelection(null);
        setMessage(`Étape « ${label(etapes, etape)} » enregistrée. Quelle est la suite ?`);
        setSuite(dossier.id);
      }
    });
  }

  function ajouterGps(dossier: Dossier) {
    if (!navigator.geolocation) { setMessage("GPS indisponible sur cet appareil."); return; }
    setMessage("Recherche de votre position…");
    navigator.geolocation.getCurrentPosition((position) => {
      void executer({ type: "update", table: "crm_opportunites", ligneId: dossier.id, libelle: "Position GPS", valeurs: {
        gps_latitude: position.coords.latitude,
        gps_longitude: position.coords.longitude,
        gps_precision_m: Math.round(position.coords.accuracy),
        gps_source: "automatique", gps_captured_at: new Date().toISOString(),
      } }, "Position GPS ajoutée au dossier.", "none", () => setDossiers((courants) => courants.map((item) => item.id === dossier.id
        ? { ...item, gps_latitude: position.coords.latitude, gps_longitude: position.coords.longitude } : item)));
    }, () => setMessage("Position non obtenue. Autorisez l’accès GPS puis réessayez."),
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  /** À poser sur chaque lien « Appeler » d'un dossier. */
  const noterAppel = (dossierId: string, tacheId: string | null = null) => {
    if (estLocal(dossierId)) return;
    appelEnCours.current = { dossierId, tacheId, depuis: Date.now() };
  };

  // Compte rendu d'un appel : l'échange, puis la suite (action datée ou clôture). Avec une action ouverte,
  // tout passe par crm_clore_action ; sinon l'échange est noté seul, puis la suite est enregistrée.
  async function enregistrerAppel(dossier: Dossier, tacheId: string | null, compte: CompteAppel) {
    const tache = (tacheId ? taches.find((item) => item.id === tacheId) : null)
      ?? taches.find((item) => item.opportunite_id === dossier.id) ?? null;
    const suite = compte.suite;
    const avance = suite.type === "programmer" ? etapeApresAppel(compte.issue, dossier.etape) : null;
    const echeance = suite.type === "programmer" ? suite.echeance.toISOString() : null;
    const notes = compte.notes || null;
    const marquerContact = () => setDerniersContacts((avant) => new Map(avant ?? []).set(dossier.id, new Date().toISOString()));
    let ok: boolean;
    if (tache) {
      ok = await executer({ type: "rpc", fn: "crm_clore_action", libelle: `Appel « ${tache.titre} »`, args: {
        p_tache_id: tache.id, p_type_activite: "appel", p_resultat: compte.resultat, p_notes: notes,
        p_decision: suite.type === "programmer" ? "programmer" : "classer",
        p_prochaine_action: suite.type === "programmer" ? suite.titre : null,
        p_echeance_at: echeance,
        p_etape: suite.type === "clore" ? suite.etape : null,
        ...(suite.type === "clore" && suite.motif ? { p_motif: suite.motif } : {}),
      } }, "Appel noté.", avance ? "none" : "crm", () => {
        setTaches((courantes) => courantes.filter((item) => item.id !== tache.id && !(suite.type === "clore" && suite.etape === "perdu" && item.opportunite_id === dossier.id)));
        if (suite.type === "programmer" && echeance) ajouterTacheLocale({ id: idLocal(), opportunite_id: dossier.id, titre: suite.titre, echeance_at: echeance, notes: null });
        if (suite.type === "clore") setDossiers((courants) => courants.map((item) => item.id === dossier.id ? { ...item, etape: suite.etape } : item));
        marquerContact();
      });
    } else {
      ok = await executer({ type: "insert", table: "crm_activites", libelle: `Appel ${contactParId.get(dossier.contact_id)?.nom ?? ""}`.trim(), valeurs: {
        organisation_id: session.user.organisationId, opportunite_id: dossier.id,
        auteur_id: session.user.id === session.user.organisationId ? null : session.user.id,
        type_activite: "appel", resultat: compte.resultat, notes,
      } }, "Appel noté.", "none", marquerContact);
      if (ok && suite.type === "programmer" && echeance) {
        const responsable = dossier.owner_id;
        ok = !!responsable && await executer({ type: "insert", table: "crm_taches", libelle: `Action « ${suite.titre} »`, valeurs: {
          organisation_id: session.user.organisationId, opportunite_id: dossier.id, responsable_id: responsable,
          createur_id: session.user.id, titre: suite.titre, echeance_at: echeance,
        } }, "Appel noté et suite programmée.", avance ? "none" : "taches", () => {
          if (responsable === session.user.id) ajouterTacheLocale({ id: idLocal(), opportunite_id: dossier.id, titre: suite.titre, echeance_at: echeance, notes: null });
        });
        if (!responsable) setMessage("Appel noté. Attribuez ce dossier à un agent pour programmer la suite.");
      } else if (ok && suite.type === "clore") {
        ok = await executer(suite.motif
          ? { type: "rpc", fn: "crm_changer_etape", args: { p_id: dossier.id, p_etape: suite.etape, p_motif: suite.motif }, libelle: `Étape « ${label(etapes, suite.etape)} »` }
          : { type: "update", table: "crm_opportunites", ligneId: dossier.id, valeurs: { etape: suite.etape }, libelle: `Étape « ${label(etapes, suite.etape)} »` },
        "Appel noté, dossier clos.", "crm", () => setDossiers((courants) => courants.map((item) => item.id === dossier.id ? { ...item, etape: suite.etape } : item)));
      }
    }
    if (ok && compte.temperature) {
      const temperature = compte.temperature;
      await executer({ type: "update", table: "crm_opportunites", ligneId: dossier.id, valeurs: { temperature }, libelle: "Température" },
        "Appel noté.", "none", () => setDossiers((courants) => courants.map((item) => item.id === dossier.id ? { ...item, temperature } : item)));
    }
    if (ok && avance) {
      await executer({ type: "update", table: "crm_opportunites", ligneId: dossier.id, valeurs: { etape: avance }, libelle: `Étape « ${label(etapes, avance)} »` },
        `Appel noté. Dossier passé en « ${label(etapes, avance)} ».`, "crm",
        () => setDossiers((courants) => courants.map((item) => item.id === dossier.id ? { ...item, etape: avance } : item)));
    }
    if (ok) { setApresAppel(null); setHistoriqueVersion((value) => value + 1); }
  }

  function carteSansSuite(dossier: Dossier) {
    const contact = contactParId.get(dossier.contact_id);
    return <article className="task-card sans-suite-card" key={dossier.id}>
      <div className="task-leading"><span className="task-icon"><CircleAlert size={18} /></span><div><strong>{contact?.nom ?? "Dossier"}</strong><small>{label(etapes, dossier.etape)}{dossier.temperature ? ` · ${label([["froid", "Froid"], ["tiede", "Tiède"], ["chaud", "Chaud"]], dossier.temperature)}` : ""} · créé le {dateTime(dossier.created_at)}</small></div></div>
      <div className="task-actions">
        {contact?.telephone && <a href={`tel:${contact.telephone}`} onClick={() => noterAppel(dossier.id)}><Phone size={16} /> Appeler</a>}
        <button onClick={() => setSelection(dossier.id)}>Voir la fiche <ChevronRight size={15} /></button>
        <button className="finish-action" onClick={() => { setMessage(""); setSuite(dossier.id); }}><CalendarPlus size={16} /> Donner une suite</button>
      </div>
    </article>;
  }

  async function programmerSuite(dossierId: string, titre: string, echeance: Date) {
    const dossier = dossierParId.get(dossierId);
    if (!dossier?.owner_id) return;
    const responsable = dossier.owner_id;
    const echeanceIso = echeance.toISOString();
    const succes = await executer({ type: "insert", table: "crm_taches", libelle: `Action « ${titre} »`, valeurs: {
      organisation_id: session.user.organisationId, opportunite_id: dossierId, responsable_id: responsable,
      createur_id: session.user.id, titre, echeance_at: echeanceIso,
    } }, `Suite programmée : ${titre}.`, "taches", () => {
      if (responsable === session.user.id) ajouterTacheLocale({ id: idLocal(), opportunite_id: dossierId, titre, echeance_at: echeanceIso, notes: null });
    });
    if (succes) setSuite(null);
  }

  function carteTache(tache: Tache) {
    const dossier = dossierParId.get(tache.opportunite_id);
    const contact = dossier ? contactParId.get(dossier.contact_id) : null;
    return <article className="task-card" key={tache.id}>
      <div className="task-leading"><span className="task-icon"><CalendarDays size={18} /></span><div><strong>{tache.titre}</strong><small>{contact?.nom ?? "Dossier"} · {dateTime(tache.echeance_at)}</small></div></div>
      {tache.notes && <p className="task-note">{tache.notes}</p>}
      <div className="task-actions">
        {contact?.telephone && <a href={`tel:${contact.telephone}`} onClick={() => noterAppel(tache.opportunite_id, estLocal(tache.id) ? null : tache.id)}><Phone size={16} /> Appeler</a>}
        <button onClick={() => setSelection(tache.opportunite_id)}>Voir la fiche <ChevronRight size={15} /></button>
        {estLocal(tache.id) || estLocal(tache.opportunite_id)
          ? <span className="pending-action"><CloudUpload size={15} /> En attente d’envoi</span>
          : <><button onClick={() => { setMessage(""); setReprogrammation(tache); }}><CalendarClock size={15} /> Reprogrammer</button><button className="finish-action" onClick={() => { setCompletionDecision("programmer"); setCompletionEtape("perdu"); setMessage(""); setCompletion(tache); }}><Check size={16} /> Terminer</button></>}
      </div>
    </article>;
  }

  async function deconnecter() {
    const enAttente = fileRef.current.length;
    if (enAttente && !window.confirm(`${enAttente} saisie${enAttente > 1 ? "s" : ""} pas encore envoyée${enAttente > 1 ? "s" : ""} sera perdue. Se déconnecter quand même ?`)) return;
    await viderLocal();
    navigator.serviceWorker?.controller?.postMessage({ type: "vider" });
    await signOut({ callbackUrl: "/connexion" });
  }

  const dossierLocal = estLocal(dossierActif?.id);
  const accesVitrine = session.acces?.vitrine ?? null;
  const navigation = [
    ["accueil", Home, "Accueil"], ["dossiers", Users, "Dossiers"],
    ["agenda", CalendarDays, "Agenda"],
    ["biens", Building2, "Biens"],
    ...(manager ? [["pilotage", TrendingUp, "Performance"]] as const : []),
    ...(accesVitrine ? [["vitrine", Globe2, "Vitrine"]] as const : []),
    ["compte", Compass, "Compte"],
  ] as const;

  return <div className="app-frame">
    <header className="topbar"><div className="topbar-inner"><div className="brand"><Image src="/icon-192.png" alt="" width={38} height={38} priority /><span>Trabad Commercial</span></div><div className="topbar-actions">{(!enLigne || fileAttente.length > 0) && <span className={`sync-chip ${enLigne ? "" : "offline"}`} role="status">{enLigne ? <CloudUpload size={15} /> : <CloudOff size={15} />}{enLigne ? synchroEnCours ? "Envoi…" : `${fileAttente.length} en attente` : `Hors ligne${fileAttente.length ? ` · ${fileAttente.length}` : ""}`}</span>}<button className="icon-button" onClick={() => vue === "vitrine" ? setVitrineRefreshKey((value) => value + 1) : vue === "pilotage" || vue === "dossiers" && gestionAvancee ? setManagerRefreshKey((value) => value + 1) : void actualiser()} aria-label="Actualiser"><RefreshCw size={19} /></button></div></div></header>
    <aside className="desktop-sidebar" aria-label="Espace commercial"><div className="desktop-sidebar-inner"><p className="desktop-sidebar-label">ESPACE COMMERCIAL</p><nav aria-label="Navigation principale">{navigation.map(([key, Icon, title]) => <button key={key} type="button" className={vue === key || key === "compte" && vue === "localites" ? "active" : ""} aria-current={vue === key ? "page" : undefined} onClick={() => { setVue(key); setSelection(null); }}><Icon size={19} /><span>{title}</span><ChevronRight size={16} className="desktop-nav-chevron" /></button>)}</nav><div className="desktop-sidebar-foot"><span className="desktop-sidebar-avatar">{(session.user.name ?? "C").slice(0, 1).toUpperCase()}</span><span><strong>{session.user.name || "Commercial"}</strong><small>{manager ? "Responsable commercial" : "Agent commercial"}</small></span></div></div></aside>
    <main className={`content view-${vue}`}>
      {message && !creation && !selection && !completion && !reprogrammation && !suite && !apresAppel && <div className="toast" role="status"><span>{message}</span><button onClick={() => setMessage("")} aria-label="Fermer"><X size={16} /></button></div>}
      {loading ? <div className="loading"><Sparkles size={23} /> Votre espace se prépare…</div> : <>
        {vue === "accueil" && <>
          <section className="hero"><div className="hero-decoration" /><p className="eyebrow light">AUJOURD’HUI SUR LE TERRAIN</p><h1>Bonjour, {prenom}<span>✦</span></h1><p>Chaque rencontre est une opportunité.</p><div className="hero-bottom"><span><CalendarDays size={15} /> {new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "Africa/Abidjan" }).format(new Date())}</span></div></section>
          <div className="stats"><div className="stat-card"><span className="stat-symbol blue"><Users size={19} /></span><strong>{dossiers.length}{dossiersSuivants ? "+" : ""}</strong><small>Dossiers chargés</small></div><div className="stat-card"><span className="stat-symbol violet"><CalendarDays size={19} /></span><strong>{duJour.length}</strong><small>Aujourd’hui</small></div><div className="stat-card"><span className="stat-symbol orange"><Clock3 size={19} /></span><strong>{retard.length}</strong><small>En retard</small></div></div>
          {heureAbidjan >= 16 && duJourPasFaites.length > 0 && <button className="sans-suite-cta point16-cta" onClick={() => { setVue("agenda"); setSelection(null); }}>
            <span className="sans-suite-icone"><Clock3 size={20} /></span>
            <span><strong>Point de 16 h : {duJourPasFaites.length} action{duJourPasFaites.length > 1 ? "s" : ""} du jour pas encore faite{duJourPasFaites.length > 1 ? "s" : ""}</strong><small>Il reste la fin de journée pour les traiter</small></span>
            <ArrowRight size={18} />
          </button>}
          {nonAppeles.length > 0 && <button className="sans-suite-cta" onClick={() => { setFiltreNonAppeles(true); setFiltreSansSuite(false); setFiltreEndormis(false); setVue("dossiers"); setSelection(null); }}>
            <span className="sans-suite-icone"><PhoneCall size={20} /></span>
            <span><strong>{nonAppeles.length} prospect{nonAppeles.length > 1 ? "s" : ""} pas appelé{nonAppeles.length > 1 ? "s" : ""} sous 24 h</strong><small>Créés depuis plus d’un jour, sans aucun échange noté</small></span>
            <ArrowRight size={18} />
          </button>}
          {sansSuite.length > 0 && <button className="sans-suite-cta" onClick={() => { setFiltreSansSuite(true); setFiltreNonAppeles(false); setVue("dossiers"); setSelection(null); }}>
            <span className="sans-suite-icone"><CircleAlert size={20} /></span>
            <span><strong>{sansSuite.length} dossier{sansSuite.length > 1 ? "s" : ""} sans suite</strong><small>Aucune prochaine action prévue : donnez-leur une suite</small></span>
            <ArrowRight size={18} />
          </button>}
          <Doublons client={client} organisationId={session.user.organisationId} utilisateurId={session.user.id} manager={manager} agents={agents} bandeau onFusion={() => { void charger(); setManagerRefreshKey((value) => value + 1); }} />
          {mesEndormis > 0 && <button className="sans-suite-cta endormis-cta" onClick={() => { setFiltreEndormis(true); setFiltreSansSuite(false); setVue("dossiers"); setSelection(null); }}>
            <span className="sans-suite-icone"><Hourglass size={20} /></span>
            <span><strong>{mesEndormis} dossier{mesEndormis > 1 ? "s" : ""} endormi{mesEndormis > 1 ? "s" : ""}</strong><small>Sans contact depuis trop longtemps : un appel les réveille</small></span>
            <ArrowRight size={18} />
          </button>}
          <button className="new-cta" disabled={!profilActif && !manager} onClick={() => { setMessage(""); setCreation(true); }}><span><CirclePlus size={22} /> Nouveau prospect</span><ArrowRight size={19} /></button>
          {!profilActif && !manager && <div className="warning">Votre profil commercial doit être lié par un responsable avant toute nouvelle saisie.</div>}
          <div className="section-heading"><div><p className="eyebrow">VOS PRIORITÉS</p><h2>À faire</h2></div><button onClick={() => setVue("agenda")}>Tout voir <ArrowRight size={16} /></button></div>
          {[...retard, ...duJour, ...prochaines].slice(0, 3).map(carteTache)}
          {taches.length === 0 && <div className="empty"><CalendarDays size={26} /><strong>Programme à jour</strong><p>Vos prochaines actions apparaîtront ici.</p></div>}
          {!manager && profilActif && enLigne && <details className="my-stats"><summary><TrendingUp size={18} /><span><strong>Mes indicateurs</strong><small>7 derniers jours : actions détaillées, dossiers, conversion</small></span><ChevronDown size={18} /></summary><CommercialActionsDetail client={client} organisationId={session.user.organisationId} debut={day(new Date(Date.now() - 6 * 86400000).toISOString())} fin={aujourdHui} equipe={false} onOuvrirDossier={(id) => setSelection(id)} /><CommercialDashboard client={client} organisationId={session.user.organisationId} debut={day(new Date(Date.now() - 6 * 86400000).toISOString())} fin={aujourdHui} equipe={false} /></details>}
        </>}
        {vue === "dossiers" && <>
          {manager && <div className="dossier-mode-switch" role="group" aria-label="Mode des dossiers"><button type="button" className={!gestionAvancee ? "active" : ""} aria-pressed={!gestionAvancee} onClick={() => setGestionAvancee(false)}>Vue rapide</button><button type="button" className={gestionAvancee ? "active" : ""} aria-pressed={gestionAvancee} onClick={() => { setAgentGestion(""); setGestionAvancee(true); }}>Gestion avancée</button></div>}
          {manager && gestionAvancee ? <ManagerWorkspace mode="prospects" initialAgent={agentGestion} agentsDisponibles={agentsTous} client={client} organisationId={session.user.organisationId} refreshKey={managerRefreshKey} localites={localites} onCreate={() => { setMessage(""); setCreation(true); }} onTeamChanged={() => setManagerRefreshKey((value) => value + 1)} /> : <>
          <div className="page-title"><p className="eyebrow">{manager ? "PORTEFEUILLE DE L’ÉQUIPE" : "VOTRE PORTEFEUILLE"}</p><h1>Les dossiers <span>{dossiers.filter((dossier) => dossier.etape !== "perdu").length}{dossiersSuivants ? "+" : ""}</span></h1><p>Retrouvez vite un contact et poursuivez le suivi.</p></div>
          <div className="search-field"><Search size={18} /><input value={recherche} onChange={(event) => setRecherche(event.target.value)} placeholder="Nom, téléphone, commune…" aria-label="Rechercher un dossier" /></div>
          <div className="chips sans-suite-chips" role="group" aria-label="Filtre rapide"><button type="button" className={!filtreSansSuite && !filtreEndormis && !filtreNonAppeles ? "active" : ""} aria-pressed={!filtreSansSuite && !filtreEndormis && !filtreNonAppeles} onClick={() => { setFiltreSansSuite(false); setFiltreEndormis(false); setFiltreNonAppeles(false); }}>Tous</button>{nonAppeles.length > 0 && <button type="button" className={`chip-alerte${filtreNonAppeles ? " active" : ""}`} aria-pressed={filtreNonAppeles} onClick={() => { setFiltreNonAppeles(true); setFiltreSansSuite(false); setFiltreEndormis(false); }}><PhoneCall size={14} /> Pas appelés 24 h · {nonAppeles.length}</button>}<button type="button" className={`chip-alerte${filtreSansSuite ? " active" : ""}`} aria-pressed={filtreSansSuite} onClick={() => { setFiltreSansSuite(true); setFiltreEndormis(false); setFiltreNonAppeles(false); }}><CircleAlert size={14} /> Sans suite · {sansSuite.length}</button>{endormis.size > 0 && <button type="button" className={`chip-endormi${filtreEndormis ? " active" : ""}`} aria-pressed={filtreEndormis} onClick={() => { setFiltreEndormis(true); setFiltreSansSuite(false); setFiltreNonAppeles(false); }}><Hourglass size={14} /> Endormis · {endormis.size}</button>}</div>
          {filtreEndormis && <p className="field-help">Dossiers sans contact depuis trop longtemps pour leur étape (Nouveau 3 j, Contact établi 8 j, Rendez-vous 6 j, Proposition 8 j, Négociation 6 j). Les plus anciens d’abord : un appel les réveille.</p>}
          {filtreNonAppeles && <p className="field-help">Nouveaux prospects créés depuis plus de 24 h sans aucun échange noté. Les plus anciens d’abord : appelez-les.</p>}
          {filtreSansSuite && <p className="field-help">Vos dossiers en cours sans aucune action programmée. Les chauds d’abord. Touchez « Donner une suite » pour programmer la prochaine action.</p>}
          <div className="desktop-dossier-filters"><button ref={boutonFiltresRef} type="button" className="desktop-filter-trigger" aria-haspopup="dialog" aria-expanded={filtresOuverts} onClick={ouvrirFiltres}><SlidersHorizontal size={17} /> Filtres {nombreFiltresDesktop > 0 && <em>{nombreFiltresDesktop}</em>}<ChevronDown size={16} /></button><button ref={boutonFiltresMobileRef} type="button" className="mobile-filter-trigger" aria-haspopup="dialog" aria-expanded={filtresOuverts} onClick={ouvrirFiltres}><SlidersHorizontal size={17} /> Filtres {nombreFiltresDesktop > 0 && <em>{nombreFiltresDesktop}</em>}<ChevronDown size={16} /></button>{filtresOuverts && <div className="desktop-filter-backdrop" onClick={fermerFiltres}><section className="desktop-filter-dialog" role="dialog" aria-modal="true" aria-labelledby="dossier-filters-title" onClick={(event) => event.stopPropagation()}><div className="desktop-filter-dialog-head"><div><p className="eyebrow">AFFINER LA LISTE</p><h2 id="dossier-filters-title">Filtrer les dossiers</h2><span>{apercuFiltresDesktop} résultat{apercuFiltresDesktop > 1 ? "s" : ""} correspondant{apercuFiltresDesktop > 1 ? "s" : ""}</span></div><button type="button" onClick={fermerFiltres} aria-label="Fermer les filtres"><X size={19} /></button></div><div className="desktop-filter-grid">
            <label>Étape<select autoFocus value={brouillonFiltres.etape} onChange={(event) => modifierFiltreDesktop("etape", event.target.value)}><option value="">Toutes, sauf les perdus</option>{etapes.map(([value, title]) => <option key={value} value={value}>{value === "perdu" ? "Perdus (dossiers clos)" : title}</option>)}</select></label>
            <label>Service<select value={brouillonFiltres.service} onChange={(event) => modifierFiltreDesktop("service", event.target.value)}><option value="">Tous les services</option>{services.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>
            <label>Source<select value={brouillonFiltres.source} onChange={(event) => modifierFiltreDesktop("source", event.target.value)}><option value="">Toutes les sources</option><option value="manuel">Saisie manuelle</option>{sources.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>
            <label>Température<select value={brouillonFiltres.temperature} onChange={(event) => modifierFiltreDesktop("temperature", event.target.value)}><option value="">Toutes</option><option value="chaud">Chaud</option><option value="tiede">Tiède</option><option value="froid">Froid</option><option value="sans_temperature">Non qualifié</option></select></label>
            <label>Commune ou localité<select value={brouillonFiltres.localite} onChange={(event) => modifierFiltreDesktop("localite", event.target.value)}><option value="">Toutes les localités</option><option value="sans_localite">Non sélectionnée</option>{localites.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></label>
            {manager && <label>Agent<select value={brouillonFiltres.agent} onChange={(event) => modifierFiltreDesktop("agent", event.target.value)}><option value="">Tous les agents</option><option value="sans_agent">Non attribué</option>{agentsTous.map((item) => <option key={item.user_id} value={item.user_id}>{item.nom}{item.actif ? "" : " (inactif)"}</option>)}</select></label>}
            <label>Créé depuis<input type="date" value={brouillonFiltres.debut} max={brouillonFiltres.fin || undefined} onChange={(event) => modifierFiltreDesktop("debut", event.target.value)} /></label>
            <label>Créé jusqu’au<input type="date" value={brouillonFiltres.fin} min={brouillonFiltres.debut || undefined} onChange={(event) => modifierFiltreDesktop("fin", event.target.value)} /></label>
          </div><div className="desktop-filter-dialog-footer"><button type="button" className="desktop-filter-reset" onClick={() => setBrouillonFiltres(filtresDesktopVides)}>Réinitialiser</button><div><button type="button" className="desktop-filter-cancel" onClick={fermerFiltres}>Annuler</button><button type="button" className="desktop-filter-apply" disabled={!!brouillonFiltres.debut && !!brouillonFiltres.fin && brouillonFiltres.debut > brouillonFiltres.fin} onClick={() => { setFiltresDesktop(brouillonFiltres); fermerFiltres(); }}>Afficher {apercuFiltresDesktop} dossier{apercuFiltresDesktop > 1 ? "s" : ""}</button></div></div></section></div>}</div>
          {desktopLayout ? <DesktopDossierTable dossiers={dossiersVisibles} contacts={contactParId} localites={localiteParId} agents={agentParId} manager={manager} onOpen={setSelection} />
            : <div className="dossier-list">{dossiersVisibles.map((dossier) => { const contact = contactParId.get(dossier.contact_id); const commune = dossier.localite_id ? localiteParId.get(dossier.localite_id)?.nom : contact?.localisation; const carte = <button className="dossier-card" key={dossier.id} onClick={() => setSelection(dossier.id)}><span className="avatar">{(contact?.nom ?? "?").slice(0, 1).toUpperCase()}</span><span className="dossier-main"><strong>{contact?.nom ?? "Contact"}</strong><span>{(dossier.services ?? [dossier.service]).map((service) => label(services, service)).join(" · ")}</span><small><MapPin size={12} /> {commune || "Commune à préciser"}</small></span><span className="dossier-right"><span className="stage" data-stage={dossier.etape}>{label(etapes, dossier.etape)}</span>{idsSansSuite.has(dossier.id) && <span className="sans-suite-badge">Sans suite</span>}{endormis.has(dossier.id) && <span className="endormi-badge" title="Sans contact depuis trop longtemps pour cette étape"><Hourglass size={11} /> {endormis.get(dossier.id)} j</span>}<ChevronRight size={18} /></span></button>; return idsSansSuite.has(dossier.id) ? <div className="carte-avec-suite" key={dossier.id}>{carte}<button type="button" className="suite-bouton" onClick={() => { setMessage(""); setSuite(dossier.id); }}><CalendarPlus size={16} /> Donner une suite</button></div> : carte; })}</div>}
          {dossiersVisibles.length === 0 && <div className="empty mobile-dossier-empty"><Users size={26} /><strong>Aucun dossier trouvé</strong><p>{dossiersSuivants ? "Chargez les dossiers suivants pour poursuivre la recherche." : "Changez de filtre ou ajoutez un prospect."}</p></div>}
          {dossiersSuivants && <div className="dossier-load-more"><span>La recherche porte sur les {dossiers.length} dossiers chargés.</span><button type="button" disabled={chargementSuite} onClick={() => void chargerSuiteDossiers()}>{chargementSuite ? "Chargement…" : "Charger les dossiers suivants"}<ArrowRight size={16} /></button></div>}
          </>}
        </>}
        {vue === "agenda" && <><div className="page-title"><p className="eyebrow">LE BON MOMENT</p><h1>Mon agenda</h1><p>{taches.length} action{taches.length > 1 ? "s" : ""} à suivre, classées par priorité.</p></div>{[
          { title: "En retard", items: retard, tone: "late" },
          { title: "Aujourd’hui", items: duJour, tone: "today" },
          { title: "À venir", items: prochaines, tone: "future" },
        ].map((group) => <section className="agenda-group" key={group.title}><h2><span className={`group-dot ${group.tone}`} />{group.title}<small>{group.items.length}</small></h2>{group.items.length ? group.items.map(carteTache) : <p className="group-empty">Aucune action</p>}</section>)}
          {sansSuite.length > 0 && <section className="agenda-group"><h2><span className="group-dot late" />Dossiers sans suite<small>{sansSuite.length}</small></h2><p className="group-empty">Aucune action n’est prévue pour ces dossiers.</p>{sansSuite.slice(0, 5).map(carteSansSuite)}{sansSuite.length > 5 && <button type="button" className="text-action" onClick={() => { setFiltreSansSuite(true); setVue("dossiers"); }}>Voir les {sansSuite.length} dossiers sans suite <ArrowRight size={15} /></button>}</section>}</>}
        {vue === "pilotage" && manager && <ManagerWorkspace mode="performance" client={client} organisationId={session.user.organisationId} refreshKey={managerRefreshKey} localites={localites} onCreate={() => { setMessage(""); setCreation(true); }} onTeamChanged={() => setManagerRefreshKey((value) => value + 1)} onOpenAgentDossiers={(agentId) => { setAgentGestion(agentId); setGestionAvancee(true); setVue("dossiers"); }} />}
        {vue === "compte" && <><div className="page-title"><p className="eyebrow">VOTRE ESPACE</p><h1>Mon compte</h1></div><div className="account-card"><div className="account-avatar">{(session.user.name ?? "C").slice(0, 1).toUpperCase()}</div><strong>{session.user.name}</strong><span>Équipe commerciale Trabad</span><div className="account-status"><span className={enLigne ? "" : "offline"}>● {enLigne ? "En ligne" : "Hors ligne"}{fileAttente.length ? ` · ${fileAttente.length} en attente` : ""}</span><span>{profilActif ? "Profil actif" : "Profil non lié"}</span></div></div>{manager && <button className="manager-link" onClick={() => setVue("localites")}><span className="manager-icon"><MapPinned size={20} /></span><span><strong>Communes & localités</strong><small>Ajouter, activer ou désactiver des lieux</small></span><ChevronRight size={19} /></button>}<div className="account-note"><Compass size={20} /><p>Sans réseau, vos dossiers restent consultables et vos saisies sont gardées sur l’appareil, puis envoyées automatiquement au retour de la connexion. Le GPS n’est ajouté qu’avec l’autorisation de votre appareil.</p></div><button className="logout" disabled={!enLigne} onClick={() => void deconnecter()}><LogOut size={18} /> Se déconnecter</button>{!enLigne && <p className="field-help">La déconnexion nécessite le réseau.</p>}</>}
        {vue === "biens" && <Biens client={client} utilisateurId={session.user.id} manager={manager} agents={agents} enLigne={enLigne} />}
        {vue === "vitrine" && accesVitrine && <VitrineWorkspace client={client} canEdit={accesVitrine === "editor"} section={sectionVitrine} onSection={setSectionVitrine} onglets refreshKey={vitrineRefreshKey} enLigne={enLigne} />}
        {vue === "localites" && manager && <ManagerLocalities client={client} organisationId={session.user.organisationId} localites={localites} reload={() => charger(false, "localites")} onBack={() => setVue("compte")} />}
      </>}
    </main>
    {(profilActif || manager) && (vue === "dossiers" || vue === "agenda") && <button className="fab" onClick={() => { setMessage(""); setCreation(true); }} aria-label="Nouveau prospect"><CirclePlus size={26} /></button>}
    <nav className={`bottom-nav ${navigation.length > 5 ? "dense-nav" : manager || navigation.length > 4 ? "manager-nav" : ""}`} aria-label="Navigation principale">{navigation.map(([key, Icon, title]) => <button key={key} className={vue === key || key === "compte" && vue === "localites" ? "active" : ""} onClick={() => { setVue(key); setSelection(null); }}><Icon size={21} /><span>{title}</span></button>)}</nav>

    {selection && dossierActif && <div className="sheet-backdrop" onClick={() => setSelection(null)}><section className="sheet" role="dialog" aria-modal="true" aria-label="Détail du dossier" onClick={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="sheet-head"><button className="icon-button" onClick={() => setSelection(null)} aria-label="Retour"><ArrowLeft size={20} /></button><span>DÉTAIL DU DOSSIER</span><button className="icon-button" onClick={() => setSelection(null)} aria-label="Fermer"><X size={20} /></button></div><div className="sheet-body">
      {message && <div className="toast" role="status">{message}</div>}
      {dossierLocal && <div className="warning"><CloudUpload size={16} /> Dossier enregistré sur l’appareil. Il sera envoyé au retour du réseau ; vous pourrez ensuite le modifier.</div>}
      {idsSansSuite.has(dossierActif.id) && <div className="sans-suite-bandeau"><CircleAlert size={17} /><span>Aucune prochaine action n’est prévue pour ce dossier.</span><button type="button" onClick={() => { setMessage(""); setSuite(dossierActif.id); }}>Donner une suite</button></div>}
      <div className="detail-avatar">{(contactActif?.nom ?? "?").slice(0, 1).toUpperCase()}</div><h2>{contactActif?.nom ?? "Contact"}</h2><p>{(dossierActif.services ?? [dossierActif.service]).map((service) => label(services, service)).join(" · ")}</p>
      <div className="detail-chips"><span className="stage" data-stage={dossierActif.etape}>{label(etapes, dossierActif.etape)}</span>{endormis.has(dossierActif.id) && <span className="endormi-badge"><Hourglass size={12} /> Endormi · {endormis.get(dossierActif.id)} j sans contact</span>}{dossierActif.localite_id && <span className="place-chip"><MapPin size={13} /> {localiteParId.get(dossierActif.localite_id)?.nom ?? contactActif?.localisation}</span>}</div>
      <div className="detail-block"><small>QUALIFICATION</small><p>Source : {label(sources, dossierActif.source)} · Température : {label([["froid", "Froid"], ["tiede", "Tiède"], ["chaud", "Chaud"]], dossierActif.temperature ?? "À qualifier")}</p></div>
      {contactActif?.telephone && <a className="call-button" href={`tel:${contactActif.telephone}`} onClick={() => noterAppel(dossierActif.id)}><Phone size={18} /> Appeler {contactActif.telephone}</a>}
      {!dossierLocal && <div className="detail-block"><ContactsDossier client={client} dossierId={dossierActif.id} modifiable={!!dossierActif.owner_id} refreshKey={historiqueVersion} onNomModifie={() => void charger(false, "crm")} /></div>}
      {!dossierLocal && <CoordonneesDossier client={client} dossierId={dossierActif.id} contactId={dossierActif.contact_id} modifiable={!!dossierActif.owner_id} refreshKey={historiqueVersion} />}
      {dossierActif.besoin && <div className="detail-block"><small>BESOIN EXPRIMÉ</small><p>{dossierActif.besoin}</p></div>}
      {(dossierActif.type_bien || dossierActif.adresse_bien) && <div className="detail-block"><small>BIEN CONCERNÉ</small><p>{[dossierActif.type_bien, dossierActif.adresse_bien].filter(Boolean).join(" · ")}</p></div>}
      <div className="detail-block"><small>POSITION GPS</small>{dossierActif.gps_latitude !== null && dossierActif.gps_longitude !== null ? <p><a className="map-link" href={`https://www.google.com/maps?q=${dossierActif.gps_latitude},${dossierActif.gps_longitude}`} target="_blank" rel="noopener noreferrer"><MapPinned size={16} /> Ouvrir sur la carte ↗</a></p> : <p>Non renseignée</p>}{!dossierLocal && <button className="text-action" onClick={() => ajouterGps(dossierActif)}><Crosshair size={15} /> {dossierActif.gps_latitude === null ? "Ajouter ma position" : "Actualiser la position"}</button>}</div>
      <label className="field">Étape du dossier<select value={etapeAConfirmer ?? dossierActif.etape} disabled={busy || dossierLocal} onChange={(event) => { const etape = event.target.value; if (motifsPour(etape)) setEtapeAConfirmer(etape); else { setEtapeAConfirmer(null); changerEtape(dossierActif, etape); } }}>{etapes.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>
      {etapeAConfirmer && motifsPour(etapeAConfirmer) && <form className="new-form motif-confirm" onSubmit={(event) => { event.preventDefault(); changerEtape(dossierActif, etapeAConfirmer, lireMotif(new FormData(event.currentTarget))); }}><p className="field-help">Pourquoi ce dossier passe-t-il en « {label(etapes, etapeAConfirmer)} » ?</p><MotifField key={etapeAConfirmer} options={motifsPour(etapeAConfirmer)!} /><div className="flow-actions"><button type="button" className="secondary-button" onClick={() => setEtapeAConfirmer(null)}>Annuler</button><button className="primary-button" disabled={busy}>Confirmer <Check size={17} /></button></div></form>}
      <details className="detail-block history-block"><summary><small>HISTORIQUE COMPLET DU DOSSIER</small><span>Créateur, propriétaires, étapes et actions</span></summary>{dossierLocal ? <p className="field-help">Disponible après l’envoi du dossier.</p> : <DossierHistory client={client} dossierId={dossierActif.id} refreshKey={historiqueVersion} />}</details>
      <h3>Programmer une action</h3>{dossierLocal ? <p className="field-help">Disponible dès que le dossier aura été envoyé.</p> : dossierActif.owner_id ? <form className="new-form" onSubmit={(event) => { event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement); const titre = String(form.get("titre")); const echeance = new Date(`${form.get("echeance")}:00Z`).toISOString(); const responsable = dossierActif.owner_id; const opportunite = dossierActif.id; void executer({ type: "insert", table: "crm_taches", libelle: `Action « ${titre} »`, valeurs: { organisation_id: session.user.organisationId, opportunite_id: opportunite, responsable_id: responsable, createur_id: session.user.id, titre, echeance_at: echeance } }, "Action programmée.", "taches", () => { if (responsable === session.user.id) ajouterTacheLocale({ id: idLocal(), opportunite_id: opportunite, titre, echeance_at: echeance, notes: null }); }).then((success) => { if (success) formElement.reset(); }); }}><label className="field">Action<select name="titre" defaultValue="Rappeler">{actions.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><label className="field">Date et heure (Abidjan)<input name="echeance" type="datetime-local" defaultValue={nextReminder()} required /></label><button className="primary-button" disabled={busy}>Ajouter au programme <ArrowRight size={17} /></button></form> : <p className="field-help">Attribuez d’abord ce dossier à un commercial depuis Loc Manager.</p>}
    </div></section></div>}

    {suite && (() => {
      const dossier = dossierParId.get(suite);
      if (!dossier) return null;
      const contact = contactParId.get(dossier.contact_id);
      return <DonnerSuite key={suite} contact={contact?.nom ?? "Dossier"} telephone={contact?.telephone}
        contexte={`${label(etapes, dossier.etape)}${dossier.temperature ? ` · ${label([["froid", "Froid"], ["tiede", "Tiède"], ["chaud", "Chaud"]], dossier.temperature)}` : ""} · aucune action prévue`}
        busy={busy} message={message}
        onFermer={() => setSuite(null)}
        onOuvrirFiche={() => { setSuite(null); setSelection(dossier.id); }}
        onAppeler={() => { noterAppel(dossier.id); setSuite(null); }}
        onValider={(titre, echeance) => void programmerSuite(dossier.id, titre, echeance)} />;
    })()}
    {apresAppel && (() => {
      const dossier = dossierParId.get(apresAppel.dossierId);
      if (!dossier) return null;
      const tache = apresAppel.tacheId ? taches.find((item) => item.id === apresAppel.tacheId) : taches.find((item) => item.opportunite_id === dossier.id);
      return <ApresAppel key={apresAppel.dossierId} contact={contactParId.get(dossier.contact_id)?.nom ?? "Dossier"} etape={dossier.etape} sansTemperature={!dossier.temperature}
        action={tache?.titre} busy={busy} message={message}
        onFermer={() => { setApresAppel(null); setMessage(""); }}
        onValider={(compte) => void enregistrerAppel(dossier, tache?.id ?? null, compte)} />;
    })()}
    {reprogrammation && (() => {
      const dossier = dossierParId.get(reprogrammation.opportunite_id);
      const contact = dossier ? contactParId.get(dossier.contact_id)?.nom : null;
      return <ReprogrammerAction key={reprogrammation.id} titre={reprogrammation.titre} contact={contact ?? "Dossier"}
        echeance={reprogrammation.echeance_at} busy={busy} message={message}
        onFermer={() => setReprogrammation(null)}
        onValider={(echeance, motif) => void reprogrammerTache(reprogrammation, echeance, motif)} />;
    })()}
    {completion && <div className="sheet-backdrop" onClick={() => setCompletion(null)}><section className="sheet compact-sheet" role="dialog" aria-modal="true" aria-label="Terminer l’action" onClick={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="sheet-head"><button className="icon-button" onClick={() => setCompletion(null)} aria-label="Retour"><ArrowLeft size={20} /></button><span>COMPTE RENDU</span><button className="icon-button" onClick={() => setCompletion(null)} aria-label="Fermer"><X size={20} /></button></div><div className="sheet-body"><h2>{completion.titre}</h2><p>Notez le résultat et choisissez la suite. Tout sera conservé dans l’historique.</p>{message && <div className="toast" role="status">{message}</div>}<form className="new-form" onSubmit={(event) => void terminerTache(event)}><label className="field">Type d’échange<select name="type"><option value="appel">Appel</option><option value="visite">Visite</option><option value="rendez_vous">Rendez-vous</option><option value="message">Message</option><option value="note">Note</option></select></label><label className="field">Résultat<input name="resultat" required autoFocus placeholder="Ex. rendez-vous confirmé" /></label><label className="field">Note complémentaire<textarea name="notes" rows={2} placeholder="Facultatif" /></label><label className="field">Suite à donner<select name="decision" value={completionDecision} onChange={(event) => setCompletionDecision(event.target.value)}><option value="programmer">Programmer la prochaine action</option><option value="classer">Clore le dossier (gagné, perdu, vivier)</option></select></label>{completionDecision === "programmer" && <><label className="field">Prochaine action<select name="prochaine_action" required>{actions.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><label className="field">Date et heure<input name="echeance" type="datetime-local" defaultValue={nextReminder()} max={maxEcheance()} required /></label>{!dossierParId.get(completion.opportunite_id)?.temperature && <label className="field">Température du prospect <b>*</b><select name="temperature" required defaultValue=""><option value="" disabled>Choisir</option><option value="froid">Froid</option><option value="tiede">Tiède</option><option value="chaud">Chaud</option></select></label>}{(() => { const etapeActuelle = dossierParId.get(completion.opportunite_id)?.etape ?? "nouveau"; return <label className="field">Étape du dossier<select name="etape_avance" defaultValue={etapeActuelle}>{etapes.filter(([value]) => !["gagne", "perdu", "reporte"].includes(value) || value === etapeActuelle).map(([value, title]) => <option key={value} value={value}>{title}{value === etapeActuelle ? " (actuelle)" : ""}</option>)}</select></label>; })()}</>}{completionDecision === "classer" && <label className="field">Clore comme<select name="etape" value={completionEtape} onChange={(event) => setCompletionEtape(event.target.value)}>{etapes.filter(([value]) => ["gagne", "perdu", "reporte"].includes(value)).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>}{completionDecision === "classer" && motifsPour(completionEtape) && <MotifField key={completionEtape} options={motifsPour(completionEtape)!} label={completionEtape === "perdu" ? "Pourquoi le dossier est-il perdu ?" : "Pourquoi le dossier va-t-il au vivier ?"} />}{completionDecision === "classer" && completionEtape === "perdu" && <p className="field-help">Le dossier sort de la liste et ses autres actions ouvertes sont annulées. Doublon ou faux numéro : choisissez une raison « fiche à écarter », elle ne compte pas comme une perte.</p>}<button className="primary-button" disabled={busy}>Terminer l’action <Check size={18} /></button></form></div></section></div>}

    {creation && <div className="sheet-backdrop" onClick={() => setCreation(false)}><section className="sheet" role="dialog" aria-modal="true" aria-label="Nouveau prospect" onClick={(event) => event.stopPropagation()}><div className="sheet-handle" /><div className="sheet-head"><button className="icon-button" onClick={() => setCreation(false)} aria-label="Retour"><ArrowLeft size={20} /></button><span>NOUVEAU PROSPECT</span><button className="icon-button" onClick={() => setCreation(false)} aria-label="Fermer"><X size={20} /></button></div><div className="sheet-body"><ProspectForm contacts={contacts} localites={localites} busy={busy} message={message} onClose={() => setCreation(false)} onSave={creerDossier} onSearchContacts={chercherContacts} manager={manager} agents={agents} /></div></section></div>}
  </div>;
}
