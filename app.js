// ==========================================================
// 1. CONFIGURATION
// ==========================================================

// ⚠️ REMPLACEZ CECI PAR L'URL DE VOTRE REPOSITORY GRAPHDB
const GRAPHDB_ENDPOINT = "http://localhost:7200/repositories/test16";

// Palette de couleurs (pour la carte et la légende)
const colors = {
  "Charles de Gaulle": "#0d47a1",
  "Georges Pompidou": "#e65100",
  "Valéry Giscard d'Estaing": "#2e7d32",
  "François Mitterrand": "#c62828",
  "Jacques Chirac": "#6a1b9a",
  "Nicolas Sarkozy": "#1565c0",
  "François Hollande": "#ec407a",
  "Emmanuel Macron": "#fbc02d",
  Autre: "#757575",
};

function getColor(name) {
  for (let key in colors) {
    if (name.includes(key) || key.includes(name)) return colors[key];
  }
  return colors["Autre"];
}

// ==========================================================
// 2. DÉFINITION DES REQUÊTES SPARQL
// ==========================================================

// --- Requête 1 : Pour le graphique ET LA CARTE ---
// Récupère toutes les infos sur les déplacements
const SPARQL_QUERY_DEPLACEMENTS = `
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

SELECT ?dateRaw ?politicienLabel ?paysLabel ?lat ?lon ?guerre
WHERE {
    ?deplacement a edp:Déplacement ;
                 edp:personnalité ?personne ;
                 edp:dateDébut ?dateRaw ;
                 edp:pays_temp ?paysLabel ;
                 edp:pays ?paysURI .
    
    ?personne rdfs:label ?politicienLabel .
    
    # Données locales (insérées précédemment)
    ?paysURI edp:latitude ?lat ;
             edp:longitude ?lon .
    
    # Données enrichies (Optionnel)
    OPTIONAL { ?deplacement edp:estEnGuerreAnalyse ?guerre . }
}
ORDER BY ?dateRaw
`;

// --- Requête 2 : Pour la timeline des personnes ---
const SPARQL_QUERY_PERSONNES = `
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX wd: <http://www.wikidata.org/entity/>

SELECT DISTINCT ?personneLabel ?image ?dateDebut ?dateFin ?remplaceParLabel ?roleLabel
WHERE {
    ?personne a edp:Personne ;
              rdfs:label ?personneLabel ;
              edp:image ?image ;
              edp:fonction ?fonction .
    ?fonction edp:dateDebut ?dateDebut ; edp:dateFin ?dateFin .
    BIND(STR(?fonction) as ?fonctionURI)
    BIND(STRAFTER(REPLACE(?fonctionURI, ".*/", ""), "_") as ?roleQID)
    BIND(IRI(CONCAT(STR(wd:), ?roleQID)) as ?roleURI)
    OPTIONAL { 
        ?fonction edp:remplacePar ?remplaceParURI .
        SERVICE <https://query.wikidata.org/sparql> {
            ?remplaceParURI rdfs:label ?remplaceParLabel . FILTER(LANG(?remplaceParLabel) = "fr")
        }
    }
    SERVICE <https://query.wikidata.org/sparql> {
        ?roleURI rdfs:label ?roleLabel . FILTER(LANG(?roleLabel) = "fr")
    }
}
ORDER BY ?dateDebut
`;

// ==========================================================
// 3. FONCTION DE CONNEXION (Fetch)
// ==========================================================
async function fetchGraphDBData(query, queryName) {
  console.log(`Connexion à GraphDB pour : ${queryName}`);
  const url =
    GRAPHDB_ENDPOINT + "?query=" + encodeURIComponent(query) + "&format=json";
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/sparql-results+json" },
    });
    if (!response.ok) throw new Error(`Erreur HTTP: ${response.status}`);
    const data = await response.json();
    console.log(
      `Données reçues pour : ${queryName}`,
      data.results.bindings.length
    );
    return data.results.bindings;
  } catch (error) {
    console.error(`ERREUR DE CONNEXION (${queryName}):`, error);
    if (error.message.includes("CORS"))
      alert("ERREUR : Connexion à GraphDB bloquée (CORS).");
    return null;
  }
}

// ==========================================================
// 4. LOGIQUE GRAPHIQUE BARRES (Timeline Années)
// ==========================================================
function processDataForBarChart(data) {
  const countsPerYear = {};
  data.forEach((item) => {
    const dateStr = item.dateRaw.value;
    if (!dateStr || dateStr.length < 4) return;
    const yearStr = dateStr.substring(dateStr.length - 4);
    const yearNum = parseInt(yearStr, 10);
    if (!isNaN(yearNum) && yearNum > 1940 && yearNum < 2030) {
      const year = yearStr;
      if (!countsPerYear[year]) countsPerYear[year] = 0;
      countsPerYear[year]++;
    }
  });
  const sortedYears = Object.keys(countsPerYear).sort();
  return {
    labels: sortedYears,
    values: sortedYears.map((year) => countsPerYear[year]),
  };
}

