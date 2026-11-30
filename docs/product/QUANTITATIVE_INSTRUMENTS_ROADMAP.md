# Quantitative Instruments — inventaire, architecture et roadmap

Date du cadrage initial, 30 novembre 2026. L’inventaire distingue la baseline de neuf outils, leurs capacités et les extensions P1/P2. Les verdicts et résultats après implémentation figurent dans le [bilan de livraison](QUANTITATIVE_INSTRUMENTS_DELIVERY.md).

## 1. Statuts et périmètre de la preuve

- **PASS** : point précisément vérifié, avec sa portée indiquée.
- **FAIL** : comportement effectivement testé et incorrect.
- **PARTIAL** : capacité partielle ou extension en cours, sans parcours complet validé.
- **NOT TESTED** : comportement non exécuté dans cet audit. Un badge « validated engine » n'est pas une nouvelle preuve de test.

L'audit a lu le routeur, les neuf composants actifs, leurs moteurs, les Workers, les intégrations pédagogiques, les notebooks et les adaptateurs backend. Une preuve numérique Node en lecture seule a été exécutée pour BSM et l'agrégation Payoff. Aucun fichier d'application, compte ou état métier n'a été modifié par l'auteur ; seul ce document est écrit.

Le working tree contient les changements parallèles du lot. `HEAD` lu pendant l'audit : `7792489`. Les modules récemment apparus sont décrits comme travail du lot en cours, jamais réattribués à la baseline.

## 2. Décision produit

**Learn. Experiment. Demonstrate.** Les instruments doivent rendre une relation financière manipulable, avec quatre fonctions : Calculate, Explore, Experiment, Explain. La refonte doit conserver les moteurs, leurs conventions et les preuves, tout en cessant de présenter chaque capacité comme un formulaire entouré de cartes.

Le cœur réutilisable est déjà important : neuf moteurs, pricing et Greeks signés, IV, géométrie des payoffs, trajectoires seedées, statistiques, données OHLC, calibration, CRR, obligations et bootstrap. Le besoin principal est leur exposition dans plusieurs formats. Les trois P0 nécessitent des contrats de workflow supplémentaires ; ils ne justifient pas de réécrire les pricers.

## 3. Inventaire des neuf routes de la baseline

Les chemins publics sont conservés. Le mapping actif est dans `ToolDetailPage` de [ClaudeFrontend.jsx](../../src/claude/ClaudeFrontend.jsx). Les métadonnées `TOOLS` et `GatedTool` fournissent les niveaux d'accès.

