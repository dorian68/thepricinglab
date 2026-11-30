# Quantitative Instruments · livraison de développement

30 novembre 2026. La référence avant intervention est le commit `7792489` et le tag `tpl-interview-dock-card-2026-11-30`.

## Architecture produit

Le catalogue présente douze instruments sur six domaines. La recherche combine nom, question, périmètre et domaine. Un instrument peut répondre à plusieurs besoins en gardant une route unique. Les filtres Explorer, Simulator et Full Lab correspondent aux formats affichés. Les neuf routes historiques conservent leurs niveaux d’accès. Les trois nouveaux laboratoires utilisent le droit Starter, dans la continuité de Payoff et Monte Carlo.

Le Widget traite un calcul dans son contexte, l’Explorer met en relation hypothèses et résultats, et le Full Lab porte conventions, diagnostic, preuves et historique lorsqu’ils existent. Black–Scholes et le widget d’options consomment le même moteur. Le simulateur réutilise la trajectoire Monte Carlo et la valorisation Black–Scholes. Le book réutilise les jambes et les sensibilités signées de Payoff. [Inventaire et roadmap P1/P2](QUANTITATIVE_INSTRUMENTS_ROADMAP.md)

## Design par lot

| Écran | Manipulation et lecture |
|---|---|
| Instrument Gallery | Ouverture sur une courbe d’option, sommaire de domaines, lignes de ressources et signatures financières illustratives. |
| Black–Scholes | Courbe de prix ou de sensibilité, point courant, référence facultative et saisie précise à côté des sliders. |
| Monte Carlo | Trajectoires, distribution terminale et estimation reliées au même run, avec distinction P/Q. |
| Surface de volatilité | Maillage orientable, observations en relief, coupe par échéance et vue 2D. La requête interpolée reste distincte des observations. |
| Delta Hedging | Deux tracés synchronisés pour spot et Delta net. Comparaison des calendriers sur une trajectoire commune, avec comptant, coûts et règlement à l’échéance. |
| Payoff, CRR et obligations | Profil agrégé et jambes. Arbre et audit par nœud. Chronologie et scénarios sur les flux obligataires réellement calculés. |
| Volatilité réalisée, Calibration et Yield Curve | Chandeliers reliés aux estimations. Observations, fit et résidus dans l’unité de l’objectif. Nœuds de courbe reliés aux cotations et au repricing. |
| Attribution et Portfolio Greeks | Waterfall des contributions avec résidu explicite. Expositions signées, montant brut, contribution par position et scénario exact. |
| Workbench | Panneau repliable à côté de la copie. Clavier pour les expressions, historique local à l’outil, formules KaTeX et renvois vers les laboratoires sous leur contrôle d’accès normal. |

Sur écran étroit, les laboratoires disposent les commandes au-dessus ou à proximité du résultat. Les nouvelles vues Risk & Hedging proposent un lien vers le résultat après exécution. Le cours Greeks présente un widget Gamma à l’endroit de la démonstration concernée. Les lectures, exercices et entretiens conservent leur état de travail propre.

## Engineering

- Catalogue, routage et contextes pédagogiques dans `ClaudeFrontend.jsx`, `InstrumentGallery.jsx`, `ExerciseDeskWorkbench.jsx` et `GammaCourseExplorer.jsx`.
- Explorers historiques dans `src/components/tools`. Le moteur et les contrats de calcul de ces neuf outils ont été réutilisés.
- Trois nouvelles vues P0 dans `RiskInstruments.jsx` et `PortfolioGreeks.jsx`. Ledger et attribution dans `src/lib/riskInstruments.mjs`, avec exécution CLI de contrôle par `node scripts/smoke_risk_instruments.mjs`.
- Scientific Calculator et Formula Library dans `ScientificCalculator.jsx`, `DeskFormulaLibrary.jsx` et `InterviewDeskTools.jsx`. Le parseur `scientificExpression.mjs` accepte une grammaire mathématique bornée. KaTeX et React sont des dépendances déjà présentes.
- Le contrôle Calibration suit les valeurs de l’objectif actif, y compris les résidus. Payoff ignore la résolution asynchrone d’un calcul dont les hypothèses ont changé.

## Validation locale

| Statut | Périmètre |
|---|---|
| **PASS** | Neuf suites navigateur dédiées aux outils historiques, sur bundle prévisualisé. Elles couvrent selon l’instrument les droits, imports, calculs, workers, résultats périmés, exports, historique et mobile. |
| **PASS** | Tests déterministes des parcours risque. Calendriers sur la même trajectoire, financement des frais, règlement terminal, compensation long/short, exact = approximation + résidu et expressions bornées. |
| **PASS** | Recettes P0 du catalogue, de Delta Hedging, de l’attribution et du portefeuille. Captures Chromium aux cinq tailles demandées. Les nouvelles routes sont apparues dans ce lot. |
| **PASS** | 46 contrôles Interview Lab. 23 contrôles du générateur d’exercices sur l’environnement local. Navigation clavier, KaTeX, maintien des brouillons et persistance de la calculatrice lors d’un changement d’outil testés sur des parcours ciblés. |
| **PASS** | Contrôle indépendant du module Gamma. Le moteur donne 0,1018 à 14 jours et 0,3811 à 1 jour pour les hypothèses du cours. |
| **PASS** | Lint, typecheck, build et budget JavaScript de 500 kB par chunk. L’assertion du catalogue sur le niveau Free échouait dans l’état initial. Le badge explicite rétablit le contrôle. Le smoke Canvas valide le changement de hero au retour sur l’accueil et la stabilité pendant chaque visite. |
| **PASS au recontrôle** | Test mobile contraint exécuté séquentiellement avant/après. FCP 2,32 s → 2,20 s, LCP 3,81 s → 3,37 s, CLS 0,017 sur les deux versions. La première mesure de la nouvelle version, exécutée pendant d’autres recettes, dépassait les budgets FCP et LCP à 2,54 s et 4,50 s. Ces mesures locales varient avec la charge. |
| **PASS** | Revue utilisateur indépendante sur les cinq pilotes, Attribution et Portfolio. Le premier écran mobile reste orienté saisie pour Monte Carlo et Surface. Le raccourci vers le résultat après exécution est vérifié au clavier. |
| **NOT TESTED** | Génération distante avec un fournisseur LLM, opérations commerciales et exécution sur le site public. Les vérifications navigateur ont utilisé des rôles et données isolés. |

La couverture teste un call ou put européen sur un sous-jacent sans dividende et une trajectoire hypothétique. Elle expose explicitement le financement continu, les coûts proportionnels, les parts fractionnaires et le règlement en espèces. Le portefeuille traite un book homogène en USD, avec maturité et multiplicateur communs. La revalorisation d’attribution et les sensibilités locales sont présentées avec leurs unités. P1 et P2 sont documentées dans la roadmap.

Les captures et résultats sont disponibles dans le dossier `reports` du workspace. Le catalogue et les neuf laboratoires historiques sont documentés avant et après aux cinq formats. Delta Hedging, Attribution et Portfolio disposent de captures après implémentation.
