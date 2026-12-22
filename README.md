# SwipeTab

Extension Firefox pour changer d’onglet avec **Alt + souris**, avec aperçu des pages.

## Fonctionnalités

- **Geste souris** : maintenez Alt et déplacez la souris vers la gauche ou la droite. Relâchez Alt pour valider.
- **Alt + molette** : un cran, un onglet.
- **Vue d’ensemble (Alt + Q)** : toutes les miniatures de la fenêtre, à parcourir comme avec Alt+Tab.
- **Personnalisation** : fond, miniatures, animations, ordre des onglets, raccourci et sens du geste, depuis l’icône de l’extension.

## Installation

1. Téléchargez ou clonez ce dépôt.
2. Dans Firefox, ouvrez `about:debugging#/runtime/this-firefox`.
3. Cliquez sur **Charger un module complémentaire temporaire…**
4. Sélectionnez le fichier `manifest.json`.
5. Rechargez les onglets déjà ouverts.

Un module temporaire est retiré à la fermeture de Firefox.

## Raccourcis dans la vue d’ensemble

| Action | Commande |
|---|---|
| Onglet suivant | `Alt + Q` ou `→` |
| Onglet précédent | `←` |
| Ouvrir l’onglet sélectionné | Relâcher `Alt`, ou cliquer |
| Fermer l’onglet sélectionné | `Suppr`, `Retour arrière` ou ✕ |
| Annuler | `Échap` |

## Limites

L’extension ne fonctionne pas sur les pages protégées par Firefox (`about:`, addons.mozilla.org, etc.).

## Licence

[MIT](LICENSE) © 2026 Célian