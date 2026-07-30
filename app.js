// Atlanta Food Pantry Locator Application Logic
// Built using Leaflet.js, OpenStreetMap, and Vanilla JS

// --- Configuration & Constants ---
const ATLANTA_COORDS = [33.7490, -84.3880];
const DEFAULT_CSV_PATH = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQhGYs-mekyXrFy1CKrCR7rOD6I6Xf4EHG2xNln1pujm7O3jAx-wmcZlkyWWda7mVFLNLdDIJZmqVb8/pub?gid=1900840497&single=true&output=csv';
const LOCAL_FALLBACK_PATH = 'sample_data.csv';

// Pre-defined coordinates for Atlanta Zip Codes to enable smart centering
const ZIP_COORDINATES = {
  '30021': [33.8085, -84.2388], // Clarkston
  '30303': [33.7531, -84.3898], // Downtown
  '30305': [33.8252, -84.3888], // Buckhead
  '30306': [33.7857, -84.3541], // Virginia-Highland / Druid Hills
  '30307': [33.7667, -84.3333], // Inman Park / Candler Park / Edgewood
  '30308': [33.7712, -84.3855], // Midtown East
  '30309': [33.7900, -84.3900], // Midtown West / Ansley Park
  '30310': [33.7258, -84.4178], // West End
  '30311': [33.7239, -84.4647], // Cascade Road area
  '30312': [33.7388, -84.3726], // Grant Park / Sweet Auburn
  '30313': [33.7628, -84.3980], // Castleberry Hill / Downtown West
  '30314': [33.7561, -84.4258], // Vine City / Ashby
  '30315': [33.7088, -84.3831], // Lakewood / South Atlanta
  '30316': [33.7232, -84.3323], // East Atlanta / Cabbagetown
  '30318': [33.7842, -84.4222], // West Midtown / Howell Mill
  '30319': [33.8643, -84.3370], // Brookhaven
  '30324': [33.8172, -84.3644], // Piedmont Heights
  '30326': [33.8471, -84.3639], // Buckhead / Lenox
  '30327': [33.8550, -84.4400], // Sandy Springs West
  '30328': [33.9312, -84.3801], // Sandy Springs North
  '30329': [33.8248, -84.3298], // Toco Hills / Emory
  '30331': [33.7000, -84.5300], // Greenbriar
  '30339': [33.8752, -84.4691], // Vinings
  '30340': [33.8988, -84.2647], // Doraville
  '30341': [33.8968, -84.2882], // Chamblee
  '30342': [33.8778, -84.3742], // Sandy Springs East
  '30344': [33.6625, -84.4475], // East Point
  '30354': [33.6705, -84.3622]  // Hapeville
};

// --- Application State ---
let state = {
  pantries: [],          // Raw list of pantries from CSV
  headers: [],           // All columns parsed from CSV
  latKey: 'lat',         // Key holding latitude
  lngKey: 'lng',         // Key holding longitude
  activeFilters: {},     // Key-value map of current filters, e.g. { Type: 'Food Pantry' }
  activeDays: [],        // Checked days for filtering
  activeHours: [],       // Checked hours/slots for filtering
  searchZip: '',         // Current zip code searched
  searchName: '',        // Current name search term
  searchCenter: null,    // Coords of current zip search center [lat, lng]
  searchRadius: 3.5,     // Miles radius for highlighting nearby pantries
  csvUrl: localStorage.getItem('food_pantry_csv_url') || DEFAULT_CSV_PATH
};

// --- Leaflet Map Global Reference ---
let map;
let markerLayer;

// --- DOM References ---
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const zipSearchInput = document.getElementById('zip-search');
const searchBtn = document.getElementById('search-btn');
const clearSearchBtn = document.getElementById('clear-search');
const searchFeedback = document.getElementById('search-feedback');
const statsCounter = document.querySelector('#stats-counter .count-num');
const filtersContainer = document.getElementById('filters-container');
const resetFiltersBtn = document.getElementById('reset-filters');
const settingsToggle = document.getElementById('settings-toggle');
const settingsContent = document.getElementById('settings-content');
const csvUrlInput = document.getElementById('csv-url-input');
const loadUrlBtn = document.getElementById('load-url-btn');
const resetUrlBtn = document.getElementById('reset-url-btn');
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toast-message');
const toastClose = document.getElementById('toast-close');

// --- Helper: HTML Sanitization ---
function sanitize(str) {
  if (!str) return '';
  return str.toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

// --- Helper: Distance Calculation (Haversine Formula) ---
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 3958.8; // Radius of the Earth in miles
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c; // Distance in miles
}

// --- Helper: CSV String Parser ---
// Handles commas embedded inside quotes and escaped quotes ("")
function parseCSV(text) {
  const lines = [];
  let row = [""];
  let inQuotes = false;
  
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i+1];
    
    if (c === '"') {
      if (inQuotes && next === '"') {
        // Escaped quote: "" inside a quoted string
        row[row.length - 1] += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      row.push("");
    } else if ((c === '\r' || c === '\n') && !inQuotes) {
      if (c === '\r' && next === '\n') {
        i++;
      }
      lines.push(row);
      row = [""];
    } else {
      row[row.length - 1] += c;
    }
  }
  
  if (row.length > 1 || row[0] !== "") {
    lines.push(row);
  }
  
  if (lines.length === 0) return { headers: [], data: [] };
  
  const headers = lines[0].map(h => h.trim());
  const data = [];
  
  for (let i = 1; i < lines.length; i++) {
    const rowData = lines[i];
    if (rowData.length < headers.length || (rowData.length === 1 && rowData[0] === "")) continue;
    
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = rowData[j] ? rowData[j].trim() : "";
    }
    // Add a unique ID to each row for references
    obj._id = `pantry-${i}`;
    data.push(obj);
  }
  
  return { headers, data };
}

// --- Notification Toast Manager ---
let toastTimeout;
function showToast(message, isError = false) {
  clearTimeout(toastTimeout);
  toastMessage.textContent = message;
  
  if (isError) {
    toast.style.borderLeft = "4px solid var(--accent-red)";
  } else {
    toast.style.borderLeft = "4px solid var(--primary)";
  }
  
  toast.classList.remove('hidden');
  
  // Auto-hide after 5 seconds
  toastTimeout = setTimeout(() => {
    toast.classList.add('hidden');
  }, 5000);
}

// --- Initialize Leaflet Map ---
function initMap() {
  map = L.map('map', { 
    zoomControl: false,
    maxZoom: 18,
    minZoom: 9
  }).setView(ATLANTA_COORDS, 11);

  // Standard OSM Tiles
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  // Zoom control in a less obtrusive position
  L.control.zoom({ position: 'topright' }).addTo(map);

  markerLayer = L.layerGroup().addTo(map);
}

// --- Identify Coordinate Headers dynamically ---
function identifyCoordinates() {
  state.latKey = null;
  state.lngKey = null;

  for (const header of state.headers) {
    const norm = header.toLowerCase().trim();
    if (norm === 'lat' || norm === 'latitude' || norm === 'y' || norm === 'latitude_deg') {
      state.latKey = header;
    }
    if (norm === 'lng' || norm === 'lon' || norm === 'longitude' || norm === 'x' || norm === 'longitude_deg') {
      state.lngKey = header;
    }
  }

  if (!state.latKey || !state.lngKey) {
    console.warn("Could not match standard latitude/longitude column headers. Reverting to default indices.");
    // Fallback: look for coordinates in data if possible
    state.latKey = state.headers.find(h => h.toLowerCase().includes('lat')) || state.headers[state.headers.length - 2];
    state.lngKey = state.headers.find(h => h.toLowerCase().includes('lng') || h.toLowerCase().includes('lon')) || state.headers[state.headers.length - 1];
  }
}

// --- Fetch and Load CSV Data ---
async function loadData() {
  try {
    filtersContainer.innerHTML = '<div class="loading-placeholder">Loading filters...</div>';
    
    const response = await fetch(state.csvUrl);
    if (!response.ok) {
      throw new Error(`Failed to load data source (${response.status})`);
    }
    
    const text = await response.text();
    const { headers, data } = parseCSV(text);
    
    if (headers.length === 0 || data.length === 0) {
      throw new Error("CSV data is empty or invalid.");
    }
    
    state.headers = headers;
    state.pantries = data;
    
    identifyCoordinates();
    
    // Reset filters
    state.activeFilters = {};
    state.activeDays = [];
    state.activeHours = [];
    
    renderCheckboxFilters();
    generateFilterUI();
    applyFiltersAndReplot();
    
    csvUrlInput.value = state.csvUrl === DEFAULT_CSV_PATH ? "" : state.csvUrl;
    
    if (state.csvUrl !== DEFAULT_CSV_PATH) {
      showToast("Data source loaded successfully!");
    }
    
  } catch (error) {
    console.error("Error loading CSV:", error);
    showToast(`Error loading sheet: ${error.message}. Using default dataset.`, true);
    
    // Fallback to default data source or local fallback if remote load fails
    if (state.csvUrl !== DEFAULT_CSV_PATH) {
      state.csvUrl = DEFAULT_CSV_PATH;
      localStorage.setItem('food_pantry_csv_url', DEFAULT_CSV_PATH);
      loadData();
    } else if (state.csvUrl !== LOCAL_FALLBACK_PATH) {
      state.csvUrl = LOCAL_FALLBACK_PATH;
      loadData();
    }
  }
}

// --- Render Days and Hours Checkbox Filters ---
function renderCheckboxFilters() {
  const daysContainer = document.getElementById('days-checkboxes-container');
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  daysContainer.innerHTML = '';
  
  days.forEach(day => {
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-checkbox-btn';
    
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `day-${day}`;
    input.value = day;
    input.className = 'day-checkbox';
    if (state.activeDays.includes(day)) {
      input.checked = true;
    }
    
    const label = document.createElement('label');
    label.setAttribute('for', `day-${day}`);
    label.className = 'day-pill';
    label.textContent = day;
    
    input.addEventListener('change', (e) => {
      if (e.target.checked) {
        state.activeDays.push(day);
      } else {
        state.activeDays = state.activeDays.filter(d => d !== day);
      }
      applyFiltersAndReplot();
    });
    
    wrapper.appendChild(input);
    wrapper.appendChild(label);
    daysContainer.appendChild(wrapper);
  });
  
  const hoursContainer = document.getElementById('hours-checkboxes-container');
  const hoursSlots = ['Early Morning', 'Morning', 'Midday', 'Afternoon', 'Evening', 'By Appointment'];
  hoursContainer.innerHTML = '';
  
  hoursSlots.forEach(slot => {
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-checkbox-btn';
    
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `hour-${slot.replace(/\s+/g, '-')}`;
    input.value = slot;
    input.className = 'hour-checkbox';
    if (state.activeHours.includes(slot)) {
      input.checked = true;
    }
    
    const label = document.createElement('label');
    label.setAttribute('for', `hour-${slot.replace(/\s+/g, '-')}`);
    label.className = 'hour-pill';
    label.textContent = slot;
    
    input.addEventListener('change', (e) => {
      if (e.target.checked) {
        state.activeHours.push(slot);
      } else {
        state.activeHours = state.activeHours.filter(h => h !== slot);
      }
      applyFiltersAndReplot();
    });
    
    wrapper.appendChild(input);
    wrapper.appendChild(label);
    hoursContainer.appendChild(wrapper);
  });
}

// --- Generate Filters UI dynamically ---
function generateFilterUI() {
  filtersContainer.innerHTML = '';
  
  // Exclude keys that are unique text, geo, or custom checkboxes columns
  const excludedKeys = [
    'food pantry name', 'name', 'address', 'lat', 'lng', 'latitude', 'longitude', 
    'phone number', 'phone', 'tel', 'telephone', 'email address', 'email', 'website', 'url', 'link', 
    'hours (plus specifics)', 'hours', 'food source', 'food provided', 'qualifications needed', 'qualifications',
    'documents needed (id needed?)', 'documents needed', 'id needed',
    'attendance limit? (day, week, month)', 'attendance limit (day, week, month)', 'attendance limit',
    'break (summer, month, year)', 'break', 'notes',
    'days', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun',
    'early morning', 'morning', 'midday', 'afternoon', 'evening', 'by appointment',
    '_id'
  ];
  
  // Filters we want to render
  const filterColumns = state.headers.filter(header => {
    const norm = header.toLowerCase().trim();
    // Exclude if explicitly in list, or if it matches coordinate key
    return !excludedKeys.includes(norm) && header !== state.latKey && header !== state.lngKey;
  });

  if (filterColumns.length === 0) {
    filtersContainer.innerHTML = '<div class="loading-placeholder">No additional filterable categories found.</div>';
    return;
  }

  filterColumns.forEach(column => {
    // Get unique sorted values for this column
    const uniqueValues = [...new Set(state.pantries.map(p => p[column]))]
      .map(v => v ? v.trim() : '')
      .filter(v => v !== '')
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    if (uniqueValues.length === 0) return; // Skip columns with no valid values

    // Create dropdown group
    const filterGroup = document.createElement('div');
    filterGroup.className = 'filter-group';
    
    const label = document.createElement('label');
    label.setAttribute('for', `filter-${column}`);
    // Human-readable column name (replace underscores with spaces)
    label.textContent = column.replace(/_/g, ' ');
    
    const selectWrapper = document.createElement('div');
    selectWrapper.className = 'select-wrapper';
    
    const select = document.createElement('select');
    select.id = `filter-${column}`;
    select.dataset.column = column;
    
    // All Option
    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = `All ${column.replace(/_/g, ' ')}`;
    select.appendChild(allOption);
    
    // Dynamic Options
    uniqueValues.forEach(val => {
      const option = document.createElement('option');
      option.value = val;
      option.textContent = val;
      select.appendChild(option);
    });
    
    // Restore selection if key exists in activeFilters
    if (state.activeFilters[column]) {
      select.value = state.activeFilters[column];
    }
    
    // Event listener
    select.addEventListener('change', (e) => {
      const col = e.target.dataset.column;
      const val = e.target.value;
      
      if (val === '') {
        delete state.activeFilters[col];
      } else {
        state.activeFilters[col] = val;
      }
      
      applyFiltersAndReplot();
    });
    
    selectWrapper.appendChild(select);
    filterGroup.appendChild(label);
    filterGroup.appendChild(selectWrapper);
    filtersContainer.appendChild(filterGroup);
  });
}

// --- Render Popup Content dynamically ---
function makePopupContent(pantry) {
  let html = `<div class="pantry-popup">`;
  
  // Header section
  const nameVal = pantry.Name || pantry.name || pantry[state.headers[0]] || 'Food Pantry';
  const addressVal = pantry.Address || pantry.address || 'No Address Provided';
  
  html += `
    <div class="pantry-popup-header">
      <h3 class="pantry-popup-title">${sanitize(nameVal)}</h3>
      <p class="popup-value" style="font-size: 0.8rem; margin-top: 4px; color: var(--text-muted);">${sanitize(addressVal)}</p>
  `;
  
  // Render sub-badges if columns like Type or Status exist
  const typeVal = pantry.Type || pantry.type;
  if (typeVal) {
    html += `<span class="pantry-popup-type">${sanitize(typeVal)}</span>`;
  }
  html += `</div><div class="pantry-popup-grid">`;
  
  // 1. Render Days Available (compiled list of TRUE day columns)
  const dayAbbrs = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayMapping = {
    'Mon': 'Monday',
    'Tue': 'Tuesday',
    'Wed': 'Wednesday',
    'Thu': 'Thursday',
    'Fri': 'Friday',
    'Sat': 'Saturday',
    'Sun': 'Sunday'
  };
  const activeDaysList = [];
  dayAbbrs.forEach(abbr => {
    const val = pantry[abbr];
    if (val && (val.toString().toLowerCase() === 'true' || val === true || val.toString() === '1')) {
      activeDaysList.push(dayMapping[abbr]);
    }
  });
  
  if (activeDaysList.length > 0) {
    html += `
      <div class="pantry-popup-row">
        <span class="popup-label">Days Available</span>
        <span class="popup-value">${sanitize(activeDaysList.join(', '))}</span>
      </div>
    `;
  }
  
  // 2. Render Hours Available (compiled list of TRUE hour slot columns)
  const hourSlots = ['Early Morning', 'Morning', 'Midday', 'Afternoon', 'Evening', 'By Appointment'];
  const activeHoursList = [];
  hourSlots.forEach(slot => {
    const val = pantry[slot];
    if (val && (val.toString().toLowerCase() === 'true' || val === true || val.toString() === '1')) {
      activeHoursList.push(slot);
    }
  });
  
  if (activeHoursList.length > 0) {
    html += `
      <div class="pantry-popup-row">
        <span class="popup-label">Hours Available</span>
        <span class="popup-value">${sanitize(activeHoursList.join(', '))}</span>
      </div>
    `;
  }
  
  // 3. Render all other columns dynamically (excluding geo, name, address, type, and day/hour checkboxes)
  const skipHeaders = [
    'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun',
    'early morning', 'morning', 'midday', 'afternoon', 'evening', 'by appointment',
    'days', 'name', 'address', 'type', 'lat', 'lng', 'latitude', 'longitude', '_id'
  ];
  
  state.headers.forEach(header => {
    const norm = header.toLowerCase().trim();
    const value = pantry[header];
    
    // Skip coordinates, name, address, type, and already handled checkboxes
    if (
      header === state.latKey || 
      header === state.lngKey || 
      skipHeaders.includes(norm) ||
      !value
    ) {
      return;
    }
    
    html += `<div class="pantry-popup-row">`;
    html += `<span class="popup-label">${sanitize(header.replace(/_/g, ' '))}</span>`;
    
    if (norm === 'website' || norm === 'url' || norm === 'link' || value.startsWith('http')) {
      const url = value.startsWith('http') ? value : `https://${value}`;
      html += `<span class="popup-value"><a href="${sanitize(url)}" target="_blank" rel="noopener noreferrer">Visit Website ↗</a></span>`;
    } else if (norm === 'status') {
      const statusClass = value.toLowerCase();
      let badgeClass = 'unknown';
      if (statusClass.includes('open')) badgeClass = 'open';
      else if (statusClass.includes('close')) badgeClass = 'closed';
      else if (statusClass.includes('appoint')) badgeClass = 'appointment';
      else if (statusClass.includes('season')) badgeClass = 'seasonal';
      
      html += `<span class="popup-value"><span class="status-badge ${badgeClass}">${sanitize(value)}</span></span>`;
    } else {
      html += `<span class="popup-value">${sanitize(value)}</span>`;
    }
    
    html += `</div>`;
  });
  
  // Add distance in search mode
  if (state.searchCenter) {
    const lat = parseFloat(pantry[state.latKey]);
    const lng = parseFloat(pantry[state.lngKey]);
    if (!isNaN(lat) && !isNaN(lng)) {
      const dist = calculateDistance(state.searchCenter[0], state.searchCenter[1], lat, lng);
      html += `
        <div class="pantry-popup-row horizontal">
          <span class="popup-label" style="color: var(--primary);">Distance</span>
          <span class="popup-value" style="font-weight: 700; color: var(--primary-dark);">${dist.toFixed(1)} miles away</span>
        </div>
      `;
    }
  }
  
  html += `</div></div>`;
  return html;
}

// --- Filter Pantries & Re-plot Markers ---
function applyFiltersAndReplot() {
  markerLayer.clearLayers();
  
  let matchCount = 0;
  const bounds = L.latLngBounds();
  
  state.pantries.forEach(pantry => {
    // 1. Check dynamic filters
    let passesFilters = true;
    for (const [column, selectedValue] of Object.entries(state.activeFilters)) {
      if (pantry[column] !== selectedValue) {
        passesFilters = false;
        break;
      }
    }
    
    // Check Days filters (ANY checked day is TRUE)
    if (passesFilters && state.activeDays.length > 0) {
      let matchesAnyDay = false;
      for (const day of state.activeDays) {
        const val = pantry[day];
        if (val && (val.toLowerCase() === 'true' || val === true || val === '1')) {
          matchesAnyDay = true;
          break;
        }
      }
      if (!matchesAnyDay) {
        passesFilters = false;
      }
    }
    
    // Check Hours filters (ANY checked hour slot is TRUE)
    if (passesFilters && state.activeHours.length > 0) {
      let matchesAnyHour = false;
      for (const slot of state.activeHours) {
        const val = pantry[slot];
        if (val && (val.toLowerCase() === 'true' || val === true || val === '1')) {
          matchesAnyHour = true;
          break;
        }
      }
      if (!matchesAnyHour) {
        passesFilters = false;
      }
    }
    
    // Check Name search filter (case-insensitive partial match)
    if (passesFilters && state.searchName) {
      const nameVal = pantry.Name || pantry.name || pantry[state.headers[0]] || '';
      if (!nameVal.toLowerCase().includes(state.searchName)) {
        passesFilters = false;
      }
    }
    
    if (!passesFilters) return;
    
    // 2. Coordinates
    const lat = parseFloat(pantry[state.latKey]);
    const lng = parseFloat(pantry[state.lngKey]);
    
    if (isNaN(lat) || isNaN(lng)) return;
    
    matchCount++;
    
    // 3. Highlight Check (Zip Code proximity)
    let isHighlighted = false;
    if (state.searchCenter) {
      const distance = calculateDistance(state.searchCenter[0], state.searchCenter[1], lat, lng);
      if (distance <= state.searchRadius) {
        isHighlighted = true;
      }
    }
    
    // Create Custom HTML Pin Icon
    const iconHtml = `<div class="marker-pin"></div>`;
    const markerIcon = L.divIcon({
      className: `custom-marker ${isHighlighted ? 'highlighted' : ''}`,
      html: iconHtml,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -15]
    });
    
    // Create and plot marker
    const marker = L.marker([lat, lng], { icon: markerIcon });
    
    // Bind Popup
    marker.bindPopup(makePopupContent(pantry), {
      autoPanPadding: L.point(20, 100),
      className: 'custom-popup'
    });
    
    markerLayer.addLayer(marker);
    bounds.extend([lat, lng]);
  });
  
  // Update stats display
  statsCounter.textContent = matchCount;
  
  // Fit map view to pins if we have coordinates
  if (matchCount > 0 && !state.searchCenter) {
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
  }
}

// --- Handler: Search (Zip Code or Pantry Name) ---
async function performZipSearch() {
  const input = zipSearchInput.value.trim();
  
  if (input === "") {
    clearZipSearch();
    return;
  }
  
  clearSearchBtn.classList.remove('hidden');
  
  // Detect if the input is a 5-digit zip code
  const isZipCode = /^\d{5}$/.test(input);
  
  if (isZipCode) {
    // --- ZIP CODE PROXIMITY SEARCH FLOW ---
    state.searchZip = input;
    state.searchName = ''; // Clear name search filter
    
    let centerCoords = null;
    
    // 1. Look up in pre-defined coordinate dictionary
    if (ZIP_COORDINATES[input]) {
      centerCoords = ZIP_COORDINATES[input];
    } else {
      // 2. Scan dataset for an exact zip code column match
      const matchingPantry = state.pantries.find(p => {
        for (const [key, value] of Object.entries(p)) {
          if (key.toLowerCase().includes('zip') || key.toLowerCase().includes('postal')) {
            if (value.trim() === input) return true;
          }
        }
        return false;
      });
      
      if (matchingPantry) {
        const lat = parseFloat(matchingPantry[state.latKey]);
        const lng = parseFloat(matchingPantry[state.lngKey]);
        if (!isNaN(lat) && !isNaN(lng)) {
          centerCoords = [lat, lng];
        }
      }
    }
    
    // 3. Fallback: Call free Nominatim Geocoding API if not found locally
    if (!centerCoords) {
      searchFeedback.classList.remove('hidden', 'success', 'error');
      searchFeedback.textContent = "Searching coordinates online...";
      try {
        const url = `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(input)}&country=US&format=json`;
        const response = await fetch(url, {
          headers: {
            'Accept-Language': 'en'
          }
        });
        if (response.ok) {
          const results = await response.json();
          if (results && results.length > 0) {
            const lat = parseFloat(results[0].lat);
            const lon = parseFloat(results[0].lon);
            if (!isNaN(lat) && !isNaN(lon)) {
              centerCoords = [lat, lon];
            }
          }
        }
      } catch (err) {
        console.error("Geocoding API error:", err);
      }
    }
    
    if (centerCoords) {
      state.searchCenter = centerCoords;
      searchFeedback.classList.remove('hidden', 'error');
      searchFeedback.classList.add('success');
      
      // Count how many pantries are in the radius
      let nearbyCount = 0;
      state.pantries.forEach(p => {
        const lat = parseFloat(p[state.latKey]);
        const lng = parseFloat(p[state.lngKey]);
        if (!isNaN(lat) && !isNaN(lng)) {
          const dist = calculateDistance(centerCoords[0], centerCoords[1], lat, lng);
          if (dist <= state.searchRadius) nearbyCount++;
        }
      });
      
      searchFeedback.textContent = `Centered on ${input}. Found ${nearbyCount} pantries within ${state.searchRadius} miles.`;
      
      // Update map view: center on search zip coordinates
      map.setView(centerCoords, 13);
      
      // Replot to update highlighting classes
      applyFiltersAndReplot();
      
      // On Mobile: Collapse sidebar to let user see the map immediately
      if (window.innerWidth <= 768) {
        toggleSidebarState(false);
      }
    } else {
      // If not found in Atlanta coords, dataset, or Nominatim, show error feedback
      searchFeedback.classList.remove('hidden', 'success');
      searchFeedback.classList.add('error');
      searchFeedback.textContent = `Couldn't find location coordinates for zip code "${input}".`;
      state.searchCenter = null;
      applyFiltersAndReplot();
    }
  } else {
    // --- PANTRY NAME FILTER SEARCH FLOW ---
    state.searchName = input.toLowerCase();
    state.searchZip = '';
    state.searchCenter = null; // Disable proximity center
    
    applyFiltersAndReplot();
    
    // Count matches to show helpful feedback
    // Count is determined inside applyFiltersAndReplot via matchCount
    searchFeedback.classList.remove('hidden', 'error');
    searchFeedback.classList.add('success');
    searchFeedback.textContent = `Filtered by name matching: "${input}"`;
    
    // On Mobile: Collapse sidebar to let user see the map immediately
    if (window.innerWidth <= 768) {
      toggleSidebarState(false);
    }
  }
}

// --- Handler: Clear Search ---
function clearZipSearch() {
  zipSearchInput.value = '';
  state.searchZip = '';
  state.searchName = '';
  state.searchCenter = null;
  clearSearchBtn.classList.add('hidden');
  searchFeedback.classList.add('hidden');
  
  applyFiltersAndReplot();
  
  // Zoom out to show all matching pins
  const activeLayers = markerLayer.getLayers();
  if (activeLayers.length > 0) {
    const bounds = L.latLngBounds(activeLayers.map(l => l.getLatLng()));
    map.fitBounds(bounds, { padding: [50, 50] });
  } else {
    map.setView(ATLANTA_COORDS, 11);
  }
}

function resetAllFilters() {
  state.activeFilters = {};
  state.activeDays = [];
  state.activeHours = [];
  
  // Reset select elements
  const selects = filtersContainer.querySelectorAll('select');
  selects.forEach(select => {
    select.value = '';
  });
  
  // Reset checkboxes
  const checkboxes = document.querySelectorAll('.day-checkbox, .hour-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = false;
  });
  
  clearZipSearch();
  applyFiltersAndReplot();
  showToast("All filters and searches have been reset.");
}

// --- Sidebar Toggle Drawer Controller (Mobile & Desktop) ---
function toggleSidebarState(forceState) {
  const isVisible = forceState !== undefined ? forceState : !sidebar.classList.contains('visible');
  
  const iconMenu = sidebarToggle.querySelector('.icon-menu');
  const iconClose = sidebarToggle.querySelector('.icon-close');
  
  if (isVisible) {
    sidebar.classList.add('visible');
    sidebar.classList.remove('hidden');
    iconMenu.classList.add('hidden');
    iconClose.classList.remove('hidden');
  } else {
    sidebar.classList.remove('visible');
    sidebar.classList.add('hidden');
    iconMenu.classList.remove('hidden');
    iconClose.classList.add('hidden');
  }
  
  // Tell Leaflet map to recalculate bounds after sidebar animation transitions
  setTimeout(() => {
    map.invalidateSize();
  }, 350);
}

// --- Setting Panel Accordion Toggle ---
function toggleSettingsPanel() {
  const isHidden = settingsContent.classList.contains('hidden');
  
  if (isHidden) {
    settingsContent.classList.remove('hidden');
    settingsToggle.classList.add('active');
  } else {
    settingsContent.classList.add('hidden');
    settingsToggle.classList.remove('active');
  }
}

// --- Custom CSV URL Update Handlers ---
function applyCustomUrl() {
  const inputUrl = csvUrlInput.value.trim();
  
  if (inputUrl === "") {
    showToast("Please enter a valid Google Sheets URL.", true);
    return;
  }
  
  // Quick URL validation
  try {
    new URL(inputUrl);
  } catch (_) {
    showToast("Invalid URL format. Please double check.", true);
    return;
  }
  
  state.csvUrl = inputUrl;
  localStorage.setItem('food_pantry_csv_url', inputUrl);
  
  // Close settings accordion and reload
  toggleSettingsPanel();
  loadData();
}

function resetToDefaultUrl() {
  state.csvUrl = DEFAULT_CSV_PATH;
  localStorage.removeItem('food_pantry_csv_url');
  csvUrlInput.value = '';
  
  // Close settings accordion and reload
  toggleSettingsPanel();
  loadData();
  showToast("Restored default sample data source.");
}

// --- Event Binding ---
function bindEvents() {
  // Sidebar Toggle triggers
  sidebarToggle.addEventListener('click', () => toggleSidebarState());
  
  // Zip Search actions
  searchBtn.addEventListener('click', performZipSearch);
  zipSearchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') performZipSearch();
  });
  clearSearchBtn.addEventListener('click', clearZipSearch);
  zipSearchInput.addEventListener('input', () => {
    if (zipSearchInput.value.trim() === '') {
      clearSearchBtn.classList.add('hidden');
    } else {
      clearSearchBtn.classList.remove('hidden');
    }
  });

  // Filters Clear trigger
  resetFiltersBtn.addEventListener('click', resetAllFilters);
  
  // Settings Actions
  settingsToggle.addEventListener('click', toggleSettingsPanel);
  loadUrlBtn.addEventListener('click', applyCustomUrl);
  resetUrlBtn.addEventListener('click', resetToDefaultUrl);
  
  // Toast close action
  toastClose.addEventListener('click', () => {
    toast.classList.add('hidden');
  });

  // Adjust sidebar toggle icon states on window resize
  window.addEventListener('resize', () => {
    const isMobile = window.innerWidth <= 768;
    if (!isMobile) {
      // Restore visible sidebar on desktop size
      sidebar.classList.add('visible');
      sidebar.classList.remove('hidden');
    }
  });
}

// --- Application Bootstrap ---
document.addEventListener('DOMContentLoaded', () => {
  initMap();
  bindEvents();
  loadData();
  
  // Initial UI state setup for Mobile
  if (window.innerWidth <= 768) {
    toggleSidebarState(false); // Collapsed on mobile load
  } else {
    toggleSidebarState(true);  // Visible on desktop load
  }
});
