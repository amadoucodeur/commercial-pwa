// Classement des agents commerciaux. Copie de loc-manager/lib/classement-agents.ts (même règle dans les deux
// applications et dans le connecteur IA de LocManager) : toute modification doit être faite dans les deux.

export type AgentStat = {
	user_id: string;
	nom: string;
	actif: boolean;
	portefeuille: number;
	nouveaux: number;
	gagnes: number;
	perdus: number;
	actions: number;
	en_retard: number;
};

export const METRIQUES_AGENTS = [
	["gagnes", "Gagnés"],
	["nouveaux", "Nouveaux dossiers"],
	["actions", "Actions faites"],
	["conversion", "Taux de conversion"],
	["portefeuille", "Portefeuille en cours"],
	["en_retard", "Actions en retard"],
] as const;

export type MetriqueAgent = (typeof METRIQUES_AGENTS)[number][0];

export type AgentClasse = AgentStat & { conversion: number; rang: number };

/**
 * Agents actifs, et inactifs qui ont encore de l'activité, du meilleur au moins bon selon la métrique.
 * Rang « sportif » : deux agents à égalité ont le même numéro, le suivant saute (1, 2, 2, 4).
 */
export function classerAgents(agents: readonly AgentStat[], metrique: MetriqueAgent): AgentClasse[] {
	const tries = agents
		.map((item) => ({
			...item,
			conversion: item.gagnes + item.perdus ? item.gagnes / (item.gagnes + item.perdus) : 0,
		}))
		.filter((item) => item.actif || item.portefeuille + item.nouveaux + item.gagnes + item.actions > 0)
		.sort((a, b) => b[metrique] - a[metrique] || a.nom.localeCompare(b.nom, "fr"));
	let rang = 0;
	return tries.map((item, index) => {
		if (index === 0 || tries[index - 1][metrique] !== item[metrique]) rang = index + 1;
		return { ...item, rang };
	});
}
