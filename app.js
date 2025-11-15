// ==========================================================
// 1. CONFIGURATION
// ==========================================================

// ⚠️ REMPLACEZ CECI PAR L'URL DE VOTRE REPOSITORY GRAPHDB
const GRAPHDB_ENDPOINT = "http://localhost:7200/repositories/evolution-deplacement-politique";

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

const SPARQL_QUERY_DEPLACEMENTS = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>

SELECT (COUNT(DISTINCT ?deplacement) AS ?nbDéplacement) ?guerreLabel ?politicienLabel ?paysLabel ?dateRaw ?lat ?lon
WHERE {
    ?deplacement rdf:type             edp:Déplacement ;
                 edp:personnalité     ?personne ;
                 edp:dateDébut        ?dateRaw ;
                 edp:pays_temp        ?paysLabel ;
                 edp:pays             ?paysURI .

    ?paysURI    rdf:type    edp:Pays ;
                owl:sameAs    ?shrPays .
    
    OPTIONAL {
        ?guerre     rdf:type    edp:Guerre ;
                    rdfs:label  ?guerreLabel ;
                    edp:lieu    ?shrPays .
        OPTIONAL { ?guerre edp:dateDebut ?debut . }
        OPTIONAL { ?guerre edp:dateFin ?fin . }
        
        FILTER ( 
            (!bound(?debut) || ?dateRaw >= ?debut) && 
            (!bound(?fin) || ?dateRaw <= ?fin) 
        )
    }

    ?personne rdfs:label ?politicienLabel .
    ?paysURI edp:latitude ?lat ; edp:longitude ?lon .
} 
Group By ?guerreLabel ?politicienLabel ?paysLabel ?dateRaw ?lat ?lon
ORDER BY ?dateRaw
`;

const SPARQL_QUERY_PERSONNES = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>

SELECT DISTINCT ?personneLabel ?image ?dateDebut ?dateFin ?personneRemplacéLabel ?roleLabel
WHERE {
    ?personne a edp:Personne ;
              	rdfs:label ?personneLabel ;
              	edp:image ?image ;
              	edp:fonction ?fonction .
    
    ?fonction 	rdfs:label	?roleLabel ;
        		edp:dateDebut ?dateDebut ;
    			edp:dateFin ?dateFin .
    
    Optional {
        ?fonction edp:remplace ?remplace .
        
        ?remplacé a edp:Personne ;
        			owl:sameAs ?remplace ;
        			rdfs:label ?personneRemplacéLabel .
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
// 4. LOGIQUE GRAPHIQUE BARRES (Texte en NOIR)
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

  const textColor = "#000000"; // Texte en noir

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
          title: { display: true, text: "Nombre de voyages", color: textColor },
          ticks: { color: textColor },
        },
        x: {
          title: { display: true, text: "Année", color: textColor },
          ticks: { color: textColor },
        },
      },
      plugins: {
        legend: {
          labels: { color: textColor },
        },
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
  container.innerHTML = "";
  data.forEach((item) => {
    const nom = item.personneLabel.value;
    const image = item.image.value;
    const debut = formatDate(item.dateDebut.value);
    const fin = formatDate(item.dateFin.value);
    const remplace = item.personneRemplacéLabel
      ? `<p class="replaced">Remplace :<br><strong>${item.personneRemplacéLabel.value}</strong></p>`
      : "";

    
    const role = item.roleLabel ? item.roleLabel.value : "Rôle non défini";
    container.innerHTML += `
            <div class="person-card">
                <img src="${image}" alt="${nom}" />
                <h5>${nom}</h5>
                <span class="role">${role}</span> 
                <p class="dates">${debut} - ${fin}</p>
                ${remplace}
            </div>
        `;
  });
}

// ==========================================================
// 6. LOGIQUE POUR LA CARTE (Clusters) - AVEC FILTRES
// ==========================================================
let map;
let markersCluster;
let allDeplacementsData = []; // Variable globale pour stocker TOUTES les données

function initMap() {
  if (!document.getElementById("map")) return;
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

// NOUVEAU : Remplir les menus déroulants
function initFilters() {
  const presSelect = document.getElementById("presidentFilter");
  const yearSelect = document.getElementById("yearFilter");
  if (!presSelect || !yearSelect) return;

  const presidents = [
    ...new Set(allDeplacementsData.map((d) => d.politicienLabel.value)),
  ].sort();

  const years = [
    ...new Set(
      allDeplacementsData
        .map((d) => d.dateRaw.value.substring(d.dateRaw.value.length - 4))
        .filter((year) => !isNaN(year) && year > 1940 && year < 2030)
    ),
  ].sort((a, b) => b - a); // Trie de la plus récente à la plus ancienne

  presidents.forEach((p) => {
    presSelect.innerHTML += `<option value="${p}">${p}</option>`;
  });
  years.forEach((y) => {
    yearSelect.innerHTML += `<option value="${y}">${y}</option>`;
  });
}

// NOUVEAU : Fonction globale pour mettre à jour la vue (appelée par les <select>)
function updateView() {
  const selectedPres = document.getElementById("presidentFilter").value;
  const selectedYear = document.getElementById("yearFilter").value;

  const filteredData = allDeplacementsData.filter((row) => {
    const year = row.dateRaw.value.substring(row.dateRaw.value.length - 4);

    const presMatch =
      selectedPres === "All" || row.politicienLabel.value === selectedPres;
    const yearMatch = selectedYear === "All" || year === selectedYear;

    return presMatch && yearMatch;
  });

  renderMap(filteredData);
  renderLegend(filteredData); // Met aussi à jour la légende
}

// renderMap est maintenant appelée par updateView
function renderMap(data) {
  if (!data || !map || !markersCluster) return;
  markersCluster.clearLayers();

  data.forEach((row) => {
    if (!row.lat || !row.lon) return;

    const lat = parseFloat(row.lat.value);
    const lon = parseFloat(row.lon.value);
    const nom = row.politicienLabel.value;
    const pays = row.paysLabel.value;
    const date = row.dateRaw.value;
    const isGuerre = row.guerreLabel ? true : false;
    const guerre = row.guerreLabel ? row.guerreLabel.value : "";
    const color = getColor(nom);

    const customIcon = L.divIcon({
      className: "custom-marker",
      html: `<div style="background-color:${color}; width:100%; height:100%; border-radius:50%;"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });

    const marker = L.marker([lat, lon], { icon: customIcon }).bindPopup(`
                <strong style="color: ${color}">${nom}</strong><br>
                📍 ${pays}<br>
                📅 ${date}<br>
                ${isGuerre ? "⚠️ <b>Zone de guerre</b><br>" + guerre : ""}
            `);

    markersCluster.addLayer(marker);
  });
}

// renderLegend est maintenant appelée par updateView
function renderLegend(data) {
  if (!data) return;
  const legendContainer = document.getElementById("map-legend");
  if (!legendContainer) return;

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
// 7. LANCEMENT (MODIFIÉ)
// ==========================================================

document.addEventListener("DOMContentLoaded", async () => {
  initMap();

  const [deplacementsData, personnesData] = await Promise.all([
    fetchGraphDBData(SPARQL_QUERY_DEPLACEMENTS, "Déplacements"),
    fetchGraphDBData(SPARQL_QUERY_PERSONNES, "Personnes"),
  ]);

  if (deplacementsData) {
    allDeplacementsData = deplacementsData; // Stocke les données
    renderBarChart(deplacementsData);
    initFilters(); // Remplit les filtres
    updateView(); // Affiche la carte initiale (Tout + Tout)
  }
  if (personnesData) {
    renderPersonneTimeline(personnesData);
  }
});