| Route / accès | Composant actif et moteur | Capacités déjà codées | Frontière à respecter |
|---|---|---|---|
| `/tools/bs-pricer` · Free | [BlackScholesLab](../../src/components/tools/BlackScholesLab.tsx), [blackScholes.mjs](../../src/lib/blackScholes.mjs), Worker BSM | Call/put européens, carry continu, prix/IV, cinq Greeks, positions signées/multiplicateur, scénarios exacts, sensibilités, parité, exports JSON/CSV et historique local | BSM européen, ACT/365F, volatilité constante ; prix théorique, pas une cotation exécutable. IV strictement bornée. |
| `/tools/payoff` · Starter | [PayoffStrategyLab](../../src/components/tools/PayoffStrategyLab.tsx), [payoffStrategy.mjs](../../src/lib/payoffStrategy.mjs) | Jambes call/put long/short, primes modèle/manuelles, P&L terminal prime incluse, contributions, break-even, bornes/tails, cinq Greeks agrégés, JSON et deux CSV | Un seul spot, une volatilité, une maturité, une devise et un multiplicateur communs. Pas un portefeuille multi-actifs ni un moteur path-dependent. |
| `/tools/mc` · Starter | [MonteCarloLab](../../src/components/tools/MonteCarloLab.tsx), [monteCarlo.mjs](../../src/lib/monteCarlo.mjs), Worker MC | GBM seedé ; pricing Q européen/Asian arithmétique, antithétique/control variate selon contrat, SE/IC/convergence ; risque P, P&L/pertes, VaR/ES, histogrammes, trajectoires, exports/historique | P et Q restent distincts. Mode risque sur exposition linéaire au sous-jacent, pas une VaR générique de book d'options. Pas de sauts ni de smile. |
| `/tools/iv-calc` · Starter | [RealizedVolatilityLab](../../src/components/tools/RealizedVolatilityLab.tsx), [realizedVolatility.mjs](../../src/lib/realizedVolatility.mjs) | CSV OHLC daté, qualité/provenance, close-to-close, Parkinson, Garman–Klass, Rogers–Satchell, Yang–Zhang ; fenêtres, annualisation, comparaisons, exports | Malgré le slug historique, c'est de la **réalisée**, pas l'inversion d'IV. Les données pédagogiques ne deviennent pas des observations de marché. |
| `/tools/calib` · Student | [ModelCalibration](../../src/components/tools/ModelCalibration.tsx), [modelCalibration.mjs](../../src/lib/modelCalibration.mjs), Worker calibration | Black-76, SABR Hagan lognormal, Heston Fourier ; observations CSV/fixture, objectifs prix/vol, bornes, ajustement/résidus, historique et exports | Calibration d'un snapshot borné. Aucun film réel de l'optimiseur ne doit être inventé à partir du seul résultat final. Heston calibré n'est pas une simulation Heston déjà disponible. |
| `/tools/binomial` · Student | [BinomialLab](../../src/components/tools/BinomialLab.tsx), [binomial.mjs](../../src/lib/binomial.mjs), Worker CRR | Europe/américain, pricing, probabilité risque-neutre, convergence, Greeks, frontière d'exercice, audit de nœuds, exports | CRR et limites de pas ; pas de pricing arbitraire d'exotiques. L'Explorer doit montrer les vrais nœuds/audits, pas un arbre indépendant. |
| `/tools/volsurface` · Student | [VolSurfaceLab](../../src/components/tools/VolSurfaceLab.tsx), [volSurface.mjs](../../src/lib/volSurface.mjs), Worker surface | Grille rectangulaire datée, variance totale, interpolation dans la grille, smiles, point sélectionné, diagnostics discrets verticaux/butterfly/calendaires, exports | Aucune réparation/smoothing silencieux ni extrapolation. Un PASS discret ne prouve pas l'absence globale d'arbitrage. La 3D est surtout un travail de visualisation des données déjà calculées. |
| `/tools/bond` · Starter | [BondLab](../../src/components/tools/BondLab.tsx), [bond.mjs](../../src/lib/bond.mjs), Worker bond | Échéancier coupon fixe, clean/dirty, accrued, inversion YTM, duration/convexité/DV01, chocs exacts et CSV cash-flows/scénarios | ACT/ACT ICMA ou 30E/360, conventions explicites. Pas de calendrier de marché complet, risque de crédit ou liquidité implicite. |
| `/tools/curve` · Starter | [YieldCurveBuilder](../../src/components/tools/YieldCurveBuilder.tsx), [yieldCurve.mjs](../../src/lib/yieldCurve.mjs) | Dépôts, FRAs, futures avec ajustement explicite, swaps réguliers ; DF/log-DF, taux zéro/forwards, interpolation, repricing et exports | **Year fractions fournies**, pas un moteur de dates/calendriers. Mono-courbe, pas de stubs implicites, extrapolation ni séparation OIS/projection. Ne pas reprendre une métadonnée commerciale plus large que ce contrat. |

**Statut de l'inventaire route/composant/moteur : PASS sur lecture du code.** Les régressions UI, Workers, exports et tous les benchmarks n'ont pas été réexécutés par cet audit : **NOT TESTED dans ce lot**. Les versions et schémas sont présents dans les modules, et doivent rester dans les preuves du Full Lab.

### Backend et CLI déjà disponibles

[canonical_tools.py](../../../../Tools/pricinglibrary_rag_backend/pricinglibrary_rag/canonical_tools.py) expose les neuf IDs et formats, avec les mêmes plans. Huit adaptateurs utilisent les modules Python canoniques ; la calibration utilise le module JS via Node et déclare son indisponibilité si Node manque. Ce n'est pas la même chose qu'une simple déclaration de capacité dans `ToolRegistry`.

