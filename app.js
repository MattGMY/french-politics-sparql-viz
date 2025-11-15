const GRAPHDB_ENDPOINT = "http://127.0.0.1:7200/repositories/rcw";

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

const SPARQL_QUERY_DEPLACEMENTS = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT 
    (COUNT(DISTINCT ?deplacement) AS ?nbDéplacement) 
    ?guerreLabel
    ?guerre
    ?politicienLabel 
    ?paysLabel 
    ?lieuLabel  
    ?lieuPoint  
    ?dateRaw 
    ?lat
    ?lon
    ?detail
WHERE {
    ?deplacement rdf:type        edp:Déplacement ;
                 edp:personnalité ?personne ;
                 edp:dateDébut    ?dateRaw ;
                 edp:pays_temp    ?paysLabel ;
                 edp:pays         ?paysURI .

    OPTIONAL { ?deplacement edp:détail ?detail . }

    OPTIONAL {
        ?deplacement edp:lieu_temp ?lieuLabel .
        
        OPTIONAL {
          ?lieuURI  rdf:type    edp:Lieu ;
                    rdfs:label  ?lieuLabel .
          
          OPTIONAL { ?lieuURI edp:point ?lieuPoint . }
        }
    }

    ?paysURI     rdf:type    edp:Pays ;
                 owl:sameAs  ?shrPays .
    
    OPTIONAL {
        ?guerre    rdf:type    edp:Guerre ;
                   rdfs:label  ?guerreLabel ;
                   edp:lieu    ?shrPays .
        
        ?guerre edp:dateDebut ?debut .
        ?guerre edp:dateFin ?fin .
        
        BIND(STR(?dateRaw) AS ?dateString)
        BIND(
            CONCAT(
                SUBSTR(?dateString, 7, 4), "-", 
                SUBSTR(?dateString, 4, 2), "-", 
                SUBSTR(?dateString, 1, 2)
            ) 
        AS ?dateISO)
        BIND(xsd:date(?dateISO) AS ?dateDeplacement)
        
        FILTER ( ?dateDeplacement >= ?debut && ?dateDeplacement <= ?fin )
    }

    ?personne rdfs:label ?politicienLabel .
    ?paysURI edp:latitude ?lat ; edp:longitude ?lon . 
} 
Group By ?guerreLabel ?guerre ?politicienLabel ?paysLabel ?lieuLabel ?lieuPoint ?dateRaw ?lat ?lon ?detail
ORDER BY ?dateRaw
`;

const SPARQL_QUERY_PERSONNES = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>

SELECT DISTINCT ?personneLabel ?image ?dateDebut ?dateFin ?personneRemplacéLabel ?roleLabel ?personneWikidataURL
WHERE {
    ?personne a edp:Personne ;
              rdfs:label ?personneLabel ;
              edp:image ?image ;
              edp:fonction ?fonction .
    
    OPTIONAL { ?personne owl:sameAs ?personneWikidataURL . }
              
    ?fonction   rdfs:label  ?roleLabel ;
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

function processDataForBarChart(data) {
  const countsPerYear = {};
  data.forEach((item) => {
    const dateStr = item.dateRaw.value;
    if (!dateStr) return;
    const match = dateStr.match(/\d{4}/);
    if (!match) return;
    const yearStr = match[0];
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
  const textColor = "#000000";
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

    const url = item.personneWikidataURL ? item.personneWikidataURL.value : null;

    let nomHtml;
    if (url) {
      nomHtml = `<h5><a href="${url}" target="_blank" rel="noopener noreferrer" title="Voir la page de ${nom}">${nom}</a></h5>`;
    } else {
      nomHtml = `<h5>${nom}</h5>`;
    }

    container.innerHTML += `
                  <div class="person-card">
                      <img src="${image}" alt="${nom}" />
                      ${nomHtml}
                      <span class="role">${role}</span> 
                      <p class="dates">${debut} - ${fin}</p>
                      ${remplace}
                  </div>
              `;
  });
}

let map;
let markersCluster;
let allDeplacementsData = [];

function parseWKTPoint(wktString) {
  if (!wktString || !wktString.includes("POINT")) {
    return null;
  }
  try {
    const coords = wktString.replace("POINT(", "").replace(")", "").split(" ");
    const lon = parseFloat(coords[0]);
    const lat = parseFloat(coords[1]);
    if (isNaN(lat) || isNaN(lon)) return null;
    return [lat, lon];
  } catch (e) {
    console.warn("Impossible de parser la coordonnée WKT:", wktString, e);
    return null;
  }
}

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

function initFilters() {
  const presSelect = document.getElementById("presidentFilter");
  const yearSelect = document.getElementById("yearFilter");
  const warSelect = document.getElementById("warFilter");
  if (!presSelect || !yearSelect || !warSelect) return;

  const presidents = [
    ...new Set(allDeplacementsData.map((d) => d.politicienLabel.value)),
  ].sort();
  
  const years = [
    ...new Set(
      allDeplacementsData
        .map((d) => {
          const match = d.dateRaw.value.match(/\d{4}/);
          return match ? match[0] : null;
        })
        .filter((year) => year && !isNaN(year) && year > 1940 && year < 2030)
    ),
  ].sort((a, b) => b - a);

  const wars = [
    ...new Set(
      allDeplacementsData
        .map((d) => (d.guerreLabel ? d.guerreLabel.value : null))
        .filter((g) => g !== null)
    ),
  ].sort();

  presidents.forEach((p) => {
    presSelect.innerHTML += `<option value="${p}">${p}</option>`;
  });
  years.forEach((y) => {
    yearSelect.innerHTML += `<option value="${y}">${y}</option>`;
  });

  wars.forEach((w) => {
    warSelect.innerHTML += `<option value="${w}">${w}</option>`;
  });
}

function updateView() {
  const selectedPres = document.getElementById("presidentFilter").value;
  const selectedYear = document.getElementById("yearFilter").value;
  const selectedWar = document.getElementById("warFilter").value;

  const filteredData = allDeplacementsData.filter((row) => {
    const match = row.dateRaw.value.match(/\d{4}/);
    const year = match ? match[0] : null;
    const guerre = row.guerreLabel ? row.guerreLabel.value : null;

    const presMatch =
      selectedPres === "All" || row.politicienLabel.value === selectedPres;
    const yearMatch = selectedYear === "All" || year === selectedYear;

    let warMatch = true;
    if (selectedWar === "All") {
      warMatch = true;
    } else if (selectedWar === "PeaceOnly") {
      warMatch = (guerre === null);
    } else if (selectedWar === "WarOnly") {
      warMatch = (guerre !== null);
    } else {
      warMatch = (guerre === selectedWar);
    }

    return presMatch && yearMatch && warMatch;
  });

  renderMap(filteredData);
  renderLegend(filteredData);
}

function renderMap(data) {
  if (!data || !map || !markersCluster) return;
  markersCluster.clearLayers();
  data.forEach((row) => {
    let coordinates;
    let locationLabel;

    if (row.lieuPoint) {
      coordinates = parseWKTPoint(row.lieuPoint.value);
    }

    if (!coordinates) {
      if (!row.lat || !row.lon) return;
      coordinates = [parseFloat(row.lat.value), parseFloat(row.lon.value)];
    }

    const pays = row.paysLabel ? row.paysLabel.value : "Lieu inconnu";
    const lieu = row.lieuLabel ? row.lieuLabel.value : null;
    if (lieu && lieu !== pays) {
      locationLabel = `${lieu}, ${pays}`;
    } else {
      locationLabel = pays;
    }

    const nom = row.politicienLabel.value;
    const date = row.dateRaw.value;
    const isGuerre = row.guerreLabel ? true : false;
    const guerre = row.guerreLabel ? row.guerreLabel.value : "";
    const color = getColor(nom);
    
    const detailHtml = row.detail 
      ? `ℹ️ ${row.detail.value}<br>` 
      : "";
      
    const customIcon = L.divIcon({
      className: "custom-marker",
      html: `<div style="background-color:${color}; width:100%; height:100%; border-radius:50%;"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });
    
    const marker = L.marker(coordinates, { icon: customIcon }).bindPopup(`
                <strong style="color: ${color}">${nom}</strong><br>
                📍 ${locationLabel}<br> 
                ${detailHtml}
                📅 ${date}<br>
                ${isGuerre ? "⚠️ <b>Zone de guerre</b><br>" + guerre : ""}
              `);
    markersCluster.addLayer(marker);
  });
}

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

document.addEventListener("DOMContentLoaded", async () => {
  initMap();
  const [deplacementsData, personnesData] = await Promise.all([
    fetchGraphDBData(SPARQL_QUERY_DEPLACEMENTS, "Déplacements"),
    fetchGraphDBData(SPARQL_QUERY_PERSONNES, "Personnes"),
  ]);
  if (deplacementsData) {
    allDeplacementsData = deplacementsData;
    renderBarChart(deplacementsData);
    initFilters();
    updateView();
  }
  if (personnesData) {
    renderPersonneTimeline(personnesData);
  }
});