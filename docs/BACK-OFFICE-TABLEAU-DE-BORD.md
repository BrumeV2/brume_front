# Back-office — tableau de bord (US-079)

> Ce que l'écran `/atelier` affiche, d'où viennent ses chiffres, et ce qu'il
> manque au contrat d'API pour qu'il soit complet.
>
> Maquette : « Brume — maquette site », page **Back office**, écran
> « Tableau de bord » (`143:800`).

## Accès

| Qui                          | Ce qui se passe           |
| ---------------------------- | ------------------------- |
| Visiteur                     | renvoyé vers `/connexion` |
| Client connecté (`CUSTOMER`) | renvoyé vers `/compte`    |
| `ADMIN`                      | l'écran s'affiche         |

`adminGuard` (`core/auth/auth.guards.ts`) est posé sur la route parente
`/atelier` : il couvre donc tous les écrans du back-office à venir, et **aucun
indicateur n'est demandé** avant que le rôle soit connu. Le rôle vient de
`GET /users/me`, que le back remplit depuis la session — le front ne décide
rien.

Côté API, les routes `admin/*` appliquent la même règle avec `RolesGuard`
(403 `FORBIDDEN`) et exigent l'en-tête `X-CSRF-Protection: 1` sur les
écritures. La garde du front évite l'écran, elle ne protège pas les données :
c'est le back qui refuse.

## Les huit indicateurs

Chaque indicateur porte sa définition, son unité et l'instant de sa mesure.
Le panneau « Définitions et actualisation », en bas de l'écran, les montre
tous.

| Indicateur         | Unité     | Sur la période | Source aujourd'hui |
| ------------------ | --------- | -------------- | ------------------ |
| Ventes             | euros TTC | oui            | **manquante**      |
| Commandes          | commandes | oui            | **manquante**      |
| Abonnés TEA-BOX    | abonnés   | non            | **manquante**      |
| Mélanges TeaOMatic | mélanges  | non            | **manquante**      |
| Ventes par jour    | euros TTC | oui            | **manquante**      |
| À faire            | —         | non            | **manquante**      |
| Stock bas          | produits  | non            | `GET /products`    |
| Meilleures ventes  | unités    | oui            | **manquante**      |

### Trois états, jamais confondus

- `disponible` : la source a répondu, il y a quelque chose à montrer ;
- `vide` : la source a répondu, et la période ne contient aucune activité ;
- `indisponible` : la source n'existe pas ou n'a pas répondu.

Un indicateur `indisponible` affiche un tiret et son motif. **Il n'affiche
jamais zéro** : « zéro vente » et « on ne sait pas » ne sont pas la même
information (critère 3 de la story).

### Période

Le sélecteur propose 7, 14 et 30 jours, 14 par défaut comme la maquette. La
période vit dans l'URL (`/atelier?jours=30`), comme les filtres du catalogue :
l'écran se partage par copier-coller et se retrouve au retour arrière. Les
bornes sont écrites en toutes lettres à côté du sélecteur, avec l'heure de la
dernière actualisation.

Les indicateurs qui ne dépendent pas de la période ne l'affichent pas :
« Abonnés TEA-BOX » est un état à une date, pas un cumul.

## Ce que l'API sert aujourd'hui

Un seul indicateur est branché : **Stock bas**, calculé depuis
`GET /products`. Le catalogue sert `availability` (`IN_STOCK`, `LOW_STOCK`,
`OUT_OF_STOCK`, `UNKNOWN`) mais **pas le stock exact** : la colonne « Stock »
reste donc vide, et l'écran dit pourquoi.

### L'angle mort : le produit cache ses formats

`availability` est agrégée **au produit** en gardant le format le mieux
approvisionné (`productAvailability`, brume_back) :

```
states.includes(IN_STOCK) ? IN_STOCK : states.includes(LOW_STOCK) ? … : OUT_OF_STOCK
```