Les commandes `tools list`, `tools example`, `tools run --format` existent dans [learner_cli.py](../../../../Tools/pricinglibrary_rag_backend/pricinglibrary_rag/learner_cli.py). Leur authentification et leurs effets restent ceux du CLI existant. Leur présence est vérifiée par lecture ; aucun `run` distant n'est exécuté pour cet inventaire.

## 4. Autres capacités réellement présentes

### Trading Lab

`/lab` et ses sous-routes sont Student ; `/lab/backtest` ajoute le gate Pro. Les cinq espaces sont `exercises`, `backtest`, `scenarios`, `strategies`, `performance`.

- **Trading Exercises** pointe vers six vrais exercices canoniques : `delta-hedge`, `options-book-greeks`, `swap-dv01`, `smile-fit`, `mc-asian`, `curve-boot`. Ce sont des points d'intégration existants, pas six nouveaux moteurs.
- **Backtest** appelle le bridge `/strategy/instruments`, `/strategy/backtest`, `/strategy/walkforward`. Son moteur et ses données externes ne sont pas déclarés opérationnels par simple lecture du frontend : exécution actuelle **NOT TESTED**.
- **Scenarios/Simulation comparison** affichent des scénarios synthétiques et distributions pédagogiques, avec seed, hypothèses et avertissements. Ils ne constituent pas une preuve d'alpha historique, de hedge dynamique ou de portefeuille autofinancé.
- **Strategies** ouvre le Payoff Lab avec des presets existants.

La méthode de recherche demeure distincte : [QUANT_PIPELINE_METHODOLOGY.md](../../../../docs/QUANT_PIPELINE_METHODOLOGY.md) exige données, coûts, validation et séparation hors échantillon. Une amélioration visuelle n'inverse pas ses verdicts de recherche.

### Notebooks

[NotebookWorkspace](../../src/claude/NotebookWorkspace.jsx) dispose de deux exemples originaux enregistrés dans [notebookExamples.json](../../src/data/notebookExamples.json) :

1. `black-scholes-intro` : call BSM et scénarios spot.
2. `barrier-down-out` : closed form et Monte Carlo d'une barrière GBM, avec périmètre/monitoring bornés.

Le runtime Python est un Worker Pyodide annulable. Brouillons locaux par compte/exemple, téléchargements `.py` et `.ipynb` réels ; pas de cloud saving/sharing annoncé. Aucun de ces deux notebooks n'est un simulateur de hedge dynamique complet. Une référence Python exportable peut servir d'oracle pédagogique ; elle n'autorise pas l'exécution serveur de code arbitraire d'apprenant.

### Greeks, couverture et attribution déjà disséminés

- `analyzePayoffStrategy` agrège déjà les cinq Greeks signés et les contributions par jambe dans son domaine homogène.
- Le bloc de cours **actif** `UIGreeksScenario` est sélectionné par `greeks_scenario` dans le lecteur : Taylor Delta/Gamma/Vega/Theta, chocs spot/vol, unités opérationnelles et total local. Le backend `CalculationEngine._options_book_pack` produit aussi cette approximation.
- `HedgingContent` est une autre définition locale, mais la recherche ne trouve aucun appel : sa seule présence ne prouve pas un parcours actif.
- L'exercice `delta-hedge` et son [practice reference](../../src/data/practiceReferences.json) utilisent deux deltas fournis et calculent les actions de couverture/rééquilibrage. Ils ne font pas évoluer une option, un cash account et ses coûts dans le temps.
- Le desk backend possède des positions/revalorisations et des agrégats DV01/CS01 bornés. Ce paper book ou ses descriptors `ToolRegistry` ne prouvent pas un agrégateur général de Greeks comparable au produit demandé.

## 5. P0 : exposer, enrichir ou créer ?

### 5.1 Preuve exécutée de réemploi — PASS borné

Un calcul Node en lecture seule a invoqué `blackScholesOption` et `analyzePayoffStrategy` :

- Call S=K=100, T=1, r=5 %, q=0, sigma=20 % : prix 10.4505754154.
- Deux calls, multiplicateur 100 : Delta 127.3661172014, Gamma 3.7524034692, Vega 75.0480693834, Theta -3.5145356868, Rho 106.4649663705.
- Chacun est exactement égal au Greek unitaire BSM ×200 sur ce cas.
- Les mêmes jambes long et short annulent les cinq Greeks, la valeur et le P&L terminal.

