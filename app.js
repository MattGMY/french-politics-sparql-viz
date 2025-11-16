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

const COORDS_FRANCE = { lat: 47, lon: 2 };
const CO2_FACTOR_PER_KM = 0.175;

function getColor(name) {
  for (let key in colors) {
    if (name.includes(key) || key.includes(name)) return colors[key];
  }
  return colors["Autre"];
}

//Calcule la distance (en km) entre deux points GPS (formule Haversine).
function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * SPARQL Queries
 */
const SPARQL_QUERY_DEPLACEMENTS = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX edp: <https://cours.iut-orsay.fr/evolutions-deplacements-politiques/>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>

SELECT 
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
    ?deplacement rdf:type       edp:Déplacement ;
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
        ?guerre     rdf:type    edp:Guerre ;
                    rdfs:label  ?guerreLabel ;
                    edp:lieu    ?shrPays .
        
        ?guerre edp:dateDebut ?debut .
        ?guerre edp:dateFin ?fin .
        
        # transforme les date de jj/mm/aaaa en aaaa-mm-jj pour comparaison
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
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>

SELECT 
    ?personneLabel ?image ?dateDebut ?dateFin 
    ?personneRemplacéLabel ?roleLabel ?personneWikidataURL
    (GROUP_CONCAT(DISTINCT ?pl; SEPARATOR=", ") AS ?partis)
    (COUNT(DISTINCT ?deplacement) AS ?nbDeplacements) # NOUVELLE LIGNE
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
    
    OPTIONAL {
        ?personne edp:partie ?parti .
        ?parti rdfs:label ?pl .
    }

    OPTIONAL {
        ?deplacement rdf:type edp:Déplacement ;
                     edp:personnalité ?personne .
    }
}
GROUP BY ?personneLabel ?image ?dateDebut ?dateFin ?personneRemplacéLabel ?roleLabel ?personneWikidataURL
ORDER BY ?dateDebut
`;

/**
 * Fetch les données GraphDB
 */
async function fetchGraphDBData(query, queryName) {
  const url =
    GRAPHDB_ENDPOINT + "?query=" + encodeURIComponent(query) + "&format=json";
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/sparql-results+json" },
    });
    if (!response.ok) throw new Error(`Erreur HTTP: ${response.status}`);
    const data = await response.json();
    return data.results.bindings;
  } catch (error) {
    console.error(`ERREUR DE CONNEXION (${queryName}):`, error);
    if (error.message.includes("CORS"))
      alert("ERREUR : Connexion à GraphDB bloquée (CORS).");
    return null;
  }
}

/**
 * Graphique BarChart
 */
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

/**
 * Timeline Personnes
 */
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
    const partis = item.partis ? item.partis.value : null;

    const partisHtml = partis
      ? `<p class="parti"><strong>Parti :</strong> ${partis}</p>`
      : "";

    const nbDeplacements = item.nbDeplacements
      ? parseInt(item.nbDeplacements.value, 10)
      : 0;
    const labelDeplacement =
      nbDeplacements > 1 ? "déplacements" : "déplacement";
    const deplacementsHtml = `<p class="deplacements"><strong>${nbDeplacements}</strong> ${labelDeplacement}</p>`;

    const url = item.personneWikidataURL
      ? item.personneWikidataURL.value
      : null;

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
                      ${partisHtml}
                      ${deplacementsHtml} <p class="dates">${debut} - ${fin}</p>
                      ${remplace}
                  </div>
                `;
  });
}

