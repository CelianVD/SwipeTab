# <img src="icons/Butterfly.svg" width="32" height="32" alt=""> SwipeTab

**Changez d’onglet d’un simple geste.** Extension Firefox : **Alt + souris**, molette ou pavé tactile, avec aperçu des pages.

## <img src="icons/Sparkles.svg" width="24" height="24" alt=""> Fonctionnalités

### <img src="icons/ArrowRight.svg" width="20" height="20" alt=""> Changer d’onglet

- **Geste souris** : maintenez `Alt`, glissez à gauche ou à droite, puis relâchez.
- **Molette** : `Alt` + un cran de molette.
- **Pavé tactile** : `Alt` + balayage à deux doigts à gauche ou à droite, puis relâchez `Alt`.
- **Aperçu animé** : les pages défilent sous vos yeux avant validation.
- **Annulation** : `Échap`, ou revenez à votre point de départ avec la souris.

### <img src="icons/Grid.svg" width="20" height="20" alt=""> Vue d’ensemble (`Alt + Q`)

- **Toutes les miniatures** de la fenêtre, à parcourir comme avec Alt+Tab.
- **Molette et pavé tactile** : un cran ou un balayage à deux doigts déplace la sélection.
- **Gestion des onglets** : fermer, rouvrir, épingler.
- **Groupes de Firefox** : un rectangle avec les mini-onglets, le nom et la couleur du groupe. Cliquez sur un mini-onglet pour y aller directement.
- **Plus de 4 onglets** : la dernière case affiche `+X` et déplie le groupe (au clavier : `Entrée` ou `↓`).
- **Renommer un groupe** : cliquez sur son nom, tapez, puis validez avec `Entrée`.
- **Glisser-déposer** (en gardant `Alt` enfoncée pour commencer) :
  - sur les bords d’une miniature, pour réorganiser ;
  - au milieu d’un onglet, pour créer un groupe ;
  - sur un groupe, pour le rejoindre ; hors du groupe ouvert, pour le quitter.
- **Ordre au choix** : celui de la barre, ou les derniers utilisés.

### <img src="icons/Palette.svg" width="20" height="20" alt=""> Personnalisation

- **Fond** : onglet flouté (flou et assombrissement réglables) ou couleur unie.
- **Miniatures** : taille, espacement, arrondi, titres, couleur de sélection.
- **Animations** : normales, rapides ou aucune. Le sens à la molette est réglable.
- **Commandes** : raccourci de la vue, touche du geste, sens, sensibilité.
- **Langues** : français et anglais, selon la langue de Firefox.

### <img src="icons/EyeOff.svg" width="20" height="20" alt=""> Mode épuré

- **Masquez** les onglets, la barre d’adresse, la barre personnelle ou tout à la fois.
- **Onglets au survol** du bord de la fenêtre.
- **Onglets en haut ou à gauche** (Firefox 142 ou plus récent).
- **Secours** : `Alt + Maj + U` réaffiche tout.

## <img src="icons/Download.svg" width="24" height="24" alt=""> Installation

Nécessite **Firefox 140** ou plus récent.

1. Téléchargez ou clonez ce dépôt.
2. Dans Firefox, ouvrez `about:debugging#/runtime/this-firefox`.
3. Cliquez sur **Charger un module complémentaire temporaire…**
4. Sélectionnez le fichier `manifest.json`.
5. Rechargez les onglets déjà ouverts.

<img src="icons/Info.svg" width="16" height="16" alt=""> Un module temporaire est retiré à la fermeture de Firefox.

## <img src="icons/Gears.svg" width="24" height="24" alt=""> Activer le mode épuré (facultatif)

Une extension ne peut pas masquer les barres de Firefox seule : il faut installer `userChrome.css`.

1. Dans `about:config`, passez `toolkit.legacyUserProfileCustomizations.stylesheets` à `true`.
2. Dans `about:support`, ouvrez le **Dossier de profil**.
3. Créez-y un dossier `chrome` et copiez-y `userChrome.css`. Si ce fichier existe déjà, ajoutez le contenu à la fin.
4. Quittez complètement Firefox, puis relancez-le.
5. Choisissez les barres à masquer depuis l’icône de l’extension.

## <img src="icons/Menu.svg" width="24" height="24" alt=""> Raccourcis de la vue d’ensemble

| | Action | Commande |
|---|---|---|
| <img src="icons/ArrowRight.svg" width="18" height="18" alt=""> | Onglet suivant | `Alt + Q` ou `→` |
| <img src="icons/ArrowLeft.svg" width="18" height="18" alt=""> | Onglet précédent | `←` |
| <img src="icons/ArrowUp.svg" width="18" height="18" alt=""> | Changer de ligne | `↑` `↓` |
| <img src="icons/CheckCircle.svg" width="18" height="18" alt=""> | Ouvrir la sélection | Relâcher `Alt`, cliquer ou `Entrée` |
| <img src="icons/MapPin.svg" width="18" height="18" alt=""> | Épingler / détacher | `P` |
| <img src="icons/CrossCircle.svg" width="18" height="18" alt=""> | Fermer (hors onglets épinglés) | `Suppr`, `Retour arrière` ou ✕ |
| <img src="icons/ArrowLeftBox.svg" width="18" height="18" alt=""> | Rouvrir un onglet fermé depuis la vue | `Ctrl + Z` |
| <img src="icons/Logout.svg" width="18" height="18" alt=""> | Annuler | `Échap`, ou clic à côté |

<img src="icons/Apple.svg" width="16" height="16" alt=""> Sur Mac : `Alt` devient `⌥ Option`, et `Ctrl + Z` devient `⌘ Z`.

## <img src="icons/AlertTriangle.svg" width="24" height="24" alt=""> Limites

- Le geste ne fonctionne pas sur les pages protégées par Firefox (`about:`, addons.mozilla.org, etc.).
- Certaines pages n’ont pas de miniature : leur icône et leur titre la remplacent.

## <img src="icons/Info.svg" width="24" height="24" alt=""> Confidentialité

SwipeTab ne collecte et n’envoie aucune donnée. Les miniatures restent en mémoire et les réglages sur votre ordinateur.

## <img src="icons/Paper.svg" width="24" height="24" alt=""> Licence

[MIT](LICENSE) © 2026 Célian

Icônes [Papicons](papicons-LICENSE.txt) (MIT) © Association Papillon.