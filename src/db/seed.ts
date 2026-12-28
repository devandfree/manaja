import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  calendarEvents,
  clientMessages,
  clients,
  collaborators,
  contracts,
  documents,
  expenses,
  invoices,
  missions,
  notifications,
  payments,
  quotes,
  services,
  tasks,
  timeEntries,
  workspaces,
} from './schema.ts';

const dateOffset = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const monthDate = (monthsAgo: number, day: number): string => {
  const d = new Date();
  d.setMonth(d.getMonth() - monthsAgo);
  d.setDate(Math.min(day, 28));
  return d.toISOString().slice(0, 10);
};

const makeToken = () => crypto.randomBytes(16).toString('hex');

// Helper: convert FCFA units into stored integer cents (* 100)
const fcfa = (amount: number) => Math.round(amount * 100);

export async function seedWorkspaceDemoData(workspaceId: number, ownerName: string): Promise<void> {
  const existingClients = await db
    .select({ id: clients.id })
    .from(clients)
    .where(eq(clients.workspaceId, workspaceId))
    .limit(1);

  if (existingClients.length > 0) {
    return;
  }

  await db
    .update(workspaces)
    .set({
      name: 'Manaja Conseil',
      ownerTitle: 'Consultant en stratégie & transformation digitale',
      country: 'Cameroun',
      currency: 'XAF',
      taxRate: 19.25,
      legalName: `${ownerName || 'Steve Emane'} Conseil`,
      siret: 'RC/DLA/2026/B/1428',
      vatNumber: 'M042618932045K',
      address: 'Boulevard de la Liberté, Akwa, Douala',
      phone: '+237 6 99 45 12 80',
      iban: 'CM21 10005 00001 08452193001 48',
      seeded: true,
    })
    .where(eq(workspaces.id, workspaceId));

  // 1. Collaborators
  const insertedCollabs = await db
    .insert(collaborators)
    .values([
      {
        workspaceId,
        fullName: 'Camille Laurent',
        role: 'sous_traitant',
        specialty: 'Design UI/UX & Systèmes de marque',
        email: 'camille.laurent@atelier-ui.cm',
        phone: '+237 6 77 14 39 50',
        dailyRateCents: fcfa(250000),
        accessLevel: 'missions_taches',
        avatarUrl: '/src/assets/images/kypilot_collab_avatar_1_1798034671787.jpg',
        notes: 'Partenaire design principale pour les refontes produits et ateliers UX.',
      },
      {
        workspaceId,
        fullName: 'Thomas Mercier',
        role: 'collaborateur',
        specialty: 'Développement Full-Stack & API',
        email: 'thomas@mercier-dev.cm',
        phone: '+237 6 94 53 12 40',
        dailyRateCents: fcfa(300000),
        accessLevel: 'operationnel_complet',
        avatarUrl: '/src/assets/images/kypilot_collab_avatar_2_1798034670945.jpg',
        notes: 'Intervention ponctuelle sur les architectures TypeScript et intégrations.',
      },
    ])
    .returning();

  // 2. Clients & Prospects (Cameroun & CEMAC)
  const insertedClients = await db
    .insert(clients)
    .values([
      {
        workspaceId,
        type: 'client',
        status: 'active',
        pipelineStage: 'gagne',
        companyName: 'Maison Valmont Cameroun',
        contactName: 'Claire Valmont',
        email: 'c.valmont@maisonvalmont.cm',
        phone: '+237 6 99 68 55 10',
        address: 'Rue Toyota, Bonapriso',
        city: 'Douala',
        country: 'Cameroun',
        source: 'Recommandation',
        estimatedValueCents: fcfa(8500000),
        notes: 'Client grand compte historique. Sensible à la qualité éditoriale et aux délais.',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'client',
        status: 'active',
        pipelineStage: 'gagne',
        companyName: 'NovaTech Solutions',
        contactName: 'Marc Lefèvre',
        email: 'marc.lefevre@novatech.cm',
        phone: '+237 6 75 19 44 82',
        address: 'Quartier Bastos',
        city: 'Yaoundé',
        country: 'Cameroun',
        source: 'LinkedIn',
        estimatedValueCents: fcfa(6200000),
        notes: 'Accompagnement trimestriel en structuration produit et pilotage KPI.',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'client',
        status: 'active',
        pipelineStage: 'gagne',
        companyName: 'Atelier Lumière',
        contactName: 'Sophie Bernard',
        email: 's.bernard@atelierlumiere.cm',
        phone: '+237 6 91 31 70 29',
        address: 'Bonanjo, Avenue Charles de Gaulle',
        city: 'Douala',
        country: 'Cameroun',
        source: 'Site web',
        estimatedValueCents: fcfa(4100000),
        notes: 'Refonte de l’expérience client B2B et automatisation de la facturation.',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'prospect',
        status: 'active',
        pipelineStage: 'negociation',
        companyName: 'Groupe Meridian CEMAC',
        contactName: 'Julien Morel',
        email: 'j.morel@meridian-cemac.com',
        phone: '+237 6 96 90 12 40',
        address: 'Quartier Hippodrome',
        city: 'Yaoundé',
        country: 'Cameroun',
        source: 'Recommandation',
        estimatedValueCents: fcfa(12000000),
        notes: 'Demande d’audit organisationnel multi-agences (Douala / Yaoundé / Libreville).',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'prospect',
        status: 'active',
        pipelineStage: 'devis_envoye',
        companyName: 'Studio Kora',
        contactName: 'Amélie Girard',
        email: 'amelie@studiokora.cm',
        phone: '+237 6 70 89 32 11',
        address: 'Avenue de la Plage',
        city: 'Kribi',
        country: 'Cameroun',
        source: 'Événement',
        estimatedValueCents: fcfa(4800000),
        notes: 'Proposition commerciale envoyée pour un accompagnement digital sur 6 semaines.',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'prospect',
        status: 'active',
        pipelineStage: 'besoin_identifie',
        companyName: 'Helios Énergie',
        contactName: 'David Garnier',
        email: 'd.garnier@helios-energie.cm',
        phone: '+237 6 92 22 65 08',
        address: 'Boulevard de la République, Bali',
        city: 'Douala',
        country: 'Cameroun',
        source: 'LinkedIn',
        estimatedValueCents: fcfa(7500000),
        notes: 'Premier échange très positif. Atelier de cadrage à programmer.',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'prospect',
        status: 'active',
        pipelineStage: 'premier_contact',
        companyName: 'Cabine Nord',
        contactName: 'Nadia Benali',
        email: 'n.benali@cabinenord.cm',
        phone: '+237 6 55 14 77 90',
        address: 'Quartier Djemoun',
        city: 'Bafoussam',
        country: 'Cameroun',
        source: 'Site web',
        estimatedValueCents: fcfa(2900000),
        notes: 'Intéressée par un forfait d’automatisation administrative.',
        portalToken: makeToken(),
      },
      {
        workspaceId,
        type: 'client',
        status: 'inactive',
        pipelineStage: 'gagne',
        companyName: 'Éditions Riva',
        contactName: 'Pierre Delacroix',
        email: 'p.delacroix@editionsriva.cm',
        phone: '+237 6 98 20 88 12',
        address: 'Centre administratif',
        city: 'Yaoundé',
        country: 'Cameroun',
        source: 'Recommandation',
        estimatedValueCents: fcfa(2400000),
        notes: 'Mission terminée l’an dernier. À relancer pour la prochaine collection.',
        portalToken: makeToken(),
      },
    ])
    .returning();

  const [valmont, novatech, lumiere, meridian, kora] = insertedClients;

  // 3. Service Catalog (XAF)
  const insertedServices = await db
    .insert(services)
    .values([
      {
        workspaceId,
        name: 'Audit organisationnel & digital',
        description: 'Diagnostic complet des processus métiers, outils numériques et leviers de productivité avec plan d’action priorisé.',
        category: 'Conseil',
        unitPriceCents: fcfa(450000),
        billingUnit: 'jour',
        estimatedDuration: '5 à 8 jours',
        terms: 'Acompte de 30 % à la signature. Livrable sous format synthèse exécutive.',
        isActive: true,
      },
      {
        workspaceId,
        name: 'Accompagnement stratégique mensuel',
        description: 'Comité de direction mensuel, suivi des indicateurs clés et appui continu aux décisions opérationnelles.',
        category: 'Stratégie',
        unitPriceCents: fcfa(1200000),
        billingUnit: 'mois',
        estimatedDuration: 'Engagement 3 à 6 mois',
        terms: 'Renouvelable mensuellement, préavis de 30 jours.',
        isActive: true,
      },
      {
        workspaceId,
        name: 'Conception & refonte de site web',
        description: 'Architecture UX, direction artistique, développement responsive et optimisation des performances.',
        category: 'Numérique',
        unitPriceCents: fcfa(3500000),
        billingUnit: 'forfait',
        estimatedDuration: '4 à 6 semaines',
        terms: 'Inclus 2 cycles de révision et mise en ligne.',
        isActive: true,
      },
      {
        workspaceId,
        name: 'Automatisation & workflows IA',
        description: 'Conception de flux automatisés pour le suivi commercial, la facturation et la synthèse documentaire.',
        category: 'Automatisation',
        unitPriceCents: fcfa(65000),
        billingUnit: 'heure',
        estimatedDuration: '15 à 40 heures',
        terms: 'Facturation au temps réel consommé avec relevé hebdomadaire.',
        isActive: true,
      },
      {
        workspaceId,
        name: 'Atelier de formation équipe',
        description: 'Session pratique sur mesure pour former vos collaborateurs aux outils collaboratifs et méthodes agiles.',
        category: 'Formation',
        unitPriceCents: fcfa(850000),
        billingUnit: 'jour',
        estimatedDuration: '1 à 2 jours',
        terms: 'Supports pédagogiques numériques inclus.',
        isActive: true,
      },
    ])
    .returning();

  // 4. Quotes (TVA Cameroun 19.25 %)
  const tvaRate = 19.25;
  const calc = (sub: number) => {
    const tax = Math.round(sub * (tvaRate / 100));
    return { subtotalCents: fcfa(sub), taxCents: fcfa(tax), totalCents: fcfa(sub + tax) };
  };

  const insertedQuotes = await db
    .insert(quotes)
    .values([
      {
        workspaceId,
        clientId: valmont.id,
        reference: 'DEV-2026-014',
        title: 'Transformation digitale & CRM Maison Valmont',
        status: 'accepte',
        issueDate: monthDate(2, 6),
        validUntil: monthDate(1, 6),
        discountPercent: 0,
        taxRate: tvaRate,
        ...calc(7050000),
        items: [
          { id: 'q1-1', description: 'Audit organisationnel & digital (6 jours)', quantity: 6, unitPriceCents: fcfa(450000), billingUnit: 'jour', serviceId: insertedServices[0].id },
          { id: 'q1-2', description: 'Déploiement CRM & automatisations commerciales', quantity: 1, unitPriceCents: fcfa(3500000), billingUnit: 'forfait', serviceId: insertedServices[2].id },
          { id: 'q1-3', description: 'Formation de l’équipe commerciale (1 jour)', quantity: 1, unitPriceCents: fcfa(850000), billingUnit: 'jour', serviceId: insertedServices[4].id },
        ],
        terms: 'Acompte de 40 % à la commande, solde à la réception des livrables.',
        notes: 'Validé par Claire Valmont le 14 du mois.',
      },
      {
        workspaceId,
        clientId: novatech.id,
        reference: 'DEV-2026-018',
        title: 'Accompagnement pilotage produit T4',
        status: 'accepte',
        issueDate: monthDate(1, 10),
        validUntil: monthDate(0, 10),
        discountPercent: 5,
        taxRate: tvaRate,
        ...calc(4560000),
        items: [
          { id: 'q2-1', description: 'Accompagnement stratégique mensuel (4 mois)', quantity: 4, unitPriceCents: fcfa(1200000), billingUnit: 'mois', serviceId: insertedServices[1].id },
        ],
        terms: 'Facturation mensuelle en fin de mois, règlement à 30 jours.',
        notes: 'Remise fidélité 5 % appliquée sur le trimestre.',
      },
      {
        workspaceId,
        clientId: meridian.id,
        reference: 'DEV-2026-021',
        title: 'Audit opérationnel multi-sites Meridian CEMAC',
        status: 'en_attente',
        issueDate: dateOffset(-6),
        validUntil: dateOffset(24),
        discountPercent: 0,
        taxRate: tvaRate,
        ...calc(5400000),
        items: [
          { id: 'q3-1', description: 'Entretiens métiers & cartographie des flux (8 jours)', quantity: 8, unitPriceCents: fcfa(450000), billingUnit: 'jour', serviceId: insertedServices[0].id },
          { id: 'q3-2', description: 'Feuille de route & restitution direction (4 jours)', quantity: 4, unitPriceCents: fcfa(450000), billingUnit: 'jour', serviceId: insertedServices[0].id },
        ],
        terms: 'Valable 30 jours. Démarrage possible sous 10 jours ouvrés.',
        notes: 'Relance prévue jeudi avant le comité de direction.',
      },
      {
        workspaceId,
        clientId: kora.id,
        reference: 'DEV-2026-022',
        title: 'Refonte plateforme client Studio Kora',
        status: 'envoye',
        issueDate: dateOffset(-3),
        validUntil: dateOffset(27),
        discountPercent: 0,
        taxRate: tvaRate,
        ...calc(4100000),
        items: [
          { id: 'q4-1', description: 'Conception & refonte de site web', quantity: 1, unitPriceCents: fcfa(3500000), billingUnit: 'forfait', serviceId: insertedServices[2].id },
          { id: 'q4-2', description: 'Ateliers de contenu & formation éditoriale', quantity: 1, unitPriceCents: fcfa(600000), billingUnit: 'forfait', serviceId: insertedServices[4].id },
        ],
        terms: 'Paiement en 3 échéances : 30 % / 40 % / 30 %.',
        notes: 'Partagé dans le portail client Studio Kora.',
      },
    ])
    .returning();

  // 5. Missions
  const insertedMissions = await db
    .insert(missions)
    .values([
      {
        workspaceId,
        clientId: valmont.id,
        quoteId: insertedQuotes[0].id,
        title: 'Transformation digitale & CRM Maison Valmont',
        objectives: 'Unifier la base clients VIP, réduire le temps de devis de 45 % et outiller le suivi après-vente.',
        scope: 'Audit commercial, paramétrage CRM, migration des contacts, automatisation des relances et formation.',
        status: 'en_cours',
        progress: 68,
        startDate: monthDate(1, 15),
        endDate: dateOffset(18),
        budgetCents: fcfa(7050000),
        costCents: fcfa(1450000),
        deliverables: [
          { id: 'd1', label: 'Rapport de diagnostic commercial', completed: true, sharedWithClient: true, dueDate: monthDate(1, 25) },
          { id: 'd2', label: 'Architecture CRM & pipeline validé', completed: true, sharedWithClient: true, dueDate: dateOffset(-5) },
          { id: 'd3', label: 'Modèles de devis & automatisations e-mail', completed: false, sharedWithClient: true, dueDate: dateOffset(8) },
          { id: 'd4', label: 'Session de formation équipe (Douala)', completed: false, sharedWithClient: true, dueDate: dateOffset(16) },
        ],
        notes: 'Point hebdomadaire chaque mardi à 10h00.',
      },
      {
        workspaceId,
        clientId: novatech.id,
        quoteId: insertedQuotes[1].id,
        title: 'Pilotage stratégique produit NovaTech',
        objectives: 'Structurer la gouvernance produit et fiabiliser les indicateurs mensuels de revenu récurrent.',
        scope: 'Comité mensuel, revue de roadmap, modèle de reporting direction et mentoring.',
        status: 'en_cours',
        progress: 50,
        startDate: monthDate(2, 1),
        endDate: dateOffset(60),
        budgetCents: fcfa(4560000),
        costCents: fcfa(650000),
        deliverables: [
          { id: 'd5', label: 'Tableau de bord KPI produit & finance', completed: true, sharedWithClient: true, dueDate: monthDate(1, 12) },
          { id: 'd6', label: 'Revue trimestrielle des priorités Q1', completed: false, sharedWithClient: true, dueDate: dateOffset(12) },
        ],
        notes: 'Excellent engagement de l’équipe dirigeante.',
      },
      {
        workspaceId,
        clientId: lumiere.id,
        quoteId: null,
        title: 'Refonte parcours client B2B Atelier Lumière',
        objectives: 'Clarifier l’offre de services sur-mesure et fluidifier la prise de rendez-vous en ligne.',
        scope: 'Audit UX, maquettes Figma, développement et recette complète avant mise en production.',
        status: 'en_revision',
        progress: 90,
        startDate: monthDate(2, 10),
        endDate: dateOffset(5),
        budgetCents: fcfa(3500000),
        costCents: fcfa(950000),
        deliverables: [
          { id: 'd7', label: 'Maquettes haute fidélité validées', completed: true, sharedWithClient: true, dueDate: monthDate(1, 5) },
          { id: 'd8', label: 'Recette finale & guide de prise en main', completed: false, sharedWithClient: true, dueDate: dateOffset(4) },
        ],
        notes: 'En attente de validation finale des textes de la page Tarifs.',
      },
    ])
    .returning();

  // 6. Tasks
  const insertedTasks = await db
    .insert(tasks)
    .values([
      {
        workspaceId,
        missionId: insertedMissions[0].id,
        clientId: valmont.id,
        assigneeId: insertedCollabs[0].id,
        title: 'Finaliser les gabarits de devis Maison Valmont',
        description: 'Vérifier les mentions légales (NIU, RCCM), conditions de remise et alignement visuel PDF.',
        category: 'Livrable',
        priority: 'urgente',
        status: 'en_cours',
        dueDate: dateOffset(2),
        attachmentLabel: 'Charte_Valmont_2026.pdf',
      },
      {
        workspaceId,
        missionId: insertedMissions[0].id,
        clientId: valmont.id,
        assigneeId: insertedCollabs[1].id,
        title: 'Tester l’import CSV des 1 200 contacts VIP',
        description: 'Contrôler la déduplication sur l’adresse e-mail et les tags de segmentation.',
        category: 'Technique',
        priority: 'elevee',
        status: 'a_faire',
        dueDate: dateOffset(4),
        attachmentLabel: '',
      },
      {
        workspaceId,
        missionId: insertedMissions[2].id,
        clientId: lumiere.id,
        assigneeId: insertedCollabs[0].id,
        title: 'Intégrer les derniers retours UX Atelier Lumière',
        description: 'Ajuster les espacements du formulaire de contact mobile et les textes de confirmation.',
        category: 'Design',
        priority: 'normale',
        status: 'en_revision',
        dueDate: dateOffset(1),
        attachmentLabel: 'Retours_recette_v2.docx',
      },
      {
        workspaceId,
        missionId: null,
        clientId: meridian.id,
        assigneeId: null,
        title: 'Relancer Julien Morel sur le devis DEV-2026-021',
        description: 'Proposer un créneau de 20 minutes pour répondre aux questions de calendrier.',
        category: 'Commercial',
        priority: 'elevee',
        status: 'a_faire',
        dueDate: dateOffset(0),
        attachmentLabel: '',
      },
      {
        workspaceId,
        missionId: insertedMissions[1].id,
        clientId: novatech.id,
        assigneeId: null,
        title: 'Préparer le support du comité mensuel NovaTech',
        description: 'Synthèse des revenus, rétention client et avancement des chantiers prioritaires.',
        category: 'Conseil',
        priority: 'normale',
        status: 'a_faire',
        dueDate: dateOffset(7),
        attachmentLabel: 'KPI_NovaTech_T4.xlsx',
      },
      {
        workspaceId,
        missionId: insertedMissions[0].id,
        clientId: valmont.id,
        assigneeId: null,
        title: 'Rédiger le compte rendu de l’atelier du mardi',
        description: 'Partager les décisions actées dans le portail client.',
        category: 'Suivi',
        priority: 'faible',
        status: 'terminee',
        dueDate: dateOffset(-2),
        attachmentLabel: '',
      },
    ])
    .returning();

  // 7. Time Entries
  await db.insert(timeEntries).values([
    {
      workspaceId,
      missionId: insertedMissions[0].id,
      taskId: insertedTasks[0].id,
      clientId: valmont.id,
      description: 'Ateliers de cadrage commercial & modélisation pipeline',
      date: dateOffset(-5),
      durationMinutes: 240,
      billable: true,
      hourlyRateCents: fcfa(60000),
    },
    {
      workspaceId,
      missionId: insertedMissions[0].id,
      taskId: insertedTasks[1].id,
      clientId: valmont.id,
      description: 'Nettoyage et mapping du fichier client historique',
      date: dateOffset(-3),
      durationMinutes: 195,
      billable: true,
      hourlyRateCents: fcfa(60000),
    },
    {
      workspaceId,
      missionId: insertedMissions[1].id,
      taskId: insertedTasks[4].id,
      clientId: novatech.id,
      description: 'Analyse financière et préparation du comité direction',
      date: dateOffset(-2),
      durationMinutes: 150,
      billable: true,
      hourlyRateCents: fcfa(70000),
    },
    {
      workspaceId,
      missionId: insertedMissions[2].id,
      taskId: insertedTasks[2].id,
      clientId: lumiere.id,
      description: 'Recette fonctionnelle desktop et mobile',
      date: dateOffset(-1),
      durationMinutes: 120,
      billable: true,
      hourlyRateCents: fcfa(55000),
    },
    {
      workspaceId,
      missionId: null,
      taskId: insertedTasks[3].id,
      clientId: meridian.id,
      description: 'Préparation commerciale & chiffrage Groupe Meridian CEMAC',
      date: dateOffset(0),
      durationMinutes: 90,
      billable: false,
      hourlyRateCents: 0,
    },
  ]);

  // 8. Invoices & Payments (FCFA, TVA 19.25 %)
  const inv1 = calc(2820000);
  const inv2 = calc(1140000);
  const inv3 = calc(2100000);
  const inv4 = calc(2500000);
  const inv5 = calc(1140000);
  const inv6 = calc(1400000);

  const insertedInvoices = await db
    .insert(invoices)
    .values([
      {
        workspaceId,
        clientId: valmont.id,
        quoteId: insertedQuotes[0].id,
        missionId: insertedMissions[0].id,
        reference: 'FAC-2026-081',
        type: 'acompte',
        title: 'Acompte 40 % — Transformation CRM Maison Valmont',
        status: 'payee',
        issueDate: monthDate(3, 12),
        dueDate: monthDate(2, 12),
        discountPercent: 0,
        taxRate: tvaRate,
        ...inv1,
        paidCents: inv1.totalCents,
        items: [{ id: 'i1', description: 'Acompte 40 % sur devis DEV-2026-014', quantity: 1, unitPriceCents: fcfa(2820000), billingUnit: 'forfait' }],
        terms: 'Règlement par virement bancaire ou Mobile Money Pro à 30 jours.',
        notes: 'Merci pour votre confiance.',
      },
      {
        workspaceId,
        clientId: novatech.id,
        quoteId: insertedQuotes[1].id,
        missionId: insertedMissions[1].id,
        reference: 'FAC-2026-084',
        type: 'facture',
        title: 'Accompagnement stratégique — Mois 1',
        status: 'payee',
        issueDate: monthDate(2, 24),
        dueDate: monthDate(1, 24),
        discountPercent: 5,
        taxRate: tvaRate,
        ...inv2,
        paidCents: inv2.totalCents,
        items: [{ id: 'i2', description: 'Accompagnement stratégique mensuel', quantity: 1, unitPriceCents: fcfa(1200000), billingUnit: 'mois' }],
        terms: 'Règlement à 30 jours date de facture.',
        notes: '',
      },
      {
        workspaceId,
        clientId: lumiere.id,
        quoteId: null,
        missionId: insertedMissions[2].id,
        reference: 'FAC-2026-088',
        type: 'facture',
        title: 'Tranche intermédiaire — Refonte Atelier Lumière',
        status: 'payee',
        issueDate: monthDate(1, 18),
        dueDate: monthDate(0, 18),
        discountPercent: 0,
        taxRate: tvaRate,
        ...inv3,
        paidCents: inv3.totalCents,
        items: [{ id: 'i3', description: 'Conception UX & Maquettes (60 % du forfait)', quantity: 1, unitPriceCents: fcfa(2100000), billingUnit: 'forfait' }],
        terms: 'Règlement par virement bancaire.',
        notes: '',
      },
      {
        workspaceId,
        clientId: valmont.id,
        quoteId: insertedQuotes[0].id,
        missionId: insertedMissions[0].id,
        reference: 'FAC-2026-091',
        type: 'facture',
        title: 'Tranche intermédiaire — Déploiement CRM Valmont',
        status: 'partiellement_payee',
        issueDate: dateOffset(-12),
        dueDate: dateOffset(18),
        discountPercent: 0,
        taxRate: tvaRate,
        ...inv4,
        paidCents: fcfa(1500000),
        items: [{ id: 'i4', description: 'Paramétrage CRM et migration contacts', quantity: 1, unitPriceCents: fcfa(2500000), billingUnit: 'forfait' }],
        terms: 'Règlement à 30 jours.',
        notes: 'Premier versement reçu, solde attendu à échéance.',
      },
      {
        workspaceId,
        clientId: novatech.id,
        quoteId: insertedQuotes[1].id,
        missionId: insertedMissions[1].id,
        reference: 'FAC-2026-092',
        type: 'facture',
        title: 'Accompagnement stratégique — Mois 2',
        status: 'en_retard',
        issueDate: dateOffset(-38),
        dueDate: dateOffset(-8),
        discountPercent: 5,
        taxRate: tvaRate,
        ...inv5,
        paidCents: 0,
        items: [{ id: 'i5', description: 'Accompagnement stratégique mensuel', quantity: 1, unitPriceCents: fcfa(1200000), billingUnit: 'mois' }],
        terms: 'Règlement à 30 jours date de facture.',
        notes: 'Relance amiable recommandée.',
      },
      {
        workspaceId,
        clientId: lumiere.id,
        quoteId: null,
        missionId: insertedMissions[2].id,
        reference: 'FAC-2026-093',
        type: 'facture',
        title: 'Solde final — Refonte Atelier Lumière',
        status: 'envoyee',
        issueDate: dateOffset(-2),
        dueDate: dateOffset(28),
        discountPercent: 0,
        taxRate: tvaRate,
        ...inv6,
        paidCents: 0,
        items: [{ id: 'i6', description: 'Recette finale et mise en ligne (40 %)', quantity: 1, unitPriceCents: fcfa(1400000), billingUnit: 'forfait' }],
        terms: 'Règlement à 30 jours.',
        notes: '',
      },
    ])
    .returning();

  // 9. Payments
  await db.insert(payments).values([
    {
      workspaceId,
      invoiceId: insertedInvoices[0].id,
      amountCents: inv1.totalCents,
      paymentDate: monthDate(2, 20),
      method: 'virement',
      reference: 'VIR-VAL-081',
      notes: 'Virement reçu sur compte pro.',
    },
    {
      workspaceId,
      invoiceId: insertedInvoices[1].id,
      amountCents: inv2.totalCents,
      paymentDate: monthDate(1, 22),
      method: 'virement',
      reference: 'VIR-NOV-084',
      notes: 'Règlement ponctuel.',
    },
    {
      workspaceId,
      invoiceId: insertedInvoices[2].id,
      amountCents: inv3.totalCents,
      paymentDate: monthDate(0, 12),
      method: 'virement',
      reference: 'VIR-LUM-088',
      notes: '',
    },
    {
      workspaceId,
      invoiceId: insertedInvoices[3].id,
      amountCents: fcfa(1500000),
      paymentDate: dateOffset(-4),
      method: 'virement',
      reference: 'VIR-VAL-091A',
      notes: 'Paiement partiel reçu.',
    },
  ]);

  // 10. Expenses
  await db.insert(expenses).values([
    {
      workspaceId,
      missionId: insertedMissions[0].id,
      category: 'Sous-traitance',
      supplier: 'Camille Laurent Design',
      description: 'Conception maquettes CRM & templates devis',
      amountCents: fcfa(850000),
      expenseDate: monthDate(0, 6),
      paymentMethod: 'Virement',
      isRecurring: false,
      receiptName: 'Facture_CL_2026_11.pdf',
    },
    {
      workspaceId,
      missionId: null,
      category: 'Logiciels et abonnements',
      supplier: 'Google Workspace',
      description: 'Messagerie professionnelle & stockage cloud',
      amountCents: fcfa(12000),
      expenseDate: monthDate(0, 2),
      paymentMethod: 'Carte bancaire',
      isRecurring: true,
      receiptName: 'GWS_Nov2026.pdf',
    },
    {
      workspaceId,
      missionId: null,
      category: 'Logiciels et abonnements',
      supplier: 'Figma Professional',
      description: 'Licence design collaborative',
      amountCents: fcfa(28000),
      expenseDate: monthDate(1, 5),
      paymentMethod: 'Carte bancaire',
      isRecurring: true,
      receiptName: 'Figma_Oct2026.pdf',
    },
    {
      workspaceId,
      missionId: insertedMissions[1].id,
      category: 'Transport',
      supplier: 'Camair-Co',
      description: 'Aller-retour Douala — Yaoundé comité NovaTech',
      amountCents: fcfa(95000),
      expenseDate: monthDate(1, 14),
      paymentMethod: 'Carte bancaire',
      isRecurring: false,
      receiptName: 'Billet_DLA_NSI.pdf',
    },
    {
      workspaceId,
      missionId: null,
      category: 'Matériel informatique',
      supplier: 'Tech Store Akwa',
      description: 'Adaptateur USB-C et disque SSD sauvegarde',
      amountCents: fcfa(185000),
      expenseDate: monthDate(2, 19),
      paymentMethod: 'Carte bancaire',
      isRecurring: false,
      receiptName: 'Recu_Akwa_2026.pdf',
    },
    {
      workspaceId,
      missionId: insertedMissions[2].id,
      category: 'Sous-traitance',
      supplier: 'Thomas Mercier Dev',
      description: 'Support intégration formulaire & optimisation performance',
      amountCents: fcfa(700000),
      expenseDate: monthDate(1, 27),
      paymentMethod: 'Virement',
      isRecurring: false,
      receiptName: 'Facture_TM_042.pdf',
    },
  ]);

  // 11. Contracts
  await db.insert(contracts).values([
    {
      workspaceId,
      clientId: valmont.id,
      missionId: insertedMissions[0].id,
      reference: 'CTR-2026-009',
      title: 'Contrat de prestation — Transformation digitale',
      status: 'actif',
      signedDate: monthDate(2, 10),
      startDate: monthDate(1, 15),
      endDate: dateOffset(18),
      amountCents: fcfa(7050000),
      terms: 'Clause de confidentialité réciproque, cession de droits à complet paiement.',
      fileLabel: 'Contrat_Signe_Valmont_2026.pdf',
    },
    {
      workspaceId,
      clientId: novatech.id,
      missionId: insertedMissions[1].id,
      reference: 'CTR-2026-011',
      title: 'Contrat cadre conseil stratégique',
      status: 'a_renouveler',
      signedDate: monthDate(3, 1),
      startDate: monthDate(2, 1),
      endDate: dateOffset(22),
      amountCents: fcfa(4560000),
      terms: 'Renouvellement tacite sauf dénonciation 15 jours avant échéance.',
      fileLabel: 'Contrat_NovaTech_2026.pdf',
    },
    {
      workspaceId,
      clientId: lumiere.id,
      missionId: insertedMissions[2].id,
      reference: 'CTR-2026-012',
      title: 'Accord de refonte web Atelier Lumière',
      status: 'actif',
      signedDate: monthDate(2, 8),
      startDate: monthDate(2, 10),
      endDate: dateOffset(45),
      amountCents: fcfa(3500000),
      terms: 'Garantie corrective de 60 jours après mise en production.',
      fileLabel: 'Accord_Atelier_Lumiere.pdf',
    },
  ]);

  // 12. Documents
  await db.insert(documents).values([
    {
      workspaceId,
      clientId: valmont.id,
      missionId: insertedMissions[0].id,
      folder: 'Maison Valmont',
      category: 'Rapports',
      name: 'Diagnostic_Commercial_Valmont.pdf',
      fileSizeLabel: '1,4 Mo',
      mimeType: 'application/pdf',
      sharedWithClient: true,
      archived: false,
      contentNote: 'Synthèse complète des entretiens réalisés auprès de l’équipe commerciale à Douala.',
    },
    {
      workspaceId,
      clientId: novatech.id,
      missionId: insertedMissions[1].id,
      folder: 'NovaTech',
      category: 'Livrables',
      name: 'Modele_KPI_Direction_Q4.xlsx',
      fileSizeLabel: '620 Ko',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sharedWithClient: true,
      archived: false,
      contentNote: 'Modèle de suivi MRR, marge nette et prévisions de trésorerie en FCFA.',
    },
    {
      workspaceId,
      clientId: lumiere.id,
      missionId: insertedMissions[2].id,
      folder: 'Atelier Lumière',
      category: 'Cahiers des charges',
      name: 'Cahier_des_charges_Refonte_B2B.pdf',
      fileSizeLabel: '890 Ko',
      mimeType: 'application/pdf',
      sharedWithClient: true,
      archived: false,
      contentNote: 'Périmètre fonctionnel validé avant lancement du développement.',
    },
    {
      workspaceId,
      clientId: null,
      missionId: null,
      folder: 'Administratif',
      category: 'Documents administratifs',
      name: 'Attestation_Non_Redevance_2026.pdf',
      fileSizeLabel: '310 Ko',
      mimeType: 'application/pdf',
      sharedWithClient: false,
      archived: false,
      contentNote: 'Attestation fiscale et NIU en cours de validité (DGI Cameroun).',
    },
  ]);

  // 13. Calendar Events
  await db.insert(calendarEvents).values([
    {
      workspaceId,
      clientId: valmont.id,
      missionId: insertedMissions[0].id,
      title: 'Point hebdomadaire Maison Valmont',
      eventType: 'rendez_vous',
      eventDate: dateOffset(1),
      startTime: '10:00',
      endTime: '11:00',
      description: 'Revue des modèles de devis automatisés et validation planning formation.',
    },
    {
      workspaceId,
      clientId: meridian.id,
      missionId: null,
      title: 'Soutenance proposition Groupe Meridian',
      eventType: 'rendez_vous',
      eventDate: dateOffset(3),
      startTime: '14:30',
      endTime: '15:30',
      description: 'Présentation du devis DEV-2026-021 devant la direction générale à Yaoundé.',
    },
    {
      workspaceId,
      clientId: lumiere.id,
      missionId: insertedMissions[2].id,
      title: 'Livraison finale Atelier Lumière',
      eventType: 'livraison',
      eventDate: dateOffset(5),
      startTime: '16:00',
      endTime: '17:00',
      description: 'Mise en production et remise du guide administrateur.',
    },
    {
      workspaceId,
      clientId: novatech.id,
      missionId: insertedMissions[1].id,
      title: 'Échéance renouvellement contrat NovaTech',
      eventType: 'echeance',
      eventDate: dateOffset(22),
      startTime: '09:00',
      endTime: '09:30',
      description: 'Confirmer les objectifs et conditions du trimestre suivant.',
    },
  ]);

  // 14. Client Portal Messages
  await db.insert(clientMessages).values([
    {
      workspaceId,
      clientId: valmont.id,
      missionId: insertedMissions[0].id,
      authorType: 'owner',
      authorName: ownerName || 'Consultant',
      message: 'Bonjour Claire, le rapport de diagnostic commercial et le schéma du pipeline sont disponibles dans vos documents partagés.',
    },
    {
      workspaceId,
      clientId: valmont.id,
      missionId: insertedMissions[0].id,
      authorType: 'client',
      authorName: 'Claire Valmont',
      message: 'Merci beaucoup ! Tout est très clair. Nous validons la structure du pipeline pour la mise en place des automatisations.',
    },
  ]);

  // 15. Notifications
  await db.insert(notifications).values([
    {
      workspaceId,
      title: 'Facture FAC-2026-092 en retard',
      description: 'NovaTech Solutions — 1 359 450 FCFA TTC échue depuis 8 jours.',
      category: 'facture',
      isRead: false,
    },
    {
      workspaceId,
      title: 'Contrat CTR-2026-011 à renouveler',
      description: 'Le contrat cadre NovaTech arrive à échéance dans 22 jours.',
      category: 'contrat',
      isRead: false,
    },
    {
      workspaceId,
      title: 'Devis DEV-2026-021 en attente',
      description: 'Groupe Meridian CEMAC — 6 439 500 FCFA TTC en cours d’examen.',
      category: 'devis',
      isRead: false,
    },
  ]);

  // 16. Activity Logs
  await db.insert(activityLogs).values([
    {
      workspaceId,
      action: 'Paiement partiel enregistré',
      entityType: 'facture',
      entityLabel: 'FAC-2026-091 (1 500 000 FCFA)',
    },
    {
      workspaceId,
      action: 'Devis envoyé au client',
      entityType: 'devis',
      entityLabel: 'DEV-2026-022 — Studio Kora',
    },
    {
      workspaceId,
      action: 'Livrable partagé sur le portail',
      entityType: 'mission',
      entityLabel: 'Architecture CRM — Maison Valmont',
    },
  ]);
}