/**
 * Graph Map
 */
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
      warMatch = guerre === null;
    } else if (selectedWar === "WarOnly") {
      warMatch = guerre !== null;
    } else {
      warMatch = guerre === selectedWar;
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

    const detailHtml = row.detail ? `ℹ️ ${row.detail.value}<br>` : "";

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

/**
 * Cartes stats
 */
function renderStatsCards(deplacementsData, personnesData) {
  if (
    !deplacementsData ||
    !personnesData ||
    deplacementsData.length === 0 ||
    personnesData.length === 0
  ) {
    return;
  }

  const totalDeplacements = deplacementsData.length;
  const totalPersonnes = personnesData.length;

  const avgPerPerson = (totalDeplacements / totalPersonnes).toFixed(1);
  document.getElementById("stat-avg-person").textContent = avgPerPerson;

  const years = new Set(
    deplacementsData
      .map((d) => {
        const match = d.dateRaw.value.match(/\d{4}/);
        return match ? match[0] : null;
      })
      .filter((year) => year && !isNaN(year) && year > 1940 && year < 2030)
  );
  const nbUniqueYears = years.size;

  // eviter division par zero
  if (nbUniqueYears === 0) {
    document.getElementById("stat-avg-year").textContent = "0";
    document.getElementById("stat-war-trips-avg").textContent = "0";
    document.getElementById("stat-co2-avg").textContent = "0";
    return;
  }

  const avgPerYear = (totalDeplacements / nbUniqueYears).toFixed(1);
  document.getElementById("stat-avg-year").textContent = avgPerYear;

  const warTrips = deplacementsData.filter(
    (d) => d.guerreLabel && d.guerreLabel.value
  ).length;
  const avgWarTripsPerYear = (warTrips / nbUniqueYears).toFixed(1);
  document.getElementById("stat-war-trips-avg").textContent =
    avgWarTripsPerYear;

  let totalCO2_kg = 0;

  const internationalFlights = deplacementsData.filter(
    (d) => d.paysLabel.value !== "France" && d.lat && d.lon
  );

  let totalDistanceKm = 0;
  internationalFlights.forEach((flight) => {
    try {
      const destLat = parseFloat(flight.lat.value);
      const destLon = parseFloat(flight.lon.value);

      const distance = getDistance(
        COORDS_FRANCE.lat,
        COORDS_FRANCE.lon,
        destLat,
        destLon
      );
      totalDistanceKm += distance * 2; // Aller-retour
    } catch (e) {}
  });

  totalCO2_kg = totalDistanceKm * CO2_FACTOR_PER_KM;

  const avgCO2_per_year_tonnes = totalCO2_kg / 1000 / nbUniqueYears;

  document.getElementById("stat-co2-avg").textContent =
    avgCO2_per_year_tonnes.toFixed(1);
}

/**
 * Graphe BarChart Guerre/Paix
 */
function processDataForWarChart(data) {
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
      if (!countsPerYear[year]) {
        countsPerYear[year] = { war: 0, peace: 0 };
      }

      const isWarTrip = item.guerreLabel && item.guerreLabel.value;

      if (isWarTrip) {
        countsPerYear[year].war++;
      } else {
        countsPerYear[year].peace++;
      }
    }
  });

  const sortedYears = Object.keys(countsPerYear).sort();

  return {
    labels: sortedYears,
    warData: sortedYears.map((year) => countsPerYear[year].war),
    peaceData: sortedYears.map((year) => countsPerYear[year].peace),
  };
}

function renderWarPeaceChart(data) {
  if (!data) return;
  const { labels, warData, peaceData } = processDataForWarChart(data);
  const ctx = document.getElementById("warPeaceChart").getContext("2d");
  const textColor = "#000000";

  new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Voyages en zone de guerre",
          data: warData,
          backgroundColor: "#c62828",
        },
        {
          label: "Voyages en zone de paix",
          data: peaceData,
          backgroundColor: "#1565c0",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          stacked: true,
          beginAtZero: true,
          title: { display: true, text: "Nombre de voyages", color: textColor },
          ticks: { color: textColor },
        },
        x: {
          stacked: true,
          title: { display: true, text: "Année", color: textColor },
          ticks: { color: textColor },
        },
      },
      plugins: {
        legend: {
          labels: { color: textColor },
        },
        tooltip: {
          mode: "index",
        },
      },
    },
  });
}

/**
 * Graphe BarChart Focus Pays
 */
function processDataForFocusChart(deplacementsData, personnesData) {
  const dirigeants = personnesData.map((p) => p.personneLabel.value);
  const paysCounts = {};
  deplacementsData.forEach((d) => {
    const pays = d.paysLabel.value;
    paysCounts[pays] = (paysCounts[pays] || 0) + 1;
  });

  const top5Pays = Object.entries(paysCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([pays]) => pays);

  const datasets = {};
  const categories = [...top5Pays, "Autre"];
  categories.forEach((cat) => {
    datasets[cat] = new Array(dirigeants.length).fill(0);
  });

  deplacementsData.forEach((d) => {
    const politicien = d.politicienLabel.value;
    let pays = d.paysLabel.value;

    const dirigeantIndex = dirigeants.indexOf(politicien);
    if (dirigeantIndex === -1) return;

    if (!top5Pays.includes(pays)) {
      pays = "Autre";
    }
    datasets[pays][dirigeantIndex]++;
  });

  const chartJSDatasets = Object.keys(datasets).map((pays, index) => {
    const colors = [
      "#2e7d32",
      "#0d47a1",
      "#c62828",
      "#e65100",
      "#6a1b9a",
      "#757575",
    ];
    return {
      label: pays,
      data: datasets[pays],
      backgroundColor: colors[index % colors.length],
    };
  });

  return {
    labels: dirigeants,
    datasets: chartJSDatasets,
  };
}

function renderFocusChart(deplacementsData, personnesData) {
  if (!deplacementsData || !personnesData) return;

  const { labels, datasets } = processDataForFocusChart(
    deplacementsData,
    personnesData
  );
  const ctx = document.getElementById("focusPaysChart").getContext("2d");
  const textColor = "#000000";

  new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          stacked: true,
          ticks: { color: textColor },
        },
        y: {
          display: false,
          stacked: true,
          ticks: {
            color: textColor,
            callback: function (value, index, values) {
              let total = 0;
              for (const dataset of datasets) {
                total += dataset.data[index];
              }
              if (total === 0) return "0%";
              return ((value / total) * 100).toFixed(0) + "%";
            },
          },
          title: {
            display: false,
            text: "Proportion des voyages",
            color: textColor,
          },
        },
      },
      plugins: {
        legend: {
          labels: { color: textColor },
        },
        tooltip: {
          mode: "index",
          callbacks: {
            label: function (context) {
              let label = context.dataset.label || "";
              let value = context.raw;

              let total = 0;
              context.chart.data.datasets.forEach((d) => {
                total += d.data[context.dataIndex];
              });

              const percentage = ((value / total) * 100).toFixed(1);
              return ` ${label}: ${value} voyages (${percentage}%)`;
            },
          },
        },
      },
    },
  });
}

/**
 * Graphe BarChart Distance Totale
 */
function processDataForDistanceChart(data) {
  const distancePerPerson = {};

  const internationalFlights = data.filter(
    (d) => d.paysLabel.value !== "France" && d.lat && d.lon
  );

  internationalFlights.forEach((flight) => {
    try {
      const nom = flight.politicienLabel.value;
      const destLat = parseFloat(flight.lat.value);
      const destLon = parseFloat(flight.lon.value);

      if (isNaN(destLat) || isNaN(destLon)) return;

      const distance = getDistance(
        COORDS_FRANCE.lat,
        COORDS_FRANCE.lon,
        destLat,
        destLon
      );
      const roundTripDistance = distance * 2;

      if (!distancePerPerson[nom]) {
        distancePerPerson[nom] = 0;
      }
      distancePerPerson[nom] += roundTripDistance;
    } catch (e) {}
  });

  const sortedData = Object.entries(distancePerPerson)
    .map(([name, distance]) => ({ name, distance }))
    .sort((a, b) => b.distance - a.distance);

  return {
    labels: sortedData.map((item) => item.name),
    values: sortedData.map((item) => item.distance.toFixed(0)),
  };
}

function renderDistanceChart(data) {
  if (!data) return;
  const { labels, values } = processDataForDistanceChart(data);
  const ctx = document.getElementById("distanceChart").getContext("2d");
  const textColor = "#000000";

  new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Distance Totale (km)",
          data: values,
          backgroundColor: "#6a1b9a",
          borderColor: "#ffffff",
          borderWidth: 1,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          title: { display: true, text: "Distance (km)", color: textColor },
          ticks: { color: textColor },
        },
        y: {
          ticks: { color: textColor },
        },
      },
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          callbacks: {
            label: (context) => `${context.raw} km`,
          },
        },
      },
    },
  });
}

/**
 * Main
 */
document.addEventListener("DOMContentLoaded", async () => {
  initMap();
  const [deplacementsData, personnesData] = await Promise.all([
    fetchGraphDBData(SPARQL_QUERY_DEPLACEMENTS, "Déplacements"),
    fetchGraphDBData(SPARQL_QUERY_PERSONNES, "Personnes"),
  ]);

  if (deplacementsData) {
    allDeplacementsData = deplacementsData;
    renderWarPeaceChart(deplacementsData);
    initFilters();
    updateView();
  }
  if (personnesData) {
    renderPersonneTimeline(personnesData);
  }
  if (deplacementsData && personnesData) {
    renderStatsCards(allDeplacementsData, personnesData);
    renderFocusChart(allDeplacementsData, personnesData);
    renderDistanceChart(allDeplacementsData);
  }
});