Cette preuve confirme une primitive d'agrégation réutilisable. Elle ne valide ni tous les cas limites ni un nouveau Portfolio Lab.

### 5.2 Delta Hedging Simulator — nouveau workflow comptable, pricers existants

**Baseline : PARTIAL.** Le prix/delta BSM, les trajectoires GBM et une référence de couverture à deux instants existent. Le simulateur demandé requiert un ledger nouveau : positions option/stock, cash, financement, coûts, décisions manuelles et règlement terminal.

Périmètre conservateur : option européenne mono-sous-jacent, une devise, multiplicateur et long/short explicites ; cash settlement pédagogique. Supporter q=0 d'abord est acceptable si q non nul est rejeté clairement. Accepter un dividende exige de modéliser ses flux dans le compte de couverture.

Contrats à fixer : capital/cash initial, sens de la réplication, date de financement, coût proportionnel/fixe si proposé, liquidation de stock et payoff final. Une étape doit expliquer `cash_after = cash_before_financed - trade × spot - costs`. Le P&L et l'erreur de réplication doivent être définis selon ces conditions, pas confondus.

**Comparaison indispensable : une trajectoire fine commune**, puis plusieurs calendriers de rééquilibrage. Changer les pas du RNG avec la même seed ne garantit pas la même trajectoire. Comparer unhedged/daily/frequent sur des chemins différents fausserait l'expérience.

Réemploi : BSM pour les marks et deltas ; MC pour une trajectoire seedée ou contrat de chemin explicite. Nouveau nécessaire : orchestration/ledger, contrôles de conservation, scénarios initiaux/terminaux et exports de décisions. Tests : pas de choc, position inverse, coûts croissants à trades identiques, terminal, fréquence commune, reproductibilité, règles manuelles, refus d'entrées invalides.

### 5.3 P&L Attribution Lab — approximation existante à enrichir

**Baseline : PARTIAL, pas une création à partir de zéro.** Réutiliser le Taylor du bloc actif et les Greeks BSM, puis ajouter : valeur initiale, revalorisation exacte après chocs combinés, contribution Rho, somme approximative et résidu `exact - approximation`.

Unités : dS en monnaie de spot ; Vega et Rho canoniques par **point de pourcentage**, Theta par jour calendaire. Les valeurs de cours en EUR par 1 % spot / (1 %)² demandent une conversion explicite avant d'être mélangées aux dérivées BSM. Le choc temporel réduit T avec les limites d'échéance du moteur.

Le résidu doit rester visible : vanna/volga, termes croisés et non-linéarités non incluses ne deviennent pas artificiellement zéro. La variation de prix d'une option ne doit pas être présentée comme le P&L financé d'un hedge. Nouveau nécessaire : contrat d'attribution et présentation waterfall ; pas un autre pricer européen.

### 5.4 Portfolio Greeks & Risk Aggregator — agrégation existante, domaine à élargir

**Baseline : PARTIAL.** Payoff couvre déjà le book multi-jambes homogène. Le premier enrichissement peut montrer contributions brutes/nettes, concentration par jambe et scénario, sans nouveau moteur de pricing.

Un book avec maturités/volatilités par position demande un orchestrateur par jambe autour de BSM et un contrat de positions. Un portefeuille multi-sous-jacent doit conserver les buckets : des deltas en actions différentes ne s'additionnent pas naïvement. Les valeurs et Greeks monétaires de devises différentes ne se totalisent pas sans conversion FX explicite, datée et sourcée. Un « P&L pour +1 % parallèle » est un scénario défini, pas un delta global sans unité.

Nouveau nécessaire : identifiants de positions, compatibilité des unités, groupements, règles de conversion éventuelles, contrôles de concentration et provenance. Ne pas appeler ce périmètre un gestionnaire complet multi-asset/margin/liquidité.

### 5.5 Travail apparu pendant ce lot — PARTIAL, distinct de la baseline