function renderBarChart(data) {
  if (!data) return;
  const { labels, values } = processDataForBarChart(data);
  const ctx = document.getElementById("timelineChart").getContext("2d");
  new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Nombre de Déplacements par An",
          data: values,
          backgroundColor: "#a72103",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: "Nombre de voyages" },
        },
        x: { title: { display: true, text: "Année" } },
      },
      plugins: {
        tooltip: {
          callbacks: {
            title: (context) => `Année ${context[0].label}`,
            label: (context) => `${context.raw} déplacements`,
          },
        },
      },
    },
  });
}

// ==========================================================
// 5. LOGIQUE TIMELINE PERSONNES (Dirigeants)
// ==========================================================
function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function renderPersonneTimeline(data) {
  if (!data) return;
  const container = document.getElementById("personne-timeline-container");
  container.innerHTML = ""; // Vider
  data.forEach((item) => {
    const nom = item.personneLabel.value;
    const image = item.image.value;
    const debut = formatDate(item.dateDebut.value);
    const fin = formatDate(item.dateFin.value);
    const remplacePar = item.remplaceParLabel
      ? item.remplaceParLabel.value
      : "N/A";
    const role = item.roleLabel ? item.roleLabel.value : "Rôle non défini";
    container.innerHTML += `
            <div class="person-card">
                <img src="${image}" alt="${nom}" />
                <h5>${nom}</h5>
                <span class="role">${role}</span> 
                <p class="dates">${debut} - ${fin}</p>
                <p class="replaced">Successeur :<br><strong>${remplacePar}</strong></p>
            </div>
        `;
  });
}

// ==========================================================
// 6. LOGIQUE POUR LA CARTE (Clusters)
// ==========================================================
let map;
let markersCluster;

function initMap() {
  map = L.map("map").setView([20, 10], 2);
  L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    {
      attribution: "&copy; OpenStreetMap &copy; CARTO",
    }
  ).addTo(map);

  markersCluster = L.markerClusterGroup({
    maxClusterRadius: 50,
    spiderfyOnMaxZoom: true,
  });
  map.addLayer(markersCluster);
}

function renderMap(data) {
  if (!data || !map || !markersCluster) return;

  markersCluster.clearLayers(); // Vider les anciens points

  data.forEach((row) => {
    if (!row.lat || !row.lon) return; // Sécurité

    const lat = parseFloat(row.lat.value);
    const lon = parseFloat(row.lon.value);
    const nom = row.politicienLabel.value;
    const pays = row.paysLabel.value;
    const date = row.dateRaw.value; // On garde la date brute pour l'affichage
    const guerre = row.guerre ? row.guerre.value : "Non";
    const color = getColor(nom);

    const customIcon = L.divIcon({
      className: "custom-marker",
      html: `<div style="background-color:${color}; width:100%; height:100%; border-radius:50%;"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });

    const marker = L.marker([lat, lon], { icon: customIcon }).bindPopup(`
                <strong>${nom}</strong><br>
                📍 ${pays}<br>
                📅 ${date}<br>
                ${guerre === "Oui" ? "⚠️ <b>Zone de guerre</b>" : ""}
            `);

    markersCluster.addLayer(marker);
  });
}

function renderLegend(data) {
  if (!data) return;
  const legendContainer = document.getElementById("map-legend");
  legendContainer.innerHTML = "";

  const presidents = [
    ...new Set(data.map((d) => d.politicienLabel.value)),
  ].sort();

  presidents.forEach((pres) => {
    const color = getColor(pres);
    legendContainer.innerHTML += `
            <div class="legend-item">
                <span class="dot" style="background-color:${color};"></span>
                ${pres}
            </div>
        `;
  });
}

// ==========================================================
// 7. LANCEMENT
// ==========================================================

document.addEventListener("DOMContentLoaded", async () => {
  // 1. Initialiser l'interface (carte)
  initMap();

  // 2. Lancer les deux requêtes en parallèle
  const [deplacementsData, personnesData] = await Promise.all([
    fetchGraphDBData(SPARQL_QUERY_DEPLACEMENTS, "Déplacements"),
    fetchGraphDBData(SPARQL_QUERY_PERSONNES, "Personnes"),
  ]);

  // 3. Afficher toutes les visualisations
  if (deplacementsData) {
    renderBarChart(deplacementsData); // Graphique barre
    renderMap(deplacementsData); // Carte
    renderLegend(deplacementsData); // Légende de la carte
  }
  if (personnesData) {
    renderPersonneTimeline(personnesData); // Timeline dirigeants
  }
});