Un thé dont le sachet de 50 g est à 0 mais dont la boîte de 100 g est pleine
ressort donc `IN_STOCK`, et **n'apparaît pas** dans « Stock bas ». Les données
de test du back tirent chaque format au hasard (~12 % à 0, sinon 1 à 120) sur
environ trois formats par produit : la très grande majorité des formats à
réapprovisionner sont invisibles à cet écran.

Tant que la liste par format n'existe pas, l'écran **le dit** — dans la
définition de l'indicateur, sous le tableau, et surtout dans le message de
liste vide, qui ne se lit donc jamais « rien à réapprovisionner »
(`RESERVE_STOCK_PAR_PRODUIT`). C'est le point soulevé en revue de la PR : le
risque n'est pas d'afficher une liste courte, c'est qu'on la croie complète.

Faute de filtre sur la disponibilité, `DashboardHttpService` lit tout le
catalogue page par page, comme le fait déjà la recherche par nom. Un seul
agrégat côté back remplacerait ces appels.

Les routes `admin` écrites à ce jour (brume_back, `develop`) sont
`admin/products` (POST, GET `:id`, PATCH `:id`, GET `:id/changes`) et
`admin/mails`. `GET /admin/products` (la liste, « stock exact ») et les routes
`admin/orders` sont **au contrat mais pas implémentées**.

## Ce qu'il faudrait au contrat

Une seule route suffirait à remplir l'écran :

```yaml
/admin/dashboard:
  get:
    summary: Indicateurs du tableau de bord (US-079)
    parameters:
      - name: days
        in: query
        schema: { type: integer, enum: [7, 14, 30], default: 14 }
    responses:
      '200': { $ref: '#/components/schemas/Dashboard' }
      '401': { $ref: '#/components/responses/Unauthenticated' }
      '403': { $ref: '#/components/responses/Forbidden' }
```

Avec, pour chaque indicateur, de quoi le lire sans se tromper :

```yaml
DashboardIndicator:
  required: [state, unit, measuredAt]
  properties:
    state: { type: string, enum: [AVAILABLE, EMPTY, UNAVAILABLE] }
    value: { nullable: true } # null dès que state != AVAILABLE
    unit: { type: string, nullable: true }
    measuredAt: { type: string, format: date-time, nullable: true }
    reason: { type: string, nullable: true } # pourquoi UNAVAILABLE
```

Points à trancher avec le back, dans l'ordre d'importance :

1. **Ce qui compte comme une vente.** Statuts inclus, sort des annulations et
   des remboursements (partiels compris), TTC ou HT. Les définitions écrites
   dans `dashboard.service.ts` sont une proposition, pas une décision.
2. **Le fuseau et la coupure du jour.** Le front découpe les journées dans le
   fuseau du navigateur ; un agrégat côté back doit dire dans quel fuseau il
   coupe, sinon les deux ne tomberont pas sur les mêmes totaux.
3. **La fraîcheur.** `measuredAt` par indicateur : un agrégat calculé la nuit
   et un stock lu en direct ne se lisent pas de la même façon.
4. **Le stock par format, et son stock exact** — c'est le plus urgent des
   cinq. Le back-office réapprovisionne des formats, pas des produits : il
   lui faut une liste de **variantes** sous leur seuil (`productId`,
   `productName`, `packaging`, `quantity`, `stock`, `availability`), triée
   par urgence. Soit `GET /admin/products` (déjà au contrat, « stock exact »)
   en descendant jusqu'aux variantes, soit un `lowStock` dans l'agrégat
   ci-dessus. Tant qu'elle manque, l'écran ne voit qu'une rupture sur
   plusieurs dizaines.
5. **La répartition par univers** (« Thés 71 % · Cafés 22 % · Thés au CBD
   7 % » dans la maquette) attend l'enum de type de produit côté back, comme
   les onglets d'univers du catalogue. Elle n'est pas affichée tant qu'il n'y
   a rien pour la calculer.

Tant que cette route n'existe pas, `DashboardHttpService` sert ce qu'il peut
et annonce le reste comme indisponible ; `DashboardMockService` montre l'écran
complet de la maquette (`environment.useMocks`).
