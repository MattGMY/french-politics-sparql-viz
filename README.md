<div align="center">
  <img src="./images/Logo%20d%C3%A9placement%20politique.png" alt="Les déplacements politiques" width="420" />

  <h1>Évolution des déplacements politiques en France</h1>

  <p>
    Application web de datavisualisation exploitant des données RDF/SPARQL via <strong>GraphDB</strong> pour analyser les déplacements des dirigeants politiques français en France et à l'international.
  </p>

  <p>
    <img src="https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white" alt="HTML5" height="18" />
    <img src="https://img.shields.io/badge/CSS3-1572B6?style=flat&logo=css3&logoColor=white" alt="CSS3" height="18" />
    <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black" alt="JavaScript" height="18" />
    <img src="https://img.shields.io/badge/Chart.js-FF6384?style=flat&logo=chartdotjs&logoColor=white" alt="Chart.js" height="18" />
    <img src="https://img.shields.io/badge/Leaflet-199900?style=flat&logo=leaflet&logoColor=white" alt="Leaflet" height="18" />
    <img src="https://img.shields.io/badge/SPARQL%20%2F%20GraphDB-0B5394?style=flat" alt="SPARQL / GraphDB" height="18" />
  </p>
</div>

---

## Contexte du projet

Ce projet a été réalisé dans le cadre du cours **Représentation des connaissances sur le web (RCW)** à l'**IUT d'Orsay**.

L'objectif est d'interroger un graphe de connaissances (RDF / OWL enrichi avec Wikidata) afin d'explorer l'évolution des déplacements politiques en France : fréquence, zones de conflit, destinations privilégiées, distances parcourues et impact carbone estimé.

---

## Fonctionnalités

- **Graphique Guerre / Paix par année** *(Chart.js)* : évolution annuelle du nombre de déplacements en distinguant les zones de conflit des zones de paix.
- **Frise des dirigeants** : cartes chronologiques avec portrait, fonction, parti politique, nombre de déplacements, dates de mandat, prédécesseur et lien Wikidata.
- **Carte interactive** *(Leaflet + MarkerCluster)* : localisation des déplacements (coordonnées WKT ou latitude/longitude), popups détaillés (lieu, date, contexte, alerte zone de guerre), légende dynamique et filtres croisés par **dirigeant**, **année** et **zone de guerre / conflit**.
- **Indicateurs clés** :
  - moyenne de déplacements par dirigeant ;
  - moyenne de déplacements par an ;
  - moyenne de déplacements en zone de guerre par an ;
  - estimation des émissions moyennes de CO₂ par an liées aux vols internationaux (distance aller-retour calculée via la formule de Haversine × `0.175 kg CO₂/km`).
- **Classement des distances à l'international** : distance cumulée estimée hors de France par dirigeant.
- **Répartition par pays** : proportion des déplacements vers le Top 5 des pays les plus visités vs. le reste du monde.

---

## Structure du projet

```text
french-politics-sparql-viz/
├── index.html   # Structure de la page et des sections de visualisation
├── style.css    # Mise en page et styles de l'interface
├── app.js       # Requêtes SPARQL GraphDB, calculs statistiques, carte et graphiques
└── images/      # Logo, marqueur et visuels de fond
```

---

## Installation et lancement

### Prérequis

- Une instance locale de **GraphDB** accessible sur `http://127.0.0.1:7200`
- Un dépôt GraphDB nommé **`edp`** contenant le graphe RDF du projet (ontologie `https://cours.iut-orsay.fr/evolutions-deplacements-politiques/`)
- Un serveur web local pour éviter les restrictions liées à l'ouverture directe en `file://`

### Étapes

1. **Cloner le dépôt :**
   ```bash
   git clone https://github.com/MattGMY/french-politics-sparql-viz.git
   cd french-politics-sparql-viz
   ```

2. **Configurer l'endpoint GraphDB** *(si différent de la valeur par défaut)* dans `app.js` :
   ```js
   const GRAPHDB_ENDPOINT = "http://127.0.0.1:7200/repositories/edp";
   ```

3. **Lancer un serveur local** (par exemple avec Python ou l'extension *Live Server* de VS Code) :
   ```bash
   python -m http.server 8000
   ```
   Puis ouvrir `http://localhost:8000` dans le navigateur.