[risque en cours](../../src/lib/riskInstruments.mjs) contient désormais `attributeOptionPnl`, `simulateHedgePath`, `hedgeLedger`, construits autour de BSM et MC. Le ledger observé refuse les dividendes non nuls et utilise une grille de quatre pas par jour. Ces choix correspondent à un MVP borné ; leur justesse complète, le parcours et la publication du catalogue sont **NOT TESTED par cet audit**.

[InstrumentGallery](../../src/claude/InstrumentGallery.jsx) et son CSS sont également apparus. L'existence d'entrées pour les trois P0 n'établit pas à elle seule une route active et validée. La recette indépendante après gel décidera des statuts. Ne pas redévelopper en parallèle une deuxième version de ces modules.

## 6. Widget / Explorer / Full Lab

Même entrée normalisée, même moteur, mêmes conventions et résultats ; trois compositions, pas trois implémentations mathématiques.

| Format | Rôle | Réemploi / frontière |
|---|---|---|
| Widget | Une opération dans le contexte pédagogique | Paramètres essentiels, précision numérique, résultat et limite ; état séparé de la réponse ; lien vers Full Lab ; mêmes droits. |
| Explorer | Manipuler le phénomène | Courbe/chemin/distribution/surface centrale, comparaison cohérente, saisie précise en plus du slider ; résultats courants clairement distingués des anciens. |
| Full Lab | Analyse reproductible | Tous les paramètres, diagnostics, conventions, run IDs, version, seed, provenance, historique et exports existants. |

Les fonctions synchrones rapides peuvent soutenir l'exploration ; les analyses coûteuses conservent Worker, annulation et commande d'exécution. Ne pas lancer des milliers de simulations sur chaque pixel de slider. Une surface 3D peut être un rendu projeté des vrais nœuds/interpolations, avec alternative 2D ; aucun lissage esthétique silencieux.

Il existe déjà des contrats JS/Python et des Workers. Adapter les composants en place est préférable à déplacer massivement les fichiers. L'égalité widget/lab se vérifie avec les tolérances du contrat ; une formule réécrite à la main ne devient pas canonique par son apparence.

### Registre et taxonomie

Partir des neuf IDs et niveaux existants ; ajouter métadonnées de domaine, question pédagogique, formats réellement disponibles, visualisation, moteur/version, contrôles et liens de contexte. Une route canonique par instrument, plusieurs domaines possibles.

Domaines cibles : Derivatives ; Volatility ; Risk & Hedging ; Rates & Fixed Income ; Quantitative Methods ; Portfolio Analytics. Une famille ou un format non livré ne doit pas devenir un lien opérationnel fictif. Le statut de roadmap doit rester distinct du filtre des instruments utilisables.

Ne pas renommer `/tools/iv-calc` pour une question marketing : présenter correctement « Realized Volatility ». L'IV existante est une capacité du BSM, sans créer une fausse route autonome.

## 7. Intégrations concrètes

- **Catalogue** : les données de `TOOLS`, `ToolDetailPage` et `GatedTool` doivent rester cohérentes. Les nouveaux formats ne créent pas un second système d'autorisation.
- **Cours** : `courseToolCta`, `relatedExerciseIds` de `practiceEngine.js` et `courseGeneratorLink` fournissent déjà des points d'entrée. L'Explorer accompagne un concept ; il ne remplace ni la progression ni le contenu accepté.
- **Exercices** : les IDs de Trading Exercises et les quatorze références originales servent de tickets réutilisables. Le widget ne remplit pas les réponses, ne révèle pas la correction et ne synchronise pas silencieusement les hypothèses du cas. Un transfert explicite éventuel dépend des règles de l'exercice.
- **Interview** : `InterviewDeskTools` partage déjà BSM et des calculs rates/risk bornés. Garder les états outil/réponse séparés et la différence assistance/autoévaluation. Un widget payant n'est pas rendu gratuit par son insertion.
- **Notebooks** : conserver les deux exemples originaux, leur code édité et leurs exports. Un lien `lab` doit pointer vers un exemple réellement enregistré. Ajouter de futurs notebooks avec ticket, hypothèses, seed, oracle et limites ; pas une image de résultat.
- **Métadonnées à revoir** : le lien actuel Binomial → `barrier-knock-in` est un exercice existant, mais il n'établit pas un support de barrière par CRR. Ne pas recommander un moteur vanilla comme solveur de cette dépendance au chemin. Créer plus tard un vrai exercice CRR/américain, ou étiqueter honnêtement un benchmark européen existant.

Scientific Calculator : les opérations bornées et N/phi existent. La saisie d'expressions avec parenthèses requiert un parseur/AST mathématique sûr si elle est ajoutée ; aucun `eval` de code utilisateur. Formula Library : réutiliser le rendu mathématique du site et organiser expression, variables, unités, hypothèses et domaine ; ne pas présenter une simple liste de `pre` comme une recherche de formules déjà livrée.

## 8. Roadmap P1 / P2, sans promesse de disponibilité

| Priorité / instrument | Socle existant | Extension ou moteur restant | Statut initial |
|---|---|---|---|
| P1 · Interest Rate Swap Pricer | Bootstrap mono-courbe et schedules réguliers ; `trusted_analytics.swap_analysis` flat-curve payer/receiver PV/DV01 | Contrat de swap lié à la courbe, cash-flows et chocs/repricing. Le prototype flat continu n'est pas un moteur OIS/projection multi-courbe. | PARTIAL |
| P1 · VaR & ES Explorer | MC mode P, quantiles et queue de pertes ; cas VaR normal à deux facteurs | Vue queue/horizon/confidence ; portefeuille optionnel/historique nécessite ses propres données et revalorisations. Garder la convention actuelle loss=-P&L, VaR/ES floor zéro. | PARTIAL |
| P1 · Probability & Distribution Explorer | N/phi ; histogrammes et moments GBM/MC | Explorer normal/lognormal d'abord ; quantiles/distributions supplémentaires à définir et tester. | PARTIAL |
| P1 · Forward & Put-Call Parity | Parité BSM déjà calculée, carry continu | Exposition pédagogique des deux côtés et des cash-flows. Ne pas inventer une route ou un forward multi-courbe inexistant. | PARTIAL |
| P2 · Exotic Option Lab | Asian MC ; notebook barrière borné ; backend barrière/autocall limité | Contrats de monitoring, rebates, dividendes, settlement et benchmarks par produit ; nouveaux payoffs/processus isolés selon besoin. | PARTIAL |
| P2 · CDS Pricing Lab | `trusted_analytics.cds_analysis` flat hazard / prime continue ; pack CS01/carry | Courbe de survie calibrée, accrual-on-default/calendriers et conventions si promis. Pas un pricer industriel implicite. | PARTIAL |
| P2 · Structured Products Builder | Payoff terminal vanilla ; démonstrations path-dependent/autocall et backend borné | Term sheet typée, états/events, cash-flows et choix du moteur par produit. Un payoff déterministe n'est pas une valorisation structurée. | PARTIAL |
| P2 · Portfolio Optimization Lab | Pas d'optimiseur utilisateur dédié trouvé dans les neuf routes | Données/covariances, contraintes, solveur, coûts et contrôles hors échantillon. Les outils de recherche externes ne prouvent pas cette interface. | NOT TESTED / à construire |
| P2 · Stochastic Process Explorer | GBM seedé de MC | Brownien et OU avec lois de transition/moments/limites testés ; réutiliser RNG/grilles plutôt que recopier des simulateurs. | PARTIAL |

Les fonctions backend citées ont été inspectées, pas exécutées dans cet audit. Swap et CDS ont des limites explicites dans [trusted_analytics.py](../../../../Tools/pricinglibrary_rag_backend/pricinglibrary_rag/trusted_analytics.py). Les noms déclarés dans [tool_registry.py](../../../../Tools/pricinglibrary_rag_backend/pricinglibrary_rag/tool_registry.py) ne sont pas une preuve supplémentaire de ces moteurs.

## 9. Cinq pilotes : cinq objets, cinq compositions

| Pilote | Objet focal / interaction | Base à conserver |
|---|---|---|
| Gallery | Découverte par question/domaine, signatures distinctes, recherche compacte | Routes, accès et disponibilité réels ; illustrations nommées comme telles. |
| BSM | Géométrie prix/Greek, point courant, spot/vol/temps précis | Modes IV/prix, scénarios exacts, parité, diagnostics, historique/exports. |
| MC | Chemins → distribution → estimation et incertitude du même run | Seed, mesure P/Q, méthodes, SE/IC, convergence et exports. |
| Surface | Maillage de vrais points, coupes, sélection et alternative 2D | Variance totale, interpolation bornée et diagnostics discrets. |
| Delta Hedge | Trajectoire commune, décisions, net delta et cash | Ledger signé, coûts/financement/terminal, reproductibilité et limites du MVP. |

Ce tableau est un objectif de recette artistique, pas cinq PASS. Navbar, homepage/heroes, auth, abonnements, cours, corrections, Agent Room et historiques restent hors refonte générale.

## 10. Validation et livraison de chaque lot

### Preuves déjà faites par cet audit

| Contrôle | Statut |
|---|---|
| Inventaire des neuf routes, composants, moteurs et plans par lecture | PASS |
| Réemploi numérique BSM/Payoff : cinq Greeks ×200 et annulation long/short sur le ticket décrit | PASS |
| Fonctions backend supplémentaires / blocs pédagogiques identifiés | PASS de lecture seulement |
| Régressions complètes des neuf instruments et nouveaux P0 | NOT TESTED ici |
| Qualité artistique et parcours des nouveaux pilotes après modifications | NOT TESTED avant signal de gel |

### Matrice visuelle obligatoire avant/après

| Pilote | 1920×1080 | 1440×900 | 1280×720 | 768×1024 | 390×844 |
|---|---|---|---|---|---|
| Gallery | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| BSM | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| MC | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Surface | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Delta Hedge | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

Cette matrice est celle du rôle Business au moment de l'inventaire. Les preuves techniques d'autres agents pourront être liées avec leur portée et leur build ; elles ne sont pas inventées ici.

Commandes déjà présentes dans `package.json`, à employer par l'agent technique selon le changement : `smoke:black-scholes`, `smoke:payoff`, `smoke:mc`, `smoke:realized-vol`, `smoke:calibration`, `smoke:binomial`, `smoke:bond`, `smoke:curve`, `smoke:vol-surface`, avec leurs variantes cross-engine/worker/backend disponibles. Ne pas les marquer exécutées dans ce document si seul leur code a été lu.

Critères de sortie : résultats avant/après à hypothèses identiques ; validations/erreurs ; P/Q et unités ; diagnostics ; historique/exports ; droits réels et parcours pédagogique ; widgets égaux au Full Lab ; mobile/clavier/contraste ; état obsolète et annulation ; verdict artistique indépendant. Pour tout nouveau moteur : définition, hypothèses, cas limites, benchmarks, tests déterministes et d'erreur, contrôles comptables.

La livraison de lot doit lier : taxonomie/capacités, fichiers modifiés et réemplois, captures/compositions, tests réellement exécutés, limites et statuts PASS / FAIL / PARTIAL / NOT TESTED. Aucun déploiement automatique.

## 11. Sources locales et usage des preuves

Sources de vérité consultées : modules et composants liés ci-dessus ; [practiceEngine.js](../../src/claude/practiceEngine.js), [InterviewDeskTools](../../src/claude/InterviewDeskTools.jsx), [NotebookWorkspace](../../src/claude/NotebookWorkspace.jsx), les références Python originales et les adaptateurs canoniques backend. [FUNCTIONAL_SPECIFICATION](FUNCTIONAL_SPECIFICATION.md), [PRODUCT_PHILOSOPHY](PRODUCT_PHILOSOPHY.md), [PRODUCTION_READINESS](PRODUCTION_READINESS.md), [AGENT_TEAMS](../../../../docs/AGENT_TEAMS.md) et [AGENT_TOOLING_SOCLE_STUDY](../../../../docs/AGENT_TOOLING_SOCLE_STUDY.md) cadrent la promesse et la méthode ; les documents historiques ne remplacent pas le code actif.

Les références de livres affichées à l'apprenant doivent venir d'une provenance locale réellement disponible et autorisée. Les métadonnées de publication de cours et `course_english._sources` distinguent ledger et références lisibles. Cet audit n'a pas extrait de nouveaux passages de livres et ne certifie pas de citations non lues. Calcul déterministe, contenu original, donnée pédagogique, snapshot importé et observation de marché restent des catégories distinctes.
