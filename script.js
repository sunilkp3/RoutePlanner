let watchId = null;
let isTracking = false;
let currentNearestStation = null;
let currentNearestStationDistanceMeters = null;
let currentLiveStatus = null; // 'HERE' | 'LEAVING' | 'APPROACHING' | null
let currentStationIndexOnRoute = 0; // Index along currentRoutePath
let lastRouteMovementDirection = null; // 'FORWARD' while moving towards the next route station
let lastRenderedLiveStatusText = '';
let pendingRouteRecoveryIndex = null; // Later route station awaiting a second GPS fix before we jump to it

// Device GPS Motion & Vector Tracking
let lastUserLat = null;
let lastUserLng = null;
let lastGPSFixTime = null;

let fromStationSource = 'live';
let activeView = 'journey';
let currentPanel = 'unselected';
let currentRoutePath = [];
let leafletMap = null;
let leafletLayerGroup = null;
let leafletMapPickLayer = null;
let leafletBaseLayers = null;
let lastLeafletRenderKey = '';
let leafletUserTouched = false;
let leafletProgrammaticFit = false;
let leafletAutoFitRequested = true;

// Track selected mapped station objects for From/To
let mappedFromStation = null;
let mappedToStation = null;
let selectedMapCoordinates = null;

// Track selected departure train schedule index & timestamp
let selectedTrainIndex = 0;
let selectedTrainTimestamp = null;

const JOURNEY_REFRESH_INTERVAL_MS = 15000;
const PROXIMITY_THRESHOLD_METERS = 200; // 200m threshold for APPROACHING
const HERE_THRESHOLD_METERS = 75; // 75m threshold for YOU ARE HERE
const ROUTE_STOPPED_NEAR_METERS = 250; // Train standing still this close to a station = at that station
const ROUTE_HERE_METERS = 150; // On a journey: platforms are ~140 m long and in-coach GPS is off by 50-100 m
const ROUTE_RECOVERY_MAX_ACCURACY_METERS = 250; // Coarser fixes can't move route progress past a station
const ROUTE_CORRIDOR_METERS = 300; // Max distance from the route line to count as riding on it
const ROUTE_PASSED_MARGIN_METERS = 100; // Distance beyond a station before it counts as passed

// Destination Alarm State
const DESTINATION_ALARM_KEY = 'namma_metro_destination_alarm_active';
const DESTINATION_ALARM_THRESHOLD_METERS = 1000;
let isDestinationAlarmSet = localStorage.getItem(DESTINATION_ALARM_KEY) === 'true';
let alarmTriggered = false;
let alarmAudioContext = null;
let alarmIntervalId = null;
let alarmVibrationIntervalId = null;

const STATIONS = {
  // PURPLE LINE
  "Challaghatta": { line: "Purple Line", order: 1, lat: 12.8974200, lng: 77.4612400 },
  "Kengeri": { line: "Purple Line", order: 2, lat: 12.9079540, lng: 77.4765118 },
  "Kengeri Bus Terminal": { line: "Purple Line", order: 3, lat: 12.9148975, lng: 77.4875928 },
  "Pattanagere": { line: "Purple Line", order: 4, lat: 12.9244147, lng: 77.4982564 },
  "Jnanabharathi": { line: "Purple Line", order: 5, lat: 12.9355559, lng: 77.5120187 },
  "Rajarajeshwari Nagar": { line: "Purple Line", order: 6, lat: 12.9367268, lng: 77.5195822 },
  "Pantharapalya - Nayandahalli": { line: "Purple Line", order: 7, lat: 12.9416700, lng: 77.5251200 },
  "Mysuru Road": { line: "Purple Line", order: 8, lat: 12.9467266, lng: 77.5300737 },
  "Deepanjali Nagar": { line: "Purple Line", order: 9, lat: 12.9522153, lng: 77.5371011 },
  "Attiguppe": { line: "Purple Line", order: 10, lat: 12.9619570, lng: 77.5335820 },
  "Vijayanagar": { line: "Purple Line", order: 11, lat: 12.9709156, lng: 77.5374015 },
  "Balagangadharanatha Swamiji Station, Hosahalli": { line: "Purple Line", order: 12, lat: 12.9743030, lng: 77.5454434 },
  "Magadi Road": { line: "Purple Line", order: 13, lat: 12.9756582, lng: 77.5554118 },
  "Krantivira Sangolli Rayanna Railway Station": { line: "Purple Line", order: 14, lat: 12.9758405, lng: 77.5657558 },
  "Nadaprabhu Kempegowda (Majestic)": { line: "Interchange", order: 15, lat: 12.9756893, lng: 77.5728703 },
  "Sir M. Visvesvaraya Station, Central College": { line: "Purple Line", order: 16, lat: 12.9742808, lng: 77.5839458 },
  "Dr. B. R. Ambedkar Station, Vidhana Soudha": { line: "Purple Line", order: 17, lat: 12.979216, lng: 77.592137 },
  "Cubbon Park": { line: "Purple Line", order: 18, lat: 12.9809006, lng: 77.5974655 },
  "MG Road": { line: "Purple Line", order: 19, lat: 12.9755000, lng: 77.6068000 },
  "Trinity": { line: "Purple Line", order: 20, lat: 12.9730000, lng: 77.6170000 },
  "Halasuru": { line: "Purple Line", order: 21, lat: 12.976431, lng: 77.6267 },
  "Indiranagar": { line: "Purple Line", order: 22, lat: 12.9783300, lng: 77.6386500 },
  "Swami Vivekananda Road": { line: "Purple Line", order: 23, lat: 12.9859103, lng: 77.6450043 },
  "Baiyappanahalli": { line: "Purple Line", order: 24, lat: 12.9906651, lng: 77.6525903 },
  "Benniganahalli": { line: "Purple Line", order: 25, lat: 12.9964275, lng: 77.6683160 },
  "K. R. Pura": { line: "Purple Line", order: 26, lat: 12.9999900, lng: 77.6779400 },
  "Singayyanapalya": { line: "Purple Line", order: 27, lat: 12.996551, lng: 77.692713 },
  "Garudacharpalya": { line: "Purple Line", order: 28, lat: 12.9935600, lng: 77.7037600 },
  "Hoodi": { line: "Purple Line", order: 29, lat: 12.9887300, lng: 77.7112700 },
  "Seetharampalya": { line: "Purple Line", order: 30, lat: 12.9809200, lng: 77.7088700 },
  "Kundalahalli": { line: "Purple Line", order: 31, lat: 12.9774610, lng: 77.7157610 },
  "Nallur Halli": { line: "Purple Line", order: 32, lat: 12.9765280, lng: 77.7247630 },
  "Sri Sathya Sai Hospital": { line: "Purple Line", order: 33, lat: 12.9810200, lng: 77.7276200 },
  "Pattandur Agrahara": { line: "Purple Line", order: 34, lat: 12.987631, lng: 77.737754 },
  "Kadugodi Tree Park": { line: "Purple Line", order: 35, lat: 12.9856500, lng: 77.7469000 },
  "Hopefarm Channasandra": { line: "Purple Line", order: 36, lat: 12.987322, lng: 77.75384 },
  "Whitefield (Kadugodi)": { line: "Purple Line", order: 37, lat: 12.995684, lng: 77.757877 },

  // GREEN LINE
  "Madavara": { line: "Green Line", order: 1, lat: 13.0574214, lng: 77.4728055 },
  "Chikkabidarakallu": { line: "Green Line", order: 2, lat: 13.052389, lng: 77.487905 },
  "Manjunathnagar": { line: "Green Line", order: 3, lat: 13.0502778, lng: 77.4944444 },
  "Nagasandra": { line: "Green Line", order: 4, lat: 13.0481315, lng: 77.5001257 },
  "Dasarahalli": { line: "Green Line", order: 5, lat: 13.0435416, lng: 77.5123791 },
  "Jalahalli": { line: "Green Line", order: 6, lat: 13.0395842, lng: 77.5198377 },
  "Peenya Industry": { line: "Green Line", order: 7, lat: 13.0363220, lng: 77.5257170 },
  "Peenya": { line: "Green Line", order: 8, lat: 13.0329868, lng: 77.5334693 },
  "Goraguntepalya": { line: "Green Line", order: 9, lat: 13.028409, lng: 77.540858 },
  "Yeshwanthpur": { line: "Green Line", order: 10, lat: 13.0232000, lng: 77.5499000 },
  "Sandal Soap Factory": { line: "Green Line", order: 11, lat: 13.0148000, lng: 77.5539000 },
  "Mahalakshmi": { line: "Green Line", order: 12, lat: 13.0083374, lng: 77.5488344 },
  "Rajajinagar": { line: "Green Line", order: 13, lat: 13.0003455, lng: 77.5497483 },
  "Mahakavi Kuvempu Road": { line: "Green Line", order: 14, lat: 12.9985024, lng: 77.5569474 },
  "Srirampura": { line: "Green Line", order: 15, lat: 12.9965259, lng: 77.5633565 },
  "Mantri Square Sampige Road": { line: "Green Line", order: 16, lat: 12.9905455, lng: 77.5708050 },
  "Chickpet": { line: "Green Line", order: 18, lat: 12.9675484, lng: 77.5747975 },
  "Krishna Rajendra Market": { line: "Green Line", order: 19, lat: 12.96071, lng: 77.574734 },
  "National College": { line: "Green Line", order: 20, lat: 12.9506136, lng: 77.5737360 },
  "Lalbagh": { line: "Green Line", order: 21, lat: 12.9462868, lng: 77.5800613 },
  "South End Circle": { line: "Green Line", order: 22, lat: 12.9383210, lng: 77.5800747 },
  "Jayanagar": { line: "Green Line", order: 23, lat: 12.9294558, lng: 77.5802873 },
  "Rashtreeya Vidyalaya Road": { line: "Interchange", order: 24, lat: 12.9215875, lng: 77.5802612 },
  "Banashankari": { line: "Green Line", order: 25, lat: 12.9155387, lng: 77.5736287 },
  "Jaya Prakash Nagar": { line: "Green Line", order: 26, lat: 12.9074229, lng: 77.5731788 },
  "Yelachenahalli": { line: "Green Line", order: 27, lat: 12.8959381, lng: 77.5701687 },
  "Konanakunte Cross": { line: "Green Line", order: 28, lat: 12.8890002, lng: 77.5626407 },
  "Doddakallasandra": { line: "Green Line", order: 29, lat: 12.8846862, lng: 77.5527510 },
  "Vajarahalli": { line: "Green Line", order: 30, lat: 12.8775389, lng: 77.5447450 },
  "Thalaghattapura": { line: "Green Line", order: 31, lat: 12.8714244, lng: 77.5383625 },
  "Silk Institute": { line: "Green Line", order: 32, lat: 12.8617700, lng: 77.5299900 },

  // YELLOW LINE
  "Ragigudda": { line: "Yellow Line", order: 2, lat: 12.9171100, lng: 77.5883700 },
  "Jayadeva Hospital": { line: "Yellow Line", order: 3, lat: 12.9167300, lng: 77.6000900 },
  "BTM Layout": { line: "Yellow Line", order: 4, lat: 12.9165600, lng: 77.6082500 },
  "Central Silk Board": { line: "Yellow Line", order: 5, lat: 12.9165200, lng: 77.6205600 },
  "Bommanahalli": { line: "Yellow Line", order: 6, lat: 12.9106600, lng: 77.6265700 },
  "Hongasandra": { line: "Yellow Line", order: 7, lat: 12.9016500, lng: 77.6320800 },
  "Kudlu Gate": { line: "Yellow Line", order: 8, lat: 12.8899200, lng: 77.6392900 },
  "Singasandra": { line: "Yellow Line", order: 9, lat: 12.8806900, lng: 77.6449800 },
  "Hosa Road": { line: "Yellow Line", order: 10, lat: 12.8707800, lng: 77.6524800 },
  "Beratena Agrahara": { line: "Yellow Line", order: 11, lat: 12.8638500, lng: 77.6579800 },
  "Electronic City": { line: "Yellow Line", order: 12, lat: 12.8564800, lng: 77.6636100 },
  "Infosys Foundation Konappana Agrahara": { line: "Yellow Line", order: 13, lat: 12.8464900, lng: 77.6711200 },
  "Huskur Road": { line: "Yellow Line", order: 14, lat: 12.8390100, lng: 77.6775400 },
  "Biocon Hebbagodi": { line: "Yellow Line", order: 15, lat: 12.8290900, lng: 77.6813300 },
  "Delta electronics Bommasandra": { line: "Yellow Line", order: 16, lat: 12.8193300, lng: 77.6883400 },

  // PINK LINE (opened 13 Nov 2026). Jayadeva Hospital is the change to the Yellow Line.
  "Kalena Agrahara": { line: "Pink Line", order: 1, lat: 12.8715800, lng: 77.5936300 },
  "Hulimavu": { line: "Pink Line", order: 2, lat: 12.8810800, lng: 77.5957900 },
  "IIM Bangalore": { line: "Pink Line", order: 3, lat: 12.8956378, lng: 77.5996666 },
  "JP Nagar 4th Phase": { line: "Pink Line", order: 4, lat: 12.9098410, lng: 77.6002370 },
  "Tavarekere": { line: "Pink Line", order: 6, lat: 12.9294200, lng: 77.6004900 }
};

const ADJACENCY = {
  "Challaghatta": ["Kengeri"],
  "Kengeri": ["Challaghatta", "Kengeri Bus Terminal"],
  "Kengeri Bus Terminal": ["Kengeri", "Pattanagere"],
  "Pattanagere": ["Kengeri Bus Terminal", "Jnanabharathi"],
  "Jnanabharathi": ["Pattanagere", "Rajarajeshwari Nagar"],
  "Rajarajeshwari Nagar": ["Jnanabharathi", "Pantharapalya - Nayandahalli"],
  "Pantharapalya - Nayandahalli": ["Rajarajeshwari Nagar", "Mysuru Road"],
  "Mysuru Road": ["Pantharapalya - Nayandahalli", "Deepanjali Nagar"],
  "Deepanjali Nagar": ["Mysuru Road", "Attiguppe"],
  "Attiguppe": ["Deepanjali Nagar", "Vijayanagar"],
  "Vijayanagar": ["Attiguppe", "Balagangadharanatha Swamiji Station, Hosahalli"],
  "Balagangadharanatha Swamiji Station, Hosahalli": ["Vijayanagar", "Magadi Road"],
  "Magadi Road": ["Balagangadharanatha Swamiji Station, Hosahalli", "Krantivira Sangolli Rayanna Railway Station"],
  "Krantivira Sangolli Rayanna Railway Station": ["Magadi Road", "Nadaprabhu Kempegowda (Majestic)"],
  "Nadaprabhu Kempegowda (Majestic)": ["Krantivira Sangolli Rayanna Railway Station", "Sir M. Visvesvaraya Station, Central College", "Mantri Square Sampige Road", "Chickpet"],
  "Sir M. Visvesvaraya Station, Central College": ["Nadaprabhu Kempegowda (Majestic)", "Dr. B. R. Ambedkar Station, Vidhana Soudha"],
  "Dr. B. R. Ambedkar Station, Vidhana Soudha": ["Sir M. Visvesvaraya Station, Central College", "Cubbon Park"],
  "Cubbon Park": ["Dr. B. R. Ambedkar Station, Vidhana Soudha", "MG Road"],
  "MG Road": ["Cubbon Park", "Trinity"],
  "Trinity": ["MG Road", "Halasuru"],
  "Halasuru": ["Trinity", "Indiranagar"],
  "Indiranagar": ["Halasuru", "Swami Vivekananda Road"],
  "Swami Vivekananda Road": ["Indiranagar", "Baiyappanahalli"],
  "Baiyappanahalli": ["Swami Vivekananda Road", "Benniganahalli"],
  "Benniganahalli": ["Baiyappanahalli", "K. R. Pura"],
  "K. R. Pura": ["Benniganahalli", "Singayyanapalya"],
  "Singayyanapalya": ["K. R. Pura", "Garudacharpalya"],
  "Garudacharpalya": ["Singayyanapalya", "Hoodi"],
  "Hoodi": ["Garudacharpalya", "Seetharampalya"],
  "Seetharampalya": ["Hoodi", "Kundalahalli"],
  "Kundalahalli": ["Seetharampalya", "Nallur Halli"],
  "Nallur Halli": ["Kundalahalli", "Sri Sathya Sai Hospital"],
  "Sri Sathya Sai Hospital": ["Nallur Halli", "Pattandur Agrahara"],
  "Pattandur Agrahara": ["Sri Sathya Sai Hospital", "Kadugodi Tree Park"],
  "Kadugodi Tree Park": ["Pattandur Agrahara", "Hopefarm Channasandra"],
  "Hopefarm Channasandra": ["Kadugodi Tree Park", "Whitefield (Kadugodi)"],
  "Whitefield (Kadugodi)": ["Hopefarm Channasandra"],

  "Madavara": ["Chikkabidarakallu"],
  "Chikkabidarakallu": ["Madavara", "Manjunathnagar"],
  "Manjunathnagar": ["Chikkabidarakallu", "Nagasandra"],
  "Nagasandra": ["Manjunathnagar", "Dasarahalli"],
  "Dasarahalli": ["Nagasandra", "Jalahalli"],
  "Jalahalli": ["Dasarahalli", "Peenya Industry"],
  "Peenya Industry": ["Jalahalli", "Peenya"],
  "Peenya": ["Peenya Industry", "Goraguntepalya"],
  "Goraguntepalya": ["Peenya", "Yeshwanthpur"],
  "Yeshwanthpur": ["Goraguntepalya", "Sandal Soap Factory"],
  "Sandal Soap Factory": ["Yeshwanthpur", "Mahalakshmi"],
  "Mahalakshmi": ["Sandal Soap Factory", "Rajajinagar"],
  "Rajajinagar": ["Mahalakshmi", "Mahakavi Kuvempu Road"],
  "Mahakavi Kuvempu Road": ["Rajajinagar", "Srirampura"],
  "Srirampura": ["Mahakavi Kuvempu Road", "Mantri Square Sampige Road"],
  "Mantri Square Sampige Road": ["Srirampura", "Nadaprabhu Kempegowda (Majestic)"],
  "Chickpet": ["Nadaprabhu Kempegowda (Majestic)", "Krishna Rajendra Market"],
  "Krishna Rajendra Market": ["Chickpet", "National College"],
  "National College": ["Krishna Rajendra Market", "Lalbagh"],
  "Lalbagh": ["National College", "South End Circle"],
  "South End Circle": ["Lalbagh", "Jayanagar"],
  "Jayanagar": ["South End Circle", "Rashtreeya Vidyalaya Road"],
  "Rashtreeya Vidyalaya Road": ["Jayanagar", "Banashankari", "Ragigudda"],
  "Banashankari": ["Rashtreeya Vidyalaya Road", "Jaya Prakash Nagar"],
  "Jaya Prakash Nagar": ["Banashankari", "Yelachenahalli"],
  "Yelachenahalli": ["Jaya Prakash Nagar", "Konanakunte Cross"],
  "Konanakunte Cross": ["Yelachenahalli", "Doddakallasandra"],
  "Doddakallasandra": ["Konanakunte Cross", "Vajarahalli"],
  "Vajarahalli": ["Doddakallasandra", "Thalaghattapura"],
  "Thalaghattapura": ["Vajarahalli", "Silk Institute"],
  "Silk Institute": ["Thalaghattapura"],

  "Ragigudda": ["Rashtreeya Vidyalaya Road", "Jayadeva Hospital"],
  "Jayadeva Hospital": ["Ragigudda", "BTM Layout", "JP Nagar 4th Phase", "Tavarekere"],
  "BTM Layout": ["Jayadeva Hospital", "Central Silk Board"],
  "Central Silk Board": ["BTM Layout", "Bommanahalli"],
  "Bommanahalli": ["Central Silk Board", "Hongasandra"],
  "Hongasandra": ["Bommanahalli", "Kudlu Gate"],
  "Kudlu Gate": ["Hongasandra", "Singasandra"],
  "Singasandra": ["Kudlu Gate", "Hosa Road"],
  "Hosa Road": ["Singasandra", "Beratena Agrahara"],
  "Beratena Agrahara": ["Hosa Road", "Electronic City"],
  "Electronic City": ["Beratena Agrahara", "Infosys Foundation Konappana Agrahara"],
  "Infosys Foundation Konappana Agrahara": ["Electronic City", "Huskur Road"],
  "Huskur Road": ["Infosys Foundation Konappana Agrahara", "Biocon Hebbagodi"],
  "Biocon Hebbagodi": ["Huskur Road", "Delta electronics Bommasandra"],
  "Delta electronics Bommasandra": ["Biocon Hebbagodi"],

  "Kalena Agrahara": ["Hulimavu"],
  "Hulimavu": ["Kalena Agrahara", "IIM Bangalore"],
  "IIM Bangalore": ["Hulimavu", "JP Nagar 4th Phase"],
  "JP Nagar 4th Phase": ["IIM Bangalore", "Jayadeva Hospital"],
  "Tavarekere": ["Jayadeva Hospital"]
};

const STATION_ALIASES = {
  "Whitefield": "Whitefield (Kadugodi)",
  "Whitefield (Kadugodi)": "Whitefield (Kadugodi)",
  "Whitefield Kadugodi": "Whitefield (Kadugodi)",
  "Kadugodi": "Whitefield (Kadugodi)",
  "Rajarajeswari Nagar": "Rajarajeshwari Nagar",
  "Nallurhalli": "Nallur Halli",
  "Nallur Halli": "Nallur Halli",
  "Sadaramangala": "Sri Sathya Sai Hospital",
  "ITPL": "Sri Sathya Sai Hospital",
  "Sri Sathya Sai Hospital": "Sri Sathya Sai Hospital",
  "RV Road": "Rashtreeya Vidyalaya Road",
  "R V Road": "Rashtreeya Vidyalaya Road",
  "Konappana Agrahara": "Infosys Foundation Konappana Agrahara",
  "Hebbagodi": "Biocon Hebbagodi",
  "Bommasandra": "Delta electronics Bommasandra",
  "Delta Electronics Bommasandra": "Delta electronics Bommasandra",
  "Majestic": "Nadaprabhu Kempegowda (Majestic)",
  "IIMB": "IIM Bangalore"
};

const stationNames = Object.keys(STATIONS).sort();

// Pink Line opened on 13 Nov 2026. Before this time Pink routes show a note instead of train times.
const PINK_PUBLIC_START = new Date('2026-11-13T00:00:00+05:30');
const PINK_UPCOMING_NOTE = 'Pink Line opens on 13 Nov 2026.';

function isPinkBeforeStart() {
  return Date.now() < PINK_PUBLIC_START.getTime();
}

function isUpcomingRoute(path) {
  return isPinkBeforeStart() && Array.isArray(path) && path.some(station => STATIONS[station]?.line === "Pink Line");
}

const LINE_COLORS = {
  "Purple Line": "#a855f7",
  "Green Line": "#22c55e",
  "Yellow Line": "#eab308",
  "Pink Line": "#ec4899",
  "Interchange": "#f59e0b"
};

const BMRC_TIMETABLES = {
  "Purple Line": {
    updated: "2025-12-24",
    monday: {
      toWhitefield: [[255, 275, 20], [275, 315, 15], [315, 414, 11], [414, 765, 10], [765, 1005, 8], [1005, 1385, 10]],
      toChallaghatta: [[255, 275, 20], [275, 300, 13], [300, 657, 10], [657, 921, 8], [921, 1321, 10], [1321, 1365, 15]]
    },
    weekday: {
      toWhitefield: [[300, 320, 20], [320, 360, 15], [360, 414, 11], [414, 740, 10], [740, 962, 8], [962, 1385, 10]],
      toChallaghatta: [[300, 320, 20], [320, 657, 10], [657, 921, 8], [921, 1321, 10], [1321, 1365, 15]]
    },
    saturday: {
      toWhitefield: [[300, 320, 20], [320, 360, 15], [360, 414, 11], [414, 740, 10], [740, 1005, 8], [1005, 1385, 10]],
      toChallaghatta: [[300, 320, 20], [320, 657, 10], [657, 921, 8], [921, 1321, 10], [1321, 1365, 15]]
    },
    sunday: {
      toWhitefield: [[420, 470, 15], [470, 720, 10], [720, 1288, 8], [1288, 1385, 10]],
      toChallaghatta: [[420, 633, 10], [633, 1201, 8], [1201, 1351, 10], [1351, 1365, 14]]
    }
  },
  "Green Line": {
    updated: "2025-12-24",
    monday: {
      toSilkInstitute: [[255, 280, 25], [300, 375, 15], [375, 625, 10], [625, 639, 7], [639, 951, 8], [951, 1184, 10], [1184, 1224, 8], [1224, 1360, 10], [1360, 1377, 15]],
      toMadavara: [[255, 300, 20], [300, 420, 15], [420, 669, 10], [669, 1008, 8], [1008, 1229, 10], [1229, 1290, 8], [1290, 1360, 10], [1360, 1385, 12.5]]
    },
    weekday: {
      toSilkInstitute: [[300, 375, 15], [375, 625, 11], [625, 639, 7], [639, 951, 8], [951, 1184, 10], [1184, 1224, 8], [1224, 1324, 10], [1324, 1360, 10], [1360, 1377, 15]],
      toMadavara: [[300, 420, 15], [420, 669, 10], [669, 1008, 8], [1008, 1229, 10], [1229, 1290, 8], [1290, 1360, 10], [1360, 1385, 12.5]]
    },
    saturday: {
      toSilkInstitute: [[300, 375, 15], [375, 639, 11], [639, 961, 8], [961, 983, 5.5], [983, 1192, 11], [1192, 1224, 8], [1224, 1324, 10], [1324, 1380, 15]],
      toMadavara: [[300, 420, 15], [420, 713, 11], [713, 1008, 8], [1008, 1257, 11], [1257, 1290, 8], [1290, 1360, 10], [1360, 1385, 12.5]]
    },
    sunday: {
      toSilkInstitute: [[420, 647, 10], [647, 1215, 8], [1215, 1325, 10], [1325, 1349, 12], [1349, 1380, 15]],
      toMadavara: [[420, 478, 15], [478, 728, 10], [728, 1304, 8], [1304, 1364, 10], [1364, 1385, 12]]
    }
  },
  "Yellow Line": {
    updated: "2026-06-03",
    monday: {
      toBommasandra: [[305, 335, 30], [335, 360, 25], [360, 400, 20], [400, 416, 16], [416, 427, 11], [427, 507, 10], [507, 563, 8], [563, 633, 7], [633, 665, 8], [665, 1005, 10], [1005, 1138, 7], [1138, 1234, 8], [1234, 1294, 10], [1294, 1305, 11], [1305, 1340, 12], [1340, 1360, 20], [1360, 1435, 25]],
      toRvRoad: [[305, 335, 30], [335, 360, 20], [360, 380, 20], [380, 470, 10], [470, 526, 8], [526, 589, 7], [589, 629, 8], [629, 969, 10], [969, 1109, 7], [1109, 1197, 8], [1197, 1257, 10], [1257, 1353, 12], [1353, 1362, 9]]
    },
    weekday: {
      toBommasandra: [[360, 400, 20], [400, 416, 16], [416, 427, 11], [427, 507, 10], [507, 563, 8], [563, 633, 7], [633, 665, 8], [665, 1005, 10], [1005, 1138, 7], [1138, 1234, 8], [1234, 1294, 10], [1294, 1305, 11], [1305, 1340, 12], [1340, 1360, 20], [1360, 1435, 25]],
      toRvRoad: [[360, 380, 20], [380, 470, 10], [470, 526, 8], [526, 589, 7], [589, 629, 8], [629, 969, 10], [969, 1109, 7], [1109, 1197, 8], [1197, 1257, 10], [1257, 1353, 12], [1353, 1362, 9]]
    },
    saturday: {
      toBommasandra: [[360, 385, 20], [385, 425, 20], [425, 440, 15], [440, 451, 11], [451, 1231, 10], [1231, 1327, 12], [1327, 1345, 18], [1345, 1385, 20], [1385, 1435, 25]],
      toRvRoad: [[360, 400, 20], [400, 415, 15], [415, 1195, 10], [1195, 1351, 12], [1351, 1362, 11]]
    },
    sunday: {
      toBommasandra: [[420, 528, 18], [528, 598, 14], [598, 646, 12], [646, 1256, 10], [1256, 1340, 12], [1340, 1370, 15], [1370, 1410, 20], [1410, 1435, 25]],
      toRvRoad: [[420, 492, 18], [492, 548, 14], [548, 620, 12], [620, 1220, 10], [1220, 1352, 12], [1352, 1362, 10]]
    }
  },
  // Reported timings at opening (13 Nov 2026): 6 AM to 11 PM, Sundays from 7 AM, every 8 min.
  "Pink Line": {
    updated: "2026-11-13",
    monday: { toTavarekere: [[360, 1380, 8]], toKalenaAgrahara: [[360, 1380, 8]] },
    weekday: { toTavarekere: [[360, 1380, 8]], toKalenaAgrahara: [[360, 1380, 8]] },
    saturday: { toTavarekere: [[360, 1380, 8]], toKalenaAgrahara: [[360, 1380, 8]] },
    sunday: { toTavarekere: [[420, 1380, 8]], toKalenaAgrahara: [[420, 1380, 8]] }
  }
};

// Distance & Bearing Utilities
function calculateBearing(lat1, lon1, lat2, lon2) {
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const y = Math.sin(dLon) * Math.cos(lat2 * Math.PI / 180);
  const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
            Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos(dLon);
  const brng = Math.atan2(y, x) * 180 / Math.PI;
  return (brng + 360) % 360;
}

function isMovingTowardsStation(previousLat, previousLng, currentLat, currentLng, station) {
  if (previousLat == null || previousLng == null || !station) return false;
  const movementMeters = getDistanceInKm(previousLat, previousLng, currentLat, currentLng) * 1000;
  if (movementMeters < 12) return false;

  const movementBearing = calculateBearing(previousLat, previousLng, currentLat, currentLng);
  const targetBearing = calculateBearing(currentLat, currentLng, station.lat, station.lng);
  const bearingDifference = Math.abs(((movementBearing - targetBearing + 540) % 360) - 180);
  return bearingDifference <= 75;
}

function getDistanceInKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return Infinity;
  const R = 6371; // Earth radius in KM
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function getDistanceLabel(distanceMeters) {
  if (distanceMeters == null || isNaN(distanceMeters)) return '-- m';
  if (distanceMeters >= 1000) {
    return `${(distanceMeters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(distanceMeters)} m`;
}

function findNearestStationForCoordinates(lat, lng) {
  if (lat == null || lng == null) return null;
  let nearestStation = null;
  let minDistance = Infinity;

  for (const [station, coords] of Object.entries(STATIONS)) {
    if (!coords || coords.lat == null || coords.lng == null) continue;
    const dist = getDistanceInKm(lat, lng, coords.lat, coords.lng);
    if (dist < minDistance) {
      minDistance = dist;
      nearestStation = station;
    }
  }

  return nearestStation ? { station: nearestStation, distanceMeters: minDistance * 1000 } : null;
}

// A station's GPS radius can be missed (tunnels, weak fixes, off coordinates). Finds the
// furthest route station the rider has clearly reached or passed, or -1 if still on track.
function findRouteRecoveryIndex(lat, lng, activeIdx) {
  for (let i = currentRoutePath.length - 1; i >= activeIdx + 2; i--) {
    const coords = STATIONS[currentRoutePath[i]];
    if (coords && getDistanceInKm(lat, lng, coords.lat, coords.lng) * 1000 <= ROUTE_HERE_METERS) return i;
  }

  // Otherwise locate the rider on the route line, station to station.
  const metersPerDegLat = 111320;
  const metersPerDegLng = metersPerDegLat * Math.cos(lat * Math.PI / 180);
  let nearestSegment = -1;
  let nearestOffset = Infinity;
  let nearestAlong = 0;

  for (let i = activeIdx; i < currentRoutePath.length - 1; i++) {
    const start = STATIONS[currentRoutePath[i]];
    const end = STATIONS[currentRoutePath[i + 1]];
    if (!start || !end) continue;

    const segX = (end.lng - start.lng) * metersPerDegLng;
    const segY = (end.lat - start.lat) * metersPerDegLat;
    const userX = (lng - start.lng) * metersPerDegLng;
    const userY = (lat - start.lat) * metersPerDegLat;
    const segLength = Math.hypot(segX, segY);
    if (!segLength) continue;

    const along = Math.max(0, Math.min(segLength, (userX * segX + userY * segY) / segLength));
    const offset = Math.hypot(userX - (segX / segLength) * along, userY - (segY / segLength) * along);
    if (offset < nearestOffset) {
      nearestOffset = offset;
      nearestSegment = i;
      nearestAlong = along;
    }
  }

  const passedStation = nearestSegment > activeIdx
    && nearestOffset <= ROUTE_CORRIDOR_METERS
    && nearestAlong >= ROUTE_PASSED_MARGIN_METERS;
  return passedStation ? nearestSegment : -1;
}

// UNDERGROUND TRACKING (no GPS in tunnels)
// Phones get no usable GPS underground, so between tunnel stations the rider's position comes from the
// train itself: the phone's motion sensors see the train brake (a few seconds of steady deceleration)
// and then stand still at the platform. Each such stop moves the journey one station on, but only while
// GPS is weak, only towards an underground station, and never faster than a real station hop.
// An accurate GPS fix above ground always takes over again.
const UNDERGROUND_STATIONS = new Set([
  "Krantivira Sangolli Rayanna Railway Station",
  "Nadaprabhu Kempegowda (Majestic)",
  "Sir M. Visvesvaraya Station, Central College",
  "Dr. B. R. Ambedkar Station, Vidhana Soudha",
  "Cubbon Park",
  "Chickpet",
  "Krishna Rajendra Market"
]);
const GPS_WEAK_AFTER_MS = 20000;          // No accurate fix for this long = GPS lost (tunnel)
const MIN_STATION_HOP_MS = 50000;         // Shortest real run + dwell between two stations
const ESTIMATE_HOLD_MS = 6 * 60000;       // How long an estimated station stands without confirmation
const BRAKE_ACCEL = 0.35;                 // m/s², smoothed: train braking/accelerating
const STILL_ACCEL = 0.12;                 // m/s², smoothed: train standing at a platform
const STILL_JITTER = 0.6;                 // m/s², raw: rules out walking or shaking the phone
const BRAKE_JITTER = 0.6;                 // m/s², average shake while braking: a train is smooth, footsteps are not
const BRAKE_NEEDED_MS = 4000;             // Braking time needed before a stop counts
const STILL_NEEDED_MS = 10000;            // Standing time needed to count a stop (doors open ~20-30 s)

let lastAccurateFixTime = null;
let departedRouteIdx = null;               // Route index the train has been sensed leaving (GPS still lags behind)
let routeReachedAt = {};                  // route index -> time the rider was actually there (re-times the rest)
let undergroundEstimateTime = null;       // When the current station was estimated from a stop
let lastUndergroundAdvanceTime = 0;
let motionListening = false;
let motionDeparted = false;               // Set by the detector when the train pulls away
let motionSmooth = { x: 0, y: 0, z: 0, t: null, shake: 0 };
let motionPhase = { depart: null, braking: false, stillMs: 0, push: { ms: 0, x: 0, y: 0, z: 0, used: false } };

function isUndergroundStation(station) {
  return UNDERGROUND_STATIONS.has(station);
}

function isGpsWeak(now = Date.now()) {
  return lastAccurateFixTime === null || now - lastAccurateFixTime > GPS_WEAK_AFTER_MS;
}

function isUndergroundEstimateActive(now = Date.now()) {
  return undergroundEstimateTime !== null && now - undergroundEstimateTime <= ESTIMATE_HOLD_MS;
}

function markRouteReached(idx, now = Date.now()) {
  if (idx >= 0 && routeReachedAt[idx] === undefined) routeReachedAt[idx] = now;
}

function resetUndergroundEstimate() {
  routeReachedAt = {};
  departedRouteIdx = null;
  undergroundEstimateTime = null;
  lastUndergroundAdvanceTime = 0;
  motionPhase = { depart: null, braking: false, stillMs: 0, push: { ms: 0, x: 0, y: 0, z: 0, used: false } };
}

// Feeds one accelerometer reading (gravity removed, m/s²). Returns true when a train stop is detected.
// A steady train feels like standing still, so "still" alone proves nothing. A stop is: a departure push,
// then a push the opposite way (braking), then standing still. Footsteps are too shaky to count as a push.
function processMotionSample(t, ax, ay, az) {
  const dt = motionSmooth.t === null ? 0 : Math.min(1, Math.max(0, (t - motionSmooth.t) / 1000));
  const alpha = dt / (0.5 + dt); // ~0.3 Hz low-pass: keeps train braking, drops footsteps and rattle
  const x = motionSmooth.x + (ax - motionSmooth.x) * alpha;
  const y = motionSmooth.y + (ay - motionSmooth.y) * alpha;
  const z = motionSmooth.z + (az - motionSmooth.z) * alpha;
  // Shake: how far each reading strays from the smooth trend, averaged over about a second.
  const stray = Math.hypot(ax - x, ay - y, az - z);
  const shakeAlpha = dt / (1 + dt);
  const shake = motionSmooth.t === null ? stray : motionSmooth.shake + (stray - motionSmooth.shake) * shakeAlpha;
  motionSmooth = { x, y, z, t, shake };
  const smooth = Math.hypot(x, y, z);
  const raw = Math.hypot(ax, ay, az);

  const m = motionPhase;
  if (smooth > BRAKE_ACCEL && shake < BRAKE_JITTER) {
    m.push.ms += dt * 1000; m.push.x += x * dt; m.push.y += y * dt; m.push.z += z * dt;
    m.stillMs = 0;
    if (m.push.ms >= BRAKE_NEEDED_MS && !m.push.used) {
      m.push.used = true;
      const p = [m.push.x, m.push.y, m.push.z];
      if (!m.depart) {
        m.depart = p; m.braking = false;                     // train pulls away
        motionDeparted = true;
      } else {
        const d = m.depart;
        const cos = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / ((Math.hypot(...p) * Math.hypot(...d)) || 1);
        m.braking = cos < -0.3;                              // opposite push = braking; same way = speeding up again
      }
    }
    return false;
  }
  m.push = { ms: 0, x: 0, y: 0, z: 0, used: false };
  if (smooth < STILL_ACCEL && raw < STILL_JITTER) m.stillMs += dt * 1000; else m.stillMs = 0;
  if (m.braking && m.stillMs >= STILL_NEEDED_MS) {
    m.depart = null; m.braking = false; m.stillMs = 0;
    return true;
  }
  return false;
}

// A detected train stop: move one station on if GPS is lost and the next station is underground.
function handleTrainStop(now = Date.now()) {
  if (!currentRoutePath || currentRoutePath.length < 2) return false;
  if (!isGpsWeak(now)) return markStoppedAboveGround(now);
  if (now - lastUndergroundAdvanceTime < MIN_STATION_HOP_MS) return false;
  const nextIdx = currentStationIndexOnRoute + 1;
  if (nextIdx >= currentRoutePath.length) return false;
  const nextStation = currentRoutePath[nextIdx];
  if (!isUndergroundStation(nextStation)) return false;

  currentStationIndexOnRoute = nextIdx;
  markRouteReached(nextIdx, now);
  pendingRouteRecoveryIndex = null;
  lastRouteMovementDirection = null;
  lastUndergroundAdvanceTime = now;
  undergroundEstimateTime = now;
  currentNearestStation = nextStation;
  currentNearestStationDistanceMeters = 0;
  currentLiveStatus = 'HERE';
  if (typeof document !== 'undefined') {
    updateLiveDistanceStatus('0 m', nextStation);
    checkDestinationAlarm(currentNearestStation, 0);
    renderMetroMap();
    updateCurrentRouteScheduleFromSelection();
  }
  return true;
}

// No usable GPS on an active journey: say so plainly instead of showing a stale or wrong station.
// The "You are here" dot moves to the right station as soon as an accurate fix comes back.
function showNoGpsStatus(now = Date.now()) {
  if (!currentRoutePath || currentRoutePath.length < 2 || !isTracking) return false;
  if (!isGpsWeak(now) || isUndergroundEstimateActive(now)) return false;
  const statusDiv = document.getElementById('gps-status');
  if (!statusDiv) return false;
  const here = currentRoutePath[currentStationIndexOnRoute];
  const next = currentRoutePath[currentStationIndexOnRoute + 1];
  const underground = isUndergroundStation(here) || (next && isUndergroundStation(next));
  const text = `${underground ? 'Underground, no GPS signal.' : 'No GPS signal right now.'} Last seen at <strong>${here}</strong>. Waiting for signal: the "You are here" dot moves to the right station when GPS comes back.`;
  if (text !== lastRenderedLiveStatusText) {
    statusDiv.innerHTML = text;
    lastRenderedLiveStatusText = text;
  }
  return true;
}

// Above ground: the train has just stopped and the (lagging) GPS puts us near the next station = we are there.
function markStoppedAboveGround(now = Date.now()) {
  if (currentLiveStatus === 'HERE') return false;      // GPS already has us at a station
  const nextIdx = currentStationIndexOnRoute + 1;
  if (nextIdx >= currentRoutePath.length || lastUserLat == null) return false;
  const station = currentRoutePath[nextIdx];
  const c = STATIONS[station];
  if (!c || getDistanceInKm(lastUserLat, lastUserLng, c.lat, c.lng) * 1000 > 450) return false;
  currentStationIndexOnRoute = nextIdx;
  markRouteReached(nextIdx, now);
  departedRouteIdx = null;
  lastRouteMovementDirection = null;
  currentNearestStation = station;
  currentNearestStationDistanceMeters = 0;
  currentLiveStatus = 'HERE';
  if (typeof document !== 'undefined') {
    updateLiveDistanceStatus('0 m', station);
    checkDestinationAlarm(station, 0);
    renderMetroMap();
    updateCurrentRouteScheduleFromSelection();
  }
  return true;
}

// The train has just pulled away: stop saying "You are here" even though GPS still places us at the platform.
function handleTrainDepart() {
  if (!currentRoutePath || currentRoutePath.length < 2 || currentLiveStatus !== 'HERE') return false;
  const idx = currentStationIndexOnRoute;
  if (idx >= currentRoutePath.length - 1) return false;
  departedRouteIdx = idx;
  lastRouteMovementDirection = 'FORWARD';
  currentLiveStatus = 'LEAVING';
  const next = currentRoutePath[idx + 1];
  currentNearestStation = next;
  const c = STATIONS[next];
  const d = (c && lastUserLat != null) ? getDistanceInKm(lastUserLat, lastUserLng, c.lat, c.lng) * 1000 : 0;
  currentNearestStationDistanceMeters = d;
  if (typeof document !== 'undefined') {
    updateLiveDistanceStatus(getDistanceLabel(d), next);
    renderMetroMap();
  }
  return true;
}

function onDeviceMotion(event) {
  const a = event.acceleration;
  if (!a || a.x == null) return;
  if (processMotionSample(Date.now(), a.x, a.y || 0, a.z || 0)) handleTrainStop();
  if (motionDeparted) { motionDeparted = false; handleTrainDepart(); }
}

function startMotionTracking() {
  if (motionListening || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;
  const listen = () => {
    if (motionListening) return;
    window.addEventListener('devicemotion', onDeviceMotion);
    motionListening = true;
  };
  // iPhone asks for motion access once, and only from a tap.
  if (typeof DeviceMotionEvent.requestPermission === 'function') {
    const ask = () => {
      DeviceMotionEvent.requestPermission().then(state => { if (state === 'granted') listen(); }).catch(() => {});
    };
    document.addEventListener('click', ask, { once: true });
  } else {
    listen();
  }
}

// Render dynamic status tag for timeline steps
function getLiveStatusTag(station) {
  if (!currentLiveStatus) return '';
  const activeStation = currentRoutePath[currentStationIndexOnRoute];
  const nextStation = currentRoutePath[currentStationIndexOnRoute + 1];

  if (currentLiveStatus === 'LEAVING' && station === activeStation) {
    return '<span class="live-tag approaching">LEFT</span>';
  }
  if (currentLiveStatus === 'LEAVING' && station === nextStation) {
    return '<span class="live-tag approaching">APPROACHING</span>';
  }
  if (currentNearestStation !== station) return '';
  if (currentLiveStatus === 'HERE') {
    return '<span class="live-tag">YOU ARE HERE</span>';
  } else if (currentLiveStatus === 'APPROACHING') {
    return '<span class="live-tag approaching">APPROACHING</span>';
  }
  return '';
}

async function searchOSMPlaces(query, restrictToBengaluru = true) {
  if (!query || typeof query !== 'string' || query.trim().length < 3) return [];

  let url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in`;

  if (restrictToBengaluru) {
    const viewbox = "77.35,13.15,77.85,12.75";
    url += `&q=${encodeURIComponent(query + ", Bengaluru")}&viewbox=${viewbox}&bounded=1`;
  } else {
    url += `&q=${encodeURIComponent(query)}`;
  }

  try {
    const response = await fetch(url, { headers: { "Accept-Language": "en" } });
    if (!response || !response.ok) return [];
    const results = await response.json();
    return Array.isArray(results) ? results : [];
  } catch (err) {
    console.error("OSM Geocoding Error:", err);
    return [];
  }
}

function debounce(func, delay = 400) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), delay);
  };
}

function shortMapLabel(name) {
  if (!name || typeof name !== 'string') return '';
  return name
    .replace("Nadaprabhu Kempegowda (Majestic)", "Majestic")
    .replace("Rashtreeya Vidyalaya Road", "RV Road")
    .replace("Balagangadharanatha Swamiji Station, Hosahalli", "Hosahalli")
    .replace("Krantivira Sangolli Rayanna Railway Station", "KSR Station")
    .replace("Sir M. Visvesvaraya Station, Central College", "Central College")
    .replace("Dr. B. R. Ambedkar Station, Vidhana Soudha", "Vidhana Soudha")
    .replace("Pantharapalya - Nayandahalli", "Nayandahalli")
    .replace("Sri Sathya Sai Hospital", "Sathya Sai")
    .replace("Hopefarm Channasandra", "Hopefarm")
    .replace("Whitefield (Kadugodi)", "Whitefield")
    .replace("Infosys Foundation Konappana Agrahara", "Konappana Agrahara")
    .replace("Biocon Hebbagodi", "Hebbagodi")
    .replace("Delta electronics Bommasandra", "Bommasandra");
}

function normalizeStationName(name) {
  if (!name || typeof name !== 'string') return '';
  const trimmed = name.trim();
  if (!trimmed) return '';

  if (STATIONS && STATIONS[trimmed]) return trimmed;
  if (STATION_ALIASES && STATION_ALIASES[trimmed]) return STATION_ALIASES[trimmed];

  const parenIdx = trimmed.indexOf('(');
  if (parenIdx > -1) {
    const cleanName = trimmed.substring(0, parenIdx).trim();
    if (STATIONS && STATIONS[cleanName]) return cleanName;
    if (STATION_ALIASES && STATION_ALIASES[cleanName]) return STATION_ALIASES[cleanName];
  }

  return trimmed;
}

function minutesToTime(totalMinutes) {
  if (totalMinutes == null || isNaN(totalMinutes)) return '00:00';
  const minutes = Math.round(totalMinutes);
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getScheduleKey(date = new Date()) {
  if (!date || !(date instanceof Date)) date = new Date();
  const day = date.getDay();
  if (day === 0) return "sunday";
  if (day === 1) return "monday";
  if (day === 6) return "saturday";
  return "weekday";
}

function getDirectionKey(line, directionText) {
  if (!line || !directionText || typeof directionText !== 'string') return null;
  if (line === "Purple Line") return directionText.includes("Whitefield") ? "toWhitefield" : "toChallaghatta";
  if (line === "Green Line") return directionText.includes("Silk Institute") ? "toSilkInstitute" : "toMadavara";
  if (line === "Yellow Line") return directionText.includes("Bommasandra") ? "toBommasandra" : "toRvRoad";
  if (line === "Pink Line") return directionText.includes("Tavarekere") ? "toTavarekere" : "toKalenaAgrahara";
  return null;
}

function getLineForSegment(current, next) {
  if (!current || !STATIONS[current]) return "Purple Line";
  if (!next || !STATIONS[next]) return STATIONS[current].line || "Purple Line";

  if (STATIONS[next].line === "Pink Line") return "Pink Line";
  if (STATIONS[current].line !== "Interchange") return STATIONS[current].line;
  if (STATIONS[next].line !== "Interchange") return STATIONS[next].line;
  return STATIONS[next].line || "Purple Line";
}

function getPlatformDetails(current, next) {
  if (!current || !STATIONS[current] || !next || !STATIONS[next]) {
    return { platform: "Platform 1", direction: "Towards Next Station", line: "Purple Line" };
  }

  const line = getLineForSegment(current, next);

  if (line === "Pink Line") {
    const pinkOrder = ["Kalena Agrahara", "Hulimavu", "IIM Bangalore", "JP Nagar 4th Phase", "Jayadeva Hospital", "Tavarekere"];
    return pinkOrder.indexOf(next) > pinkOrder.indexOf(current)
      ? { platform: "Platform not announced", direction: "Towards Tavarekere", line }
      : { platform: "Platform not announced", direction: "Towards Kalena Agrahara", line };
  }

  if (current === "Nadaprabhu Kempegowda (Majestic)") {
    if (line === "Purple Line") {
      const eastBound = ["Sir M. Visvesvaraya Station, Central College", "Cubbon Park", "MG Road", "Indiranagar", "K. R. Pura", "Sri Sathya Sai Hospital", "Whitefield (Kadugodi)"];
      return eastBound.includes(next)
        ? { platform: "Platform 1 (Level 1)", direction: "Towards Whitefield (Kadugodi)", line }
        : { platform: "Platform 2 (Level 1)", direction: "Towards Challaghatta", line };
    } else {
      const southBound = ["Chickpet", "Krishna Rajendra Market", "National College", "Jayanagar", "Rashtreeya Vidyalaya Road", "Silk Institute"];
      return southBound.includes(next)
        ? { platform: "Platform 4 (Level 2)", direction: "Towards Silk Institute", line }
        : { platform: "Platform 3 (Level 2)", direction: "Towards Madavara", line };
    }
  }

  if (current === "Rashtreeya Vidyalaya Road") {
    if (line === "Yellow Line") {
      return { platform: "Platform 3 (Yellow Line Concourse)", direction: "Towards Delta electronics Bommasandra", line };
    } else {
      const southBound = ["Banashankari", "Yelachenahalli", "Silk Institute"];
      return southBound.includes(next)
        ? { platform: "Platform 2 (Green Line)", direction: "Towards Silk Institute", line }
        : { platform: "Platform 1 (Green Line)", direction: "Towards Madavara / Majestic", line };
    }
  }

  if (line === "Purple Line") {
    const eastBound = ["Sir M. Visvesvaraya Station, Central College", "MG Road", "Indiranagar", "K. R. Pura", "Sri Sathya Sai Hospital", "Whitefield (Kadugodi)"];
    return eastBound.includes(next) || (STATIONS[next]?.order > STATIONS[current]?.order)
      ? { platform: "Platform 1", direction: "Towards Whitefield (Kadugodi)", line }
      : { platform: "Platform 2", direction: "Towards Challaghatta", line };
  } else if (line === "Yellow Line") {
    return STATIONS[next]?.order > STATIONS[current]?.order
      ? { platform: "Platform 2", direction: "Towards Delta electronics Bommasandra", line }
      : { platform: "Platform 1", direction: "Towards Rashtreeya Vidyalaya Road", line };
  } else {
    const southBound = ["Chickpet", "National College", "Jayanagar", "Rashtreeya Vidyalaya Road", "Silk Institute"];
    return southBound.includes(next) || (STATIONS[next]?.order > STATIONS[current]?.order)
      ? { platform: "Platform 2", direction: "Towards Silk Institute", line }
      : { platform: "Platform 1", direction: "Towards Madavara", line };
  }
}

// Timetable Calculation Engines
// BMRCL bands are departures from the line's end. 2 min per station matches the
// published 11:30 PM last trains at Majestic.
const MINUTES_PER_STATION = 2;
const DIRECTION_ORIGIN_TERMINALS = {
  toWhitefield: "Challaghatta",
  toChallaghatta: "Whitefield (Kadugodi)",
  toSilkInstitute: "Madavara",
  toMadavara: "Silk Institute",
  toBommasandra: "Rashtreeya Vidyalaya Road",
  toRvRoad: "Delta electronics Bommasandra",
  toTavarekere: "Kalena Agrahara",
  toKalenaAgrahara: "Tavarekere"
};

function getMinutesFromOriginTerminal(station, directionKey) {
  const path = station ? findShortestPath(DIRECTION_ORIGIN_TERMINALS[directionKey], station) : null;
  return path ? (path.length - 1) * MINUTES_PER_STATION : 0;
}

// Departure times (minutes from that day's midnight) at the boarding station
function getDayDepartures(bands, travelMinutes) {
  const departures = [];
  (bands || []).forEach(([start, end, headway], i) => {
    for (let t = start; t < end; t += headway) {
      // A tick just before the band's end would duplicate the train leaving at the end.
      if (t > start && end - t < headway / 2) break;
      departures.push(t + travelMinutes);
    }
    const nextBand = bands[i + 1];
    if (!nextBand || nextBand[0] > end) departures.push(end + travelMinutes);
  });
  return departures;
}

function getMultipleUpcomingTrainArrivals(routeInfo, count = 3) {
  if (!routeInfo) {
    return [{ mins: "See BMRCL", minsNumeric: 0, detail: "Check BMRCL official timetable", dateObj: null, isAvailable: false }];
  }

  const directionText = typeof routeInfo === "string" ? routeInfo : (routeInfo.direction || '');
  const line = typeof routeInfo === "string" ? null : (routeInfo.line || null);
  const timetable = line ? BMRC_TIMETABLES[line] : null;
  const directionKey = timetable ? getDirectionKey(line, directionText) : null;
  if (line === "Pink Line" && isPinkBeforeStart()) {
    return [{ mins: "From 13 Nov", minsNumeric: 0, detail: "Pink Line opens on 13 Nov 2026", dateObj: null, isAvailable: false }];
  }
  if (!directionKey) {
    return [{ mins: "See BMRCL", minsNumeric: 0, detail: `Check BMRCL official timetable (${directionText})`, dateObj: null, isAvailable: false }];
  }

  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const nowMins = (now.getTime() - midnight.getTime()) / 60000;
  const travelMinutes = getMinutesFromOriginTerminal(routeInfo.station, directionKey);
  const dayOffsetDate = days => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const departuresFor = days => getDayDepartures(timetable[getScheduleKey(dayOffsetDate(days))]?.[directionKey], travelMinutes);

  // Late trains on the Yellow Line run past midnight, so last night's service can still be running.
  const lastNight = departuresFor(-1).map(t => ({ t: t - 1440, end: Math.max(...departuresFor(-1)) - 1440 }));
  const today = departuresFor(0).map(t => ({ t, end: Math.max(...departuresFor(0)) }));
  const upcoming = [...lastNight, ...today].filter(d => d.t > nowMins).sort((x, y) => x.t - y.t);

  if (!upcoming.length) {
    const tomorrow = departuresFor(1);
    const firstTomorrow = tomorrow.length ? minutesToTime(Math.min(...tomorrow)) : '--:--';
    return [{ mins: "No Service", minsNumeric: 0, detail: `Last train has left (${directionText}). First train tomorrow at ${firstTomorrow}`, dateObj: null, isAvailable: false }];
  }

  return upcoming.slice(0, count).map((departure, i) => {
    const next = upcoming[i + 1];
    const isLastOfNight = !next || next.end !== departure.end;
    const isFirstOfDay = i === 0 && !lastNight.some(d => d.t > nowMins) && today[0]?.t === departure.t && !today.some(d => d.t <= nowMins);
    const headway = !isLastOfNight ? next.t - departure.t : 0;
    const depTime = new Date(midnight.getTime() + departure.t * 60000);
    const depTimeString = depTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const waitMins = Math.ceil(departure.t - nowMins);
    let detail = `Expected at ${depTimeString} (${directionText}) • BMRCL ${Math.round(headway)} min frequency until ${minutesToTime(departure.end)}`;
    if (isFirstOfDay) detail = `First train leaves the end of the line at ${minutesToTime(departure.t - travelMinutes)}, about ${depTimeString} here (${directionText}) • BMRCL timetable`;
    if (isLastOfNight) detail = `Last train at ${depTimeString} (${directionText}) • BMRCL timetable`;
    return {
      mins: `${waitMins} min${waitMins > 1 ? 's' : ''}`,
      minsNumeric: waitMins,
      detail,
      dateObj: depTime,
      isAvailable: true,
      headway
    };
  });
}

function getNextTrainArrival(routeInfo) {
  return getMultipleUpcomingTrainArrivals(routeInfo, 1)[0];
}

function findShortestPath(start, goal) {
  if (!start || !goal || !STATIONS[start] || !STATIONS[goal]) return null;
  if (start === goal) return [start];

  let queue = [[start]];
  let visited = new Set([start]);

  while (queue.length > 0) {
    let path = queue.shift();
    let node = path[path.length - 1];

    if (node === goal) return path;

    for (let neighbor of (ADJACENCY[node] || [])) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([...path, neighbor]);
      }
    }
  }
  return null;
}

// BMRCL distance slabs from the February 2025 fare revision (same as tools/build-pages.mjs).
function estimateFare(path) {
  const slabs = [[2, 10], [4, 20], [6, 30], [8, 40], [10, 50], [15, 60], [20, 70], [25, 80], [Infinity, 90]];
  const km = path.slice(1).reduce((total, station, i) => total + getDistanceInKm(STATIONS[path[i]].lat, STATIONS[path[i]].lng, STATIONS[station].lat, STATIONS[station].lng), 0);
  return slabs.find(([max]) => km <= max)[1];
}

function renderUnselectedDualDirections(boardingStation) {
  const container = document.getElementById('unselected-dual-container');
  if (!container) return;
  container.innerHTML = '';
  currentPanel = 'unselected';
  currentRoutePath = [];

  const quickContainer = document.getElementById('quick-schedules-container');
  if (quickContainer) quickContainer.style.display = 'none';

  updatePanelVisibility();
  renderMetroMap();

  if (!boardingStation || !STATIONS[boardingStation]) return;

  if (STATIONS[boardingStation].line === "Pink Line" && isPinkBeforeStart()) {
    container.innerHTML = `<div class="next-train-box"><div><div class="time-title">Opens 13 Nov</div><div class="time-sub">${PINK_UPCOMING_NOTE}</div></div></div>`;
    return;
  }

  const stationLine = STATIONS[boardingStation]?.line;
  const directionsByLine = {
    "Purple Line": [
      { label: "Platform 1", dir: "Towards Whitefield (Kadugodi)", line: "Purple Line" },
      { label: "Platform 2", dir: "Towards Challaghatta", line: "Purple Line" }
    ],
    "Green Line": [
      { label: "Platform 2", dir: "Towards Silk Institute", line: "Green Line" },
      { label: "Platform 1", dir: "Towards Madavara", line: "Green Line" }
    ],
    "Yellow Line": [
      { label: "Platform 2", dir: "Towards Delta electronics Bommasandra", line: "Yellow Line" },
      { label: "Platform 1", dir: "Towards Rashtreeya Vidyalaya Road", line: "Yellow Line" }
    ],
    "Pink Line": [
      { label: "Platform not announced", dir: "Towards Tavarekere", line: "Pink Line" },
      { label: "Platform not announced", dir: "Towards Kalena Agrahara", line: "Pink Line" }
    ]
  };
  const INTERCHANGE_DIRECTIONS = {
    "Nadaprabhu Kempegowda (Majestic)": [
      { ...directionsByLine["Purple Line"][0], label: "Platform 1 (Level 1)" },
      { ...directionsByLine["Purple Line"][1], label: "Platform 2 (Level 1)" },
      { ...directionsByLine["Green Line"][0], label: "Platform 4 (Level 2)" },
      { ...directionsByLine["Green Line"][1], label: "Platform 3 (Level 2)" }
    ],
    "Rashtreeya Vidyalaya Road": [
      { ...directionsByLine["Green Line"][0], label: "Platform 2 (Green Line)" },
      { ...directionsByLine["Green Line"][1], label: "Platform 1 (Green Line)" },
      { ...directionsByLine["Yellow Line"][0], label: "Platform 3 (Yellow Line Concourse)" }
    ],
    "Jayadeva Hospital": [
      ...directionsByLine["Yellow Line"],
      ...directionsByLine["Pink Line"]
    ]
  };
  const directions = (INTERCHANGE_DIRECTIONS[boardingStation] || directionsByLine[stationLine] || [])
    .filter(d => !d.dir.endsWith(boardingStation)); // No train runs towards the station you're already at

  directions.forEach(d => {
    const schedule = getNextTrainArrival({ direction: d.dir, line: d.line, station: boardingStation });
    if (!schedule) return;
    const box = document.createElement('div');
    box.className = 'next-train-box';
    box.innerHTML = `
      <div>
        <div class="time-title">${d.label} • ${d.dir}</div>
        <div class="time-sub">${schedule.detail || ''}</div>
      </div>
      <div class="time-val ${!schedule.isAvailable ? 'no-service' : ''}">${schedule.mins || 'N/A'}</div>
    `;
    container.appendChild(box);
  });
}

function renderQuickSchedulesBar(platInfo, schedules) {
  const container = document.getElementById('quick-schedules-container');
  const list = document.getElementById('quick-schedules-list');

  if (!container || !list) return;

  if (!schedules || !Array.isArray(schedules) || schedules.length === 0 || !schedules[0]?.isAvailable) {
    container.style.display = 'none';
    return;
  }

  const visibleSchedules = schedules.slice(0, 5);

  if (selectedTrainTimestamp != null) {
    const matchIdx = visibleSchedules.findIndex(s => s.dateObj && Math.abs(s.dateObj.getTime() - selectedTrainTimestamp) < 60000);
    if (matchIdx !== -1) {
      selectedTrainIndex = matchIdx;
    } else {
      selectedTrainIndex = 0;
      if (visibleSchedules[0] && visibleSchedules[0].dateObj) {
        selectedTrainTimestamp = visibleSchedules[0].dateObj.getTime();
      }
    }
  } else if (visibleSchedules[0] && visibleSchedules[0].dateObj) {
    selectedTrainIndex = 0;
    selectedTrainTimestamp = visibleSchedules[0].dateObj.getTime();
  }

  list.innerHTML = '';

  visibleSchedules.forEach((schedule, idx) => {
    if (!schedule) return;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `quick-schedule-chip ${idx === selectedTrainIndex ? 'active' : ''}`;
    chip.innerHTML = `🚆 in ${schedule.minsNumeric} min${schedule.minsNumeric > 1 ? 's' : ''}`;

    chip.addEventListener('click', () => {
      trackEvent('train_chip_select', { position: idx + 1 });
      selectedTrainIndex = idx;
      if (schedule.dateObj) {
        selectedTrainTimestamp = schedule.dateObj.getTime();
      }
      document.querySelectorAll('.quick-schedule-chip').forEach((c, i) => {
        c.classList.toggle('active', i === idx);
      });
      updateRouteScheduleView(visibleSchedules);
    });

    list.appendChild(chip);
  });

  container.style.display = 'block';
}

function renderSingleSelectedRouteTrain(platInfo, schedules) {
  const container = document.getElementById('single-route-train-container');
  if (!container) return null;
  container.innerHTML = '';

  if (!schedules || !Array.isArray(schedules) || schedules.length === 0) {
    container.innerHTML = '<div class="next-train-box">No train schedule available.</div>';
    return null;
  }

  const visibleSchedules = schedules.slice(0, 5);
  const activeSchedule = visibleSchedules[selectedTrainIndex] || visibleSchedules[0];

  if (!activeSchedule) {
    container.innerHTML = '<div class="next-train-box">No train schedule available.</div>';
    return null;
  }

  const box = document.createElement('div');
  box.className = 'next-train-box active-route-dir';
  box.innerHTML = `
    <div>
      <div class="time-title">
        ${platInfo?.platform || 'Platform'} • ${platInfo?.direction || 'Route'}
        <span class="live-tag">SELECTED TRAIN</span>
      </div>
      <div class="time-sub">${activeSchedule.detail || ''}</div>
    </div>
    <div class="time-val ${!activeSchedule.isAvailable ? 'no-service' : ''}">${activeSchedule.mins || 'N/A'}</div>
  `;
  container.appendChild(box);

  return activeSchedule;
}

function refreshSelectedRouteJourney() {
  const path = currentRoutePath;
  if (!path || !Array.isArray(path) || path.length < 2) return;

  const firstPlatInfo = getPlatformDetails(path[0], path[1]);
  const schedules = isUpcomingRoute(path) ? [] : getMultipleUpcomingTrainArrivals({ ...firstPlatInfo, station: path[0] }, 5);
  renderQuickSchedulesBar(firstPlatInfo, schedules);
  updateRouteScheduleView(schedules);
}

/**
 * JOURNEY VIEW TIMELINE RENDERER WITH LIVE PROXIMITY HIGHLIGHTS
 */
function updateRouteScheduleView(schedules) {
  const path = currentRoutePath;
  if (!path || !Array.isArray(path) || path.length < 2) return;

  const firstPlatInfo = getPlatformDetails(path[0], path[1]);
  const upcomingRoute = isUpcomingRoute(path);
  const activeSchedule = upcomingRoute ? null : renderSingleSelectedRouteTrain(firstPlatInfo, schedules);

  const upcomingBanner = document.getElementById('upcoming-route-banner');
  if (upcomingBanner) {
    upcomingBanner.textContent = upcomingRoute ? PINK_UPCOMING_NOTE : '';
    upcomingBanner.style.display = upcomingRoute ? 'block' : 'none';
  }
  if (upcomingRoute) {
    const trainContainer = document.getElementById('single-route-train-container');
    if (trainContainer) trainContainer.innerHTML = '';
  }

  const noServiceBanner = document.getElementById('no-service-banner');
  if (noServiceBanner) {
    if (!upcomingRoute && (!activeSchedule || !activeSchedule.isAvailable)) {
      noServiceBanner.style.display = 'block';
    } else {
      noServiceBanner.style.display = 'none';
    }
  }

  let runningTime = (activeSchedule && activeSchedule.dateObj) ? new Date(activeSchedule.dateObj.getTime()) : new Date();

  const timeline = document.getElementById('timeline');
  if (!timeline) return;
  timeline.innerHTML = '';

  let currentLine = null;

  for (let i = 0; i < path.length; i++) {
    const station = path[i];
    if (!station || !STATIONS[station]) continue;

    const isStart = i === 0;
    const isEnd = i === path.length - 1;
    const nextStation = path[i + 1];
    const liveTagHTML = getLiveStatusTag(station);

    if (i > 0) {
      const prevStation = path[i - 1];
      const isPrevInterchange = STATIONS[prevStation]?.line === "Interchange";
      const extraMins = isPrevInterchange ? 5 : 2.5;
      runningTime = new Date(runningTime.getTime() + extraMins * 60000);
    }
    // Once the rider has actually been at a station, its time is the real one and later stops follow from it.
    if (i > 0 && routeReachedAt[i] !== undefined) runningTime = new Date(routeReachedAt[i]);

    const timeTagHTML = upcomingRoute
      ? (STATIONS[station].line === "Pink Line" ? `<span class="arrival-time-tag upcoming-tag">From 13 Nov</span>` : '')
      : (activeSchedule && activeSchedule.isAvailable)
      ? `<span class="arrival-time-tag">${isStart ? 'Dep:' : 'Arr:'} ${runningTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>`
      : `<span class="arrival-time-tag no-service-tag">No Service</span>`;

    let stepDiv = document.createElement('div');
    stepDiv.className = 'step' + (liveTagHTML ? ' live-location-active' : '');

    if (isStart) {
      const platInfo = getPlatformDetails(station, nextStation);
      currentLine = platInfo.line;
      const colorClass = currentLine === "Purple Line" ? "purple" : (currentLine === "Yellow Line" ? "yellow" : (currentLine === "Pink Line" ? "pink" : "green"));

      stepDiv.innerHTML = `
        <div class="badge ${colorClass}">1</div>
        <div class="step-content">
          <div class="step-header-row">
            <div class="step-title">
              Boarding at ${station}
              ${liveTagHTML}
            </div>
            ${timeTagHTML}
          </div>
          <div class="step-desc">Board the <strong>${currentLine}</strong> train.</div>
          <div class="platform-tag">${platInfo.platform} • ${platInfo.direction}</div>
        </div>
      `;
    } else if (isEnd) {
      const colorClass = currentLine === "Purple Line" ? "purple" : (currentLine === "Yellow Line" ? "yellow" : (currentLine === "Pink Line" ? "pink" : "green"));
      stepDiv.innerHTML = `
        <div class="badge ${colorClass}">✓</div>
        <div class="step-content">
          <div class="step-header-row">
            <div class="step-title">
              Arrive at ${station}
              ${liveTagHTML}
            </div>
            ${timeTagHTML}
          </div>
          <div class="step-desc">Exit through fare gates. Journey complete.</div>
        </div>
      `;
    } else if (STATIONS[station].line === "Interchange" || station === "Jayadeva Hospital") {
      const nextPlat = getPlatformDetails(station, nextStation);
      const lineChanged = currentLine !== nextPlat.line;
      currentLine = nextPlat.line;

      if (!lineChanged) {
        const colorClass = currentLine === "Purple Line" ? "purple" : (currentLine === "Yellow Line" ? "yellow" : (currentLine === "Pink Line" ? "pink" : "green"));
        stepDiv.innerHTML = `
          <div class="badge ${colorClass}">•</div>
          <div class="step-content">
            <div class="step-header-row">
              <div class="step-title">
                ${station}
                ${liveTagHTML}
              </div>
              ${timeTagHTML}
            </div>
            <div class="step-desc">En-route station</div>
          </div>
        `;
      } else {
        stepDiv.innerHTML = `
          <div class="badge interchange">⇄</div>
          <div class="step-content">
            <div class="step-header-row">
              <div class="step-title">
                Interchange at ${station}
                ${liveTagHTML}
              </div>
              ${timeTagHTML}
            </div>
            <div class="alert"><strong>Line Switch:</strong> Transfer to <strong>${nextPlat.line}</strong> using concourse walkway/stairs.</div>
            <div class="platform-tag">${nextPlat.platform} • ${nextPlat.direction}</div>
          </div>
        `;
      }
    } else {
      const colorClass = currentLine === "Purple Line" ? "purple" : (currentLine === "Yellow Line" ? "yellow" : (currentLine === "Pink Line" ? "pink" : "green"));
      stepDiv.innerHTML = `
        <div class="badge ${colorClass}">•</div>
        <div class="step-content">
          <div class="step-header-row">
            <div class="step-title">
              ${station}
              ${liveTagHTML}
            </div>
            ${timeTagHTML}
          </div>
          <div class="step-desc">En-route station</div>
        </div>
      `;
    }

    timeline.appendChild(stepDiv);
  }
}

function updatePanelVisibility() {
  const mapCard = document.getElementById('map-card');
  const unselectedCard = document.getElementById('unselected-card');
  const resultCard = document.getElementById('result-card');
  const journeyBtn = document.getElementById('journey-view-btn');
  const mapBtn = document.getElementById('map-view-btn');

  if (mapCard) mapCard.style.display = activeView === 'map' ? 'block' : 'none';
  if (unselectedCard) unselectedCard.style.display = activeView === 'journey' && currentPanel === 'unselected' ? 'block' : 'none';
  if (resultCard) resultCard.style.display = activeView === 'journey' && currentPanel === 'result' ? 'block' : 'none';
  if (journeyBtn) journeyBtn.classList.toggle('active', activeView === 'journey');
  if (mapBtn) mapBtn.classList.toggle('active', activeView === 'map');
}

// Google Analytics events for planner use (no personal data: station names only).
function trackEvent(name, params = {}) {
  try { if (typeof window.gtag === 'function') window.gtag('event', name, params); } catch (e) { /* never break the planner */ }
}

function calculateRoute(isGpsUpdate = false) {
  const fromInput = document.getElementById('from-input');
  const toInput = document.getElementById('to-input');

  const start = normalizeStationName(fromInput ? fromInput.value : '');
  const end = normalizeStationName(toInput ? toInput.value : '');

  if (!start || !STATIONS[start]) {
    if (!isGpsUpdate) { trackEvent('route_error', { reason: 'invalid_from' }); alert("Please select a valid boarding station or landmark from the search dropdown!"); }
    return;
  }

  if (!end || !STATIONS[end]) {
    if (!isGpsUpdate) { trackEvent('route_error', { reason: 'invalid_to' }); alert("Please select a valid destination station or landmark from the search dropdown!"); }
    return;
  }

  if (start === end) {
    if (!isGpsUpdate) { trackEvent('route_error', { reason: 'same_station' }); alert("Source and Destination cannot resolve to the same metro station!"); }
    return;
  }

  const path = findShortestPath(start, end);
  if (!path || !Array.isArray(path) || path.length < 2) {
    if (!isGpsUpdate) { trackEvent('route_error', { reason: 'no_route' }); alert("Unable to find a valid metro route between the selected stations."); }
    return;
  }

  const routeChanged = !currentRoutePath || currentRoutePath.length === 0 || 
                        currentRoutePath[0] !== start || 
                        currentRoutePath[currentRoutePath.length - 1] !== end;

  currentRoutePath = path;

  if (routeChanged) {
    stopActiveAlarm(); // Stop active alarm sound/modal when destination/route changes
    currentStationIndexOnRoute = 0;
    pendingRouteRecoveryIndex = null;
    resetUndergroundEstimate();
    if (!isGpsUpdate) {
      selectedTrainIndex = 0;
      selectedTrainTimestamp = null;
    }
  }

  if (!isGpsUpdate) requestLeafletAutoFit(true);

  currentPanel = 'result';
  updatePanelVisibility();
  renderMetroMap();

  const totalStops = path.length - 1;
  const jayadevaIdx = path.indexOf("Jayadeva Hospital");
  const changesAtJayadeva = jayadevaIdx > 0 && jayadevaIdx < path.length - 1 &&
    getLineForSegment(path[jayadevaIdx - 1], "Jayadeva Hospital") !== getLineForSegment("Jayadeva Hospital", path[jayadevaIdx + 1]);
  const isInterchange = path.includes("Nadaprabhu Kempegowda (Majestic)") || path.includes("Rashtreeya Vidyalaya Road") || changesAtJayadeva;
  const estTimeMinutes = totalStops * 2.5 + (isInterchange ? 5 : 0);
  const calculatedFare = estimateFare(path);

  const metricFare = document.getElementById('metric-fare');
  const metricTime = document.getElementById('metric-time');
  const metricStops = document.getElementById('metric-stops');

  if (metricFare) metricFare.innerText = `₹${calculatedFare}`;
  if (metricTime) metricTime.innerText = `~${Math.round(estTimeMinutes)} mins`;
  if (metricStops) metricStops.innerText = totalStops;

  updateAlarmButtonUI();

  if (routeChanged) {
    trackEvent('route_planned', {
      from_station: start,
      to_station: end,
      stops: totalStops,
      fare: calculatedFare,
      interchange: isInterchange ? 'yes' : 'no',
      from_source: fromStationSource || 'manual',
      trigger: isGpsUpdate ? 'gps' : 'user'
    });
  }

  const firstPlatInfo = getPlatformDetails(path[0], path[1]);
  const schedules = isUpcomingRoute(path) ? [] : getMultipleUpcomingTrainArrivals({ ...firstPlatInfo, station: path[0] }, 5);

  renderQuickSchedulesBar(firstPlatInfo, schedules);
  updateRouteScheduleView(schedules);
}

function updateCurrentRouteScheduleFromSelection() {
  if (!currentRoutePath || !Array.isArray(currentRoutePath) || currentRoutePath.length < 2) return;
  refreshSelectedRouteJourney();
}

function updateRouteFromInputs(isDynamicUpdate = false) {
  const fromInput = document.getElementById('from-input');
  const toInput = document.getElementById('to-input');

  const start = normalizeStationName(fromInput ? fromInput.value : '');
  const end = normalizeStationName(toInput ? toInput.value : '');

  if (start && end && STATIONS[start] && STATIONS[end] && start !== end) {
    calculateRoute(isDynamicUpdate);
    return;
  }

  if (isDynamicUpdate && currentRoutePath && currentRoutePath.length > 1) {
    return;
  }

  stopActiveAlarm();

  if (start && STATIONS[start]) {
    showBoardingDirections();
    return;
  }

  currentPanel = 'unselected';
  currentRoutePath = [];
  selectedTrainTimestamp = null;
  currentStationIndexOnRoute = 0;
  pendingRouteRecoveryIndex = null;
  resetUndergroundEstimate();
  const quickContainer = document.getElementById('quick-schedules-container');
  if (quickContainer) quickContainer.style.display = 'none';

  updatePanelVisibility();
  renderMetroMap();
}

function showBoardingDirections() {
  currentPanel = 'unselected';
  currentRoutePath = [];
  selectedTrainTimestamp = null;
  currentStationIndexOnRoute = 0;
  pendingRouteRecoveryIndex = null;
  resetUndergroundEstimate();
  updatePanelVisibility();

  const fromInput = document.getElementById('from-input');
  const currentFrom = normalizeStationName(fromInput ? fromInput.value : '');
  if (currentFrom && STATIONS[currentFrom]) renderUnselectedDualDirections(currentFrom);
  renderMetroMap();
}

function syncFromFieldWithLiveLocation(nearestStation, shouldUpdateRoute = true) {
  const fromInput = document.getElementById('from-input');
  const fromClear = document.getElementById('from-clear');
  if (!fromInput || !fromClear) return false;

  if (fromStationSource !== 'live' || !nearestStation) return false;

  // Preserve user's planned From station
  if (currentRoutePath && currentRoutePath.length > 1 && fromInput.value.trim().length > 0) {
    return false;
  }

  fromInput.value = nearestStation;
  if (fromClear) fromClear.style.display = 'none';

  if (shouldUpdateRoute) {
    renderUnselectedDualDirections(nearestStation);
    updateRouteFromInputs(true);
  }

  return true;
}

function updateLiveDistanceStatus(distanceLabel, nearestStation) {
  const statusDiv = document.getElementById('gps-status');
  if (!statusDiv) return;
  let nextStatusText = '';

  if (nearestStation) {
    let statusText = 'Nearest station:';
    if (currentLiveStatus === 'HERE' && isUndergroundEstimateActive()) {
      nextStatusText = `Underground, no GPS: train stopped at <strong>${nearestStation}</strong> (counted from train stops).`;
    } else if (currentLiveStatus === 'HERE') {
      statusText = 'You are at';
    } else if (currentLiveStatus === 'LEAVING') {
      const currentStation = currentRoutePath[currentStationIndexOnRoute];
      const nextStation = currentRoutePath[currentStationIndexOnRoute + 1] || nearestStation;
      nextStatusText = `Left <strong>${currentStation}</strong> and approaching <strong>${nextStation}</strong> (${distanceLabel} away).`;
    } else if (currentLiveStatus === 'APPROACHING') {
      statusText = 'Approaching';
    } else {
      statusText = 'In transit towards';
    }
    if (!nextStatusText) {
      nextStatusText = `${statusText} <strong>${nearestStation}</strong> (${distanceLabel} away).`;
    }
  } else {
    nextStatusText = 'Live location active, searching for nearest metro station...';
  }

  // GPS fixes arrive frequently; avoid repainting the status when its value is unchanged.
  if (nextStatusText !== lastRenderedLiveStatusText) {
    statusDiv.innerHTML = nextStatusText;
    lastRenderedLiveStatusText = nextStatusText;
  }
}

/**
 * PURE DEVICE-BASED LIVE MOTION & DIRECTION VECTOR ENGINE
 */
function applyDetectedPosition(position, statusDiv) {
  if (!position || !position.coords) return;
  const userLat = position.coords.latitude;
  const userLng = position.coords.longitude;
  const currentTime = Date.now();
  const previousUserLat = lastUserLat;
  const previousUserLng = lastUserLng;

  if (userLat == null || userLng == null) return;

  lastUserLat = userLat;
  lastUserLng = userLng;
  lastGPSFixTime = currentTime;

  let nearestStation = null;
  let minDistanceMeters = Infinity;
  let computedStatus = null;

  // Device-Pure Route Tracking
  if (currentRoutePath && currentRoutePath.length > 1) {
    let activeIdx = currentStationIndexOnRoute;

    // Jumps can't be undone, so a recovery needs an accurate fix confirmed by the next one.
    const accuracy = position.coords.accuracy;
    const fixIsAccurate = accuracy == null || accuracy <= ROUTE_RECOVERY_MAX_ACCURACY_METERS;
    if (fixIsAccurate) {
      lastAccurateFixTime = currentTime;
      undergroundEstimateTime = null;
    } else if (isUndergroundEstimateActive(currentTime)) {
      return; // A rough tunnel fix must not overwrite the station counted from train stops.
    } else if (isGpsWeak(currentTime)) {
      showNoGpsStatus(currentTime);
      return; // A rough fix (tunnel, cell tower) is not trusted to place the rider.
    }
    const recoveryIdx = fixIsAccurate ? findRouteRecoveryIndex(userLat, userLng, activeIdx) : -1;
    if (recoveryIdx >= 0 && pendingRouteRecoveryIndex !== null && recoveryIdx >= pendingRouteRecoveryIndex) {
      activeIdx = recoveryIdx;
      currentStationIndexOnRoute = recoveryIdx;
      markRouteReached(recoveryIdx, currentTime);
      lastRouteMovementDirection = 'FORWARD';
      pendingRouteRecoveryIndex = null;
    } else {
      pendingRouteRecoveryIndex = recoveryIdx >= 0 ? recoveryIdx : null;
    }

    const currStation = currentRoutePath[activeIdx];
    const currCoords = STATIONS[currStation];
    const currDist = currCoords ? (getDistanceInKm(userLat, userLng, currCoords.lat, currCoords.lng) * 1000) : Infinity;

    const nextIdx = Math.min(activeIdx + 1, currentRoutePath.length - 1);
    const nextStation = currentRoutePath[nextIdx];
    const nextCoords = STATIONS[nextStation];
    const nextDist = nextCoords ? (getDistanceInKm(userLat, userLng, nextCoords.lat, nextCoords.lng) * 1000) : Infinity;
    const movingTowardsNext = nextCoords && isMovingTowardsStation(previousUserLat, previousUserLng, userLat, userLng, nextCoords);

    // GPS positions trail the train by 20-30 s, so the phone's speed (and the motion sensors, see
    // handleTrainStop / handleTrainDepart) decide arrival and departure as they happen.
    const speed = (position.coords.speed != null && position.coords.speed >= 0) ? position.coords.speed : null;
    const stopped = speed !== null && speed < 1;
    const moving = speed !== null && speed > 3;
    const arrivedNext = nextIdx > activeIdx && ((nextDist <= ROUTE_HERE_METERS && !moving) || (stopped && nextDist <= ROUTE_STOPPED_NEAR_METERS));
    const stillAtCurrent = (currDist <= ROUTE_HERE_METERS && !moving && departedRouteIdx !== activeIdx)
      || (stopped && currDist <= ROUTE_STOPPED_NEAR_METERS);

    if (arrivedNext) {
      currentStationIndexOnRoute = nextIdx;
      markRouteReached(nextIdx, currentTime);
      departedRouteIdx = null;
      nearestStation = nextStation;
      minDistanceMeters = nextDist;
      computedStatus = 'HERE';
      lastRouteMovementDirection = null;
    } else if (stillAtCurrent) {
      markRouteReached(activeIdx, currentTime);
      if (stopped) departedRouteIdx = null;
      nearestStation = currStation;
      minDistanceMeters = currDist;

      computedStatus = 'HERE';
      lastRouteMovementDirection = null;
    } else {
      nearestStation = nextStation;
      minDistanceMeters = nextDist;

      if (movingTowardsNext || (moving && currDist <= ROUTE_HERE_METERS)) {
        lastRouteMovementDirection = 'FORWARD';
      }
      if (moving && currDist <= ROUTE_HERE_METERS) departedRouteIdx = activeIdx;

      // Keep a confirmed direction through GPS jitter. The active station only
      // changes after the next station's HERE threshold is reached.
      if (lastRouteMovementDirection === 'FORWARD' || departedRouteIdx === activeIdx) {
        computedStatus = 'LEAVING';
      } else {
        computedStatus = null;
      }
    }
  } else {
    // Standard standalone GPS fallback
    const match = findNearestStationForCoordinates(userLat, userLng);
    if (match) {
      nearestStation = match.station;
      minDistanceMeters = match.distanceMeters;

      if (minDistanceMeters <= HERE_THRESHOLD_METERS) {
        computedStatus = 'HERE';
      } else if (minDistanceMeters <= PROXIMITY_THRESHOLD_METERS) {
        computedStatus = 'APPROACHING';
      } else {
        computedStatus = null;
      }
    }
  }

  if (nearestStation) {
    const statusChanged = nearestStation !== currentNearestStation || computedStatus !== currentLiveStatus;
    currentNearestStation = nearestStation;
    currentNearestStationDistanceMeters = minDistanceMeters;
    currentLiveStatus = computedStatus;

    const distanceLabel = getDistanceLabel(currentNearestStationDistanceMeters);

    if (fromStationSource === 'live') {
      if (statusChanged && (!currentRoutePath || currentRoutePath.length < 2)) {
        syncFromFieldWithLiveLocation(nearestStation, true);
      }
      updateLiveDistanceStatus(distanceLabel, nearestStation);
    } else {
      updateLiveDistanceStatus(distanceLabel, nearestStation);
    }

    checkDestinationAlarm(currentNearestStation, currentNearestStationDistanceMeters);

    if (statusChanged) {
      renderMetroMap();
      updateCurrentRouteScheduleFromSelection();
    }
  }
}

function startGPSLiveTracking() {
  const statusDiv = document.getElementById('gps-status');

  if (!('geolocation' in navigator)) {
    if (statusDiv) statusDiv.innerText = 'Live location data cannot be fetched due to lack of location permission.';
    return;
  }

  if (!window.isSecureContext && location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    if (statusDiv) statusDiv.innerText = 'Live location data cannot be fetched due to lack of location permission.';
    return;
  }

  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  isTracking = true;

  const locationOptions = { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 };
  const handleSuccess = (position) => {
    applyDetectedPosition(position, statusDiv);
  };
  const handleError = (error) => {
    // Only a refusal stops tracking. A timeout or "position unavailable" is what tunnels do:
    // keep watching and say there is no signal, so the dot moves as soon as GPS returns.
    if (error && error.code === 1) {
      isTracking = false;
      if (statusDiv) statusDiv.innerText = 'Live location data cannot be fetched due to lack of location permission.';
      return;
    }
    if (!showNoGpsStatus() && statusDiv) {
      const text = 'No GPS signal right now (underground or indoors). Waiting for signal: your station updates as soon as GPS comes back.';
      if (text !== lastRenderedLiveStatusText) { statusDiv.innerHTML = text; lastRenderedLiveStatusText = text; }
    }
  };

  try {
    navigator.geolocation.getCurrentPosition(handleSuccess, handleError, locationOptions);
    watchId = navigator.geolocation.watchPosition(handleSuccess, handleError, locationOptions);
  } catch (err) {
    isTracking = false;
    if (statusDiv) statusDiv.innerText = 'Live location data cannot be fetched due to lack of location permission.';
  }
}

function setFromStationSource(source) {
  fromStationSource = source;
  const fromInput = document.getElementById('from-input');
  const fromClear = document.getElementById('from-clear');
  const toggleCheckbox = document.getElementById('location-toggle');
  const toggleLabel = document.getElementById('toggle-mode-label');

  const isLive = source === 'live';

  if (toggleCheckbox) toggleCheckbox.checked = isLive;
  if (toggleLabel) toggleLabel.innerText = isLive ? 'Live Location' : 'Manual Entry';

  const sourceHelper = document.getElementById('from-source-helper');
  if (sourceHelper) {
    sourceHelper.innerText = isLive
      ? 'Type any station or place across India — we will auto-fill the nearest Bengaluru metro station.'
      : 'Search and choose your boarding station or landmark manually.';
  }

  if (fromInput) {
    fromInput.readOnly = false;
    fromInput.placeholder = isLive ? 'Auto-filled from GPS or search place...' : 'Search starting place or station...';
  }

  if (fromClear) {
    fromClear.style.display = (isLive || !fromInput?.value.trim()) ? 'none' : 'flex';
  }
}

function updateMapStats() {
  const stopsStat = document.getElementById('map-stops-stat');
  const linesStat = document.getElementById('map-lines-stat');
  if (!stopsStat || !linesStat) return;

  if (!currentRoutePath || !Array.isArray(currentRoutePath) || currentRoutePath.length < 2) {
    stopsStat.textContent = '-- stops';
    linesStat.textContent = 'Overview';
    return;
  }

  const lineNames = new Set();
  for (let i = 0; i < currentRoutePath.length - 1; i++) {
    lineNames.add(getLineForSegment(currentRoutePath[i], currentRoutePath[i + 1]));
  }

  const stops = currentRoutePath.length - 1;
  stopsStat.textContent = `${stops} stop${stops === 1 ? '' : 's'}`;
  linesStat.textContent = `${lineNames.size} line${lineNames.size === 1 ? '' : 's'}`;
}

function requestLeafletAutoFit(resetTouch = false) {
  leafletAutoFitRequested = true;
  if (resetTouch) leafletUserTouched = false;
}

function setActiveView(view) {
  activeView = view;
  if (view === 'map') requestLeafletAutoFit(false);
  updatePanelVisibility();
  renderMetroMap();
}

function stationLatLng(stationName) {
  if (!stationName || !STATIONS[stationName]) return null;
  const station = STATIONS[stationName];
  return (station.lat != null && station.lng != null) ? [station.lat, station.lng] : null;
}

function canUseLeafletMap() {
  return typeof L !== 'undefined' && Boolean(document.getElementById('leaflet-map'));
}

function uniqueMapEdges() {
  const seen = new Set();
  const edges = [];

  Object.keys(STATIONS).forEach((stationName) => {
    const neighbors = ADJACENCY[stationName] || [];
    neighbors.forEach((neighborName) => {
      const edgeKey = [stationName, neighborName].sort().join('|');
      if (seen.has(edgeKey)) return;
      seen.add(edgeKey);
      edges.push([stationName, neighborName]);
    });
  });

  return edges;
}

function getRouteLineAt(index) {
  if (!currentRoutePath || !Array.isArray(currentRoutePath) || currentRoutePath.length < 2) return 'Interchange';

  const stationName = currentRoutePath[index];
  const nextStation = currentRoutePath[index + 1];
  const previousStation = currentRoutePath[index - 1];

  if (nextStation) return getLineForSegment(stationName, nextStation);
  if (previousStation) return getLineForSegment(previousStation, stationName);
  return 'Interchange';
}

function initLeafletMap() {
  if (!canUseLeafletMap()) return false;
  if (leafletMap) return true;

  try {
    leafletMap = L.map('leaflet-map', {
      zoomControl: true,
      attributionControl: true
    }).setView([12.9716, 77.5946], 11);

    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics'
    });

    const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    });

    street.addTo(leafletMap);
    leafletBaseLayers = { 'Street map': street, 'Satellite': satellite };
    L.control.layers(leafletBaseLayers, null, { position: 'topright' }).addTo(leafletMap);
    leafletLayerGroup = L.layerGroup().addTo(leafletMap);
    leafletMapPickLayer = L.layerGroup().addTo(leafletMap);
    leafletMap.on('click', handleLeafletMapPick);
    leafletMap.on('dragstart zoomstart', () => {
      if (!leafletProgrammaticFit) leafletUserTouched = true;
    });
    setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 0);
    return true;
  } catch (e) {
    console.error("Leaflet initialization error:", e);
    return false;
  }
}

function hideMapPickOverlay() {
  const overlay = document.getElementById('map-pick-overlay');
  if (overlay) overlay.hidden = true;
  selectedMapCoordinates = null;
  if (leafletMapPickLayer) leafletMapPickLayer.clearLayers();
}

function openMapPickOverlay() {
  const overlay = document.getElementById('map-pick-overlay');
  const coordinates = document.getElementById('map-pick-coordinates');
  const station = document.getElementById('map-pick-station');
  if (!overlay) return;
  overlay.hidden = false;
  if (coordinates) coordinates.textContent = 'Search a place or click anywhere on the map';
  if (station) station.textContent = 'Select a result to find its nearest metro station.';
  document.getElementById('map-place-search')?.focus();
}

function showMapPickOverlay(lat, lng, nearestMatch) {
  const overlay = document.getElementById('map-pick-overlay');
  const coordinates = document.getElementById('map-pick-coordinates');
  const station = document.getElementById('map-pick-station');
  if (!overlay || !coordinates || !station || !nearestMatch) return;

  selectedMapCoordinates = { lat, lng };
  coordinates.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  station.innerHTML = `Nearest metro: <strong>${nearestMatch.station}</strong><span> ${getDistanceLabel(nearestMatch.distanceMeters)} away</span>`;
  overlay.hidden = false;

  if (leafletMapPickLayer) {
    leafletMapPickLayer.clearLayers();
    L.circleMarker([lat, lng], {
      radius: 7,
      color: '#ffffff',
      weight: 3,
      fillColor: '#ff375f',
      fillOpacity: 1
    }).addTo(leafletMapPickLayer);
  }
}

function handleLeafletMapPick(event) {
  if (!event || !event.latlng) return;
  const nearestMatch = findNearestStationForCoordinates(event.latlng.lat, event.latlng.lng);
  if (nearestMatch) showMapPickOverlay(event.latlng.lat, event.latlng.lng, nearestMatch);
}

function selectMapPlace(place) {
  const lat = parseFloat(place?.lat);
  const lng = parseFloat(place?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !leafletMap) return;

  const nearestMatch = findNearestStationForCoordinates(lat, lng);
  if (!nearestMatch) return;
  leafletMap.setView([lat, lng], Math.max(leafletMap.getZoom(), 15), { animate: true });
  showMapPickOverlay(lat, lng, nearestMatch);
  const results = document.getElementById('map-place-results');
  if (results) results.innerHTML = '';
}

function setupMapPlaceSearch() {
  const input = document.getElementById('map-place-search');
  const results = document.getElementById('map-place-results');
  if (!input || !results) return;

  const search = debounce(async () => {
    const query = input.value.trim();
    results.innerHTML = '';
    if (query.length < 3) return;

    const places = await searchOSMPlaces(query, true);
    places.forEach((place) => {
      const result = document.createElement('button');
      result.type = 'button';
      result.className = 'map-place-result';
      result.textContent = place.display_name || query;
      result.addEventListener('click', () => selectMapPlace(place));
      results.appendChild(result);
    });
  }, 450);

  input.addEventListener('input', search);
}

function applyMapPickToField(inputId) {
  if (!selectedMapCoordinates) return;
  const nearestMatch = findNearestStationForCoordinates(selectedMapCoordinates.lat, selectedMapCoordinates.lng);
  const input = document.getElementById(inputId);
  const helper = document.getElementById(inputId === 'from-input' ? 'from-source-helper' : 'to-source-helper');
  if (!nearestMatch || !input) return;

  input.value = nearestMatch.station;
  if (inputId === 'to-input') {
    const destinationClear = document.getElementById('to-clear');
    if (destinationClear) destinationClear.style.display = 'flex';
  }
  if (inputId === 'from-input') {
    setFromStationSource('manual');
    if (helper) helper.textContent = `Map location mapped to ${nearestMatch.station} (${getDistanceLabel(nearestMatch.distanceMeters)} away).`;
    renderUnselectedDualDirections(nearestMatch.station);
  } else {
    stopActiveAlarm();
    if (helper) helper.textContent = `Map location mapped to ${nearestMatch.station} (${getDistanceLabel(nearestMatch.distanceMeters)} away).`;
  }

  hideMapPickOverlay();
  requestLeafletAutoFit(true);
  updateRouteFromInputs(false);
  updateCurrentRouteScheduleFromSelection();
  setActiveView('journey');
  requestAnimationFrame(() => {
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

function renderLeafletMetroMap() {
  if (!initLeafletMap()) return false;

  const leafletEl = document.getElementById('leaflet-map');
  const htmlMap = document.getElementById('html-metro-map');
  if (leafletEl) leafletEl.classList.add('active');
  if (htmlMap) htmlMap.style.display = 'none';

  updateMapStats();
  if (leafletLayerGroup) leafletLayerGroup.clearLayers();

  const summary = document.getElementById('map-summary');
  const livePill = document.getElementById('map-live-pill');
  const from = normalizeStationName(document.getElementById('from-input')?.value || '');
  const to = normalizeStationName(document.getElementById('to-input')?.value || '');
  const isRouteMap = Array.isArray(currentRoutePath) && currentRoutePath.length > 1;
  const bounds = [];
  const routeEdgeKeys = new Set();
  const focusKey = isRouteMap ? `route:${currentRoutePath.join('|')}` : 'overview:network';
  const renderKey = [activeView, focusKey, from, to, currentNearestStation || '', leafletAutoFitRequested ? 'fit' : 'steady'].join('::');

  if (renderKey === lastLeafletRenderKey && !leafletAutoFitRequested) return true;
  lastLeafletRenderKey = renderKey;

  if (isRouteMap) {
    for (let i = 0; i < currentRoutePath.length - 1; i++) {
      routeEdgeKeys.add([currentRoutePath[i], currentRoutePath[i + 1]].sort().join('|'));
    }
  }

  const edges = isRouteMap
    ? currentRoutePath.slice(0, -1).map((stationName, index) => [stationName, currentRoutePath[index + 1]])
    : uniqueMapEdges();

  edges.forEach(([fromStation, toStation]) => {
    const fromLatLng = stationLatLng(fromStation);
    const toLatLng = stationLatLng(toStation);
    if (!fromLatLng || !toLatLng) return;

    const lineName = getLineForSegment(fromStation, toStation);
    const color = LINE_COLORS[lineName] || '#38bdf8';
    const edgeKey = [fromStation, toStation].sort().join('|');
    const highlighted = !isRouteMap || routeEdgeKeys.has(edgeKey);
    L.polyline([fromLatLng, toLatLng], {
      color,
      weight: highlighted ? 6 : 3,
      opacity: highlighted ? 0.95 : 0.35,
      dashArray: null,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(leafletLayerGroup);
    bounds.push(fromLatLng, toLatLng);
  });

  const stationList = isRouteMap
    ? Array.from(new Set([...currentRoutePath, currentNearestStation].filter(Boolean)))
    : Object.keys(STATIONS);

  stationList.forEach((stationName) => {
    const latLng = stationLatLng(stationName);
    const station = STATIONS[stationName];
    if (!latLng || !station) return;

    const routeIndex = isRouteMap ? currentRoutePath.indexOf(stationName) : -1;
    const selected = routeIndex > -1;
    const lineName = selected ? getRouteLineAt(routeIndex) : station.line;
    const color = LINE_COLORS[lineName] || LINE_COLORS.Interchange;
    const size = selected ? 20 : 16;
    const markerIcon = L.divIcon({
      className: '',
      html: `<div class="leaflet-station-marker ${selected ? 'selected' : ''}" style="--marker-color:${color}"></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });

    L.marker(latLng, { icon: markerIcon, title: stationName })
      .bindTooltip(shortMapLabel(stationName), {
        direction: 'top',
        offset: [0, -9],
        opacity: 0.95,
        permanent: selected,
        sticky: !selected,
        className: selected ? 'route-station-label' : 'station-label'
      })
      .addTo(leafletLayerGroup);
    bounds.push(latLng);
  });

  if (currentNearestStation && STATIONS[currentNearestStation]) {
    const liveLatLng = stationLatLng(currentNearestStation);
    if (liveLatLng) {
      const isInside = currentLiveStatus === 'HERE';
      const liveLabelText = isInside
        ? `Live (You are here): ${shortMapLabel(currentNearestStation)}`
        : (currentLiveStatus === 'APPROACHING' ? `Live (Approaching): ${shortMapLabel(currentNearestStation)}` : `Live: En-route near ${shortMapLabel(currentNearestStation)}`);

      const trainIcon = L.divIcon({
        className: '',
        html: '<div class="leaflet-train-marker">🚆</div>',
        iconSize: [34, 28],
        iconAnchor: [17, 14]
      });
      L.marker(liveLatLng, { icon: trainIcon, title: liveLabelText, zIndexOffset: 1000 })
        .bindTooltip(liveLabelText, {
          direction: 'bottom',
          offset: [0, 10],
          opacity: 0.98,
          permanent: true,
          className: 'live-location-label'
        })
        .addTo(leafletLayerGroup);
      bounds.push(liveLatLng);
    }
  }

  if (summary) {
    summary.textContent = isRouteMap
      ? `${from} to ${to} • ${currentRoutePath.length - 1} stops highlighted`
      : (STATIONS[from] ? `Boarding station selected: ${from}` : 'Allow GPS or choose places/stations to highlight your route.');
  }
  if (livePill) {
    const isInside = currentLiveStatus === 'HERE';
    livePill.textContent = currentNearestStation
      ? (isInside ? `Live: ${currentNearestStation}` : (currentLiveStatus === 'APPROACHING' ? `Approaching: ${currentNearestStation}` : `En-route near: ${currentNearestStation}`))
      : 'Live: waiting';
  }

  const focusBounds = isRouteMap ? currentRoutePath.map(stationLatLng).filter(Boolean) : bounds;
  const shouldAutoFitMap = activeView === 'map' && leafletAutoFitRequested && !leafletUserTouched;

  setTimeout(() => {
    if (activeView !== 'map' || !leafletMap) return;
    if (!shouldAutoFitMap) {
      leafletAutoFitRequested = false;
      return;
    }
    leafletMap.invalidateSize({ pan: false });
    leafletProgrammaticFit = true;
    leafletAutoFitRequested = false;
    leafletUserTouched = false;
    if (focusBounds.length) {
      leafletMap.fitBounds(focusBounds, { animate: false, padding: isRouteMap ? [18, 18] : [28, 28], maxZoom: isRouteMap ? 16 : 12 });
    } else {
      leafletMap.setView([12.9716, 77.5946], 11, { animate: false });
    }
    setTimeout(() => { leafletProgrammaticFit = false; }, 350);
  }, 0);
  return true;
}

function renderHtmlMetroMap() {
  const container = document.getElementById('html-metro-map');
  if (!container) return;

  updateMapStats();
  const summary = document.getElementById('map-summary');
  const livePill = document.getElementById('map-live-pill');
  const from = normalizeStationName(document.getElementById('from-input')?.value || '');
  const to = normalizeStationName(document.getElementById('to-input')?.value || '');

  container.innerHTML = `<div class="html-map-empty">Spatial HTML Fallback Map</div>`;

  if (summary) {
    summary.textContent = (currentRoutePath && currentRoutePath.length > 1)
      ? `${from} to ${to} • ${currentRoutePath.length - 1} stops highlighted`
      : (STATIONS[from] ? `Boarding station selected: ${from}` : 'Allow GPS or choose places/stations to highlight your route.');
  }

  if (livePill) {
    const isInside = currentLiveStatus === 'HERE';
    livePill.textContent = currentNearestStation
      ? (isInside ? `Live: ${currentNearestStation}` : (currentLiveStatus === 'APPROACHING' ? `Approaching: ${currentNearestStation}` : `En-route near: ${currentNearestStation}`))
      : 'Live: waiting';
  }
}

function renderMetroMap() {
  if (renderLeafletMetroMap()) return;

  const leafletEl = document.getElementById('leaflet-map');
  const htmlMap = document.getElementById('html-metro-map');
  if (leafletEl) leafletEl.classList.remove('active');
  if (htmlMap) htmlMap.style.display = '';

  renderHtmlMetroMap();
}

function setupAutocomplete(inputId, resultsId, helperId) {
  const input = document.getElementById(inputId);
  const results = document.getElementById(resultsId);
  const helper = document.getElementById(helperId);
  const clearBtn = document.getElementById(inputId === 'from-input' ? 'from-clear' : 'to-clear');

  if (!input || !results || !clearBtn) return;

  function updateClearButton() {
    if (inputId === 'to-input') {
      clearBtn.style.display = input.value.trim() ? 'flex' : 'none';
      return;
    }
    if (fromStationSource === 'live') {
      clearBtn.style.display = 'none';
      return;
    }
    clearBtn.style.display = input.value.trim() ? 'flex' : 'none';
  }

  const handleSearch = debounce(async () => {
    const query = input.value.trim();
    if (query.length < 2) {
      results.innerHTML = '';
      results.style.display = 'none';
      return;
    }

    results.innerHTML = '';
    const qLower = query.toLowerCase();

    // Direct Metro Station Matches
    const directStationMatches = stationNames.filter(name => name.toLowerCase().includes(qLower) || (qLower === 'iimb' && name === 'IIM Bangalore'));

    directStationMatches.forEach(st => {
      if (!STATIONS[st]) return;
      const item = document.createElement('div');
      item.className = 'autocomplete-item';
      const lineType = STATIONS[st].line ? STATIONS[st].line.split(' ')[0] : 'Purple';
      item.innerHTML = `
        <div class="item-main-row">
          <span>🚆 ${st}</span>
          <span class="line-badge-sm ${lineType}">${lineType}</span>
        </div>
        <span class="station-match-badge">Direct Metro Station</span>
      `;

      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        trackEvent('place_selected', { field: inputId === 'to-input' ? 'to' : 'from', match: 'station' });
        input.value = st;
        results.style.display = 'none';
        updateClearButton();

        if (inputId === 'to-input') {
          stopActiveAlarm();
          updateDestinationHelperLabel();
        } else if (inputId === 'from-input') {
          renderUnselectedDualDirections(st);
          if (helper) helper.innerText = `Boarding station set to ${st}.`;
        }

        requestLeafletAutoFit(true);
        updateRouteFromInputs(false);
        updateCurrentRouteScheduleFromSelection();
        input.blur();
      });

      results.appendChild(item);
    });

    // OpenStreetMap Places
    if (query.length >= 3) {
      const isToField = inputId === 'to-input';
      const places = await searchOSMPlaces(query, isToField);

      places.forEach(place => {
        if (!place || !place.lat || !place.lon) return;
        const lat = parseFloat(place.lat);
        const lon = parseFloat(place.lon);
        const match = findNearestStationForCoordinates(lat, lon);

        if (!match) return;

        const { station, distanceMeters } = match;
        const distLabel = getDistanceLabel(distanceMeters);
        const shortPlaceName = place.display_name ? place.display_name.split(',').slice(0, 2).join(',') : query;

        const item = document.createElement('div');
        item.className = 'autocomplete-item';
        item.innerHTML = `
          <div class="item-main-row">
            <span>📍 ${shortPlaceName}</span>
          </div>
          <span class="station-match-badge">Nearest: ${station} (~${distLabel} away)</span>
        `;

        item.addEventListener('mousedown', (e) => {
          e.preventDefault();
          trackEvent('place_selected', { field: inputId === 'to-input' ? 'to' : 'from', match: 'landmark' });
          const placeTag = place.display_name ? place.display_name.split(',')[0] : query;
          input.value = `${station} (${distLabel} from ${placeTag})`;
          results.style.display = 'none';
          updateClearButton();

          if (inputId === 'to-input') {
            stopActiveAlarm();
            if (helper) helper.innerText = `Mapped to ${placeTag} → Destination station: ${station} (~${distLabel} away).`;
          } else if (inputId === 'from-input') {
            renderUnselectedDualDirections(station);
            if (helper) helper.innerText = `Mapped from ${placeTag} → Boarding station: ${station} (~${distLabel} away).`;
          }

          requestLeafletAutoFit(true);
          updateRouteFromInputs(false);
          updateCurrentRouteScheduleFromSelection();
          input.blur();
        });

        results.appendChild(item);
      });
    }

    if (results.children.length > 0) {
      results.style.display = 'block';
    } else {
      results.style.display = 'none';
    }
  }, 350);

  input.addEventListener('focus', () => {
    if (!input.disabled && !input.readOnly) {
      handleSearch();
    }
  });

  clearBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    input.value = '';
    results.style.display = 'none';
    if (helper) helper.innerText = '';
    updateClearButton();

    if (inputId === 'to-input') {
      stopActiveAlarm();
    } else if (inputId === 'from-input') {
      if (fromStationSource === 'live') {
        if (currentNearestStation) {
          syncFromFieldWithLiveLocation(currentNearestStation, true);
          return;
        } else {
          const statusDiv = document.getElementById('gps-status');
          if (statusDiv) statusDiv.innerText = 'Fetching current location...';
          if ('geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
              (pos) => applyDetectedPosition(pos, statusDiv),
              () => {
                if (statusDiv) statusDiv.innerText = 'Live location data cannot be fetched due to lack of location permission.';
              },
              { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 }
            );
          }
          return;
        }
      } else if (currentNearestStation) {
        const statusDiv = document.getElementById('gps-status');
        if (statusDiv) {
          const distanceLabel = getDistanceLabel(currentNearestStationDistanceMeters);
          updateLiveDistanceStatus(distanceLabel, currentNearestStation);
        }
      }
    }

    input.focus();
    requestLeafletAutoFit(true);
    updateRouteFromInputs(false);
  });

  input.addEventListener('input', () => {
    if (!input.disabled && !input.readOnly) {
      updateClearButton();
      handleSearch();
      const normalizedInput = normalizeStationName(input.value);

      if (inputId === 'to-input') {
        stopActiveAlarm();
      } else if (inputId === 'from-input') {
        if (input.value.trim() && STATIONS[normalizedInput]) {
          renderUnselectedDualDirections(normalizedInput);
        }
      }

      if (STATIONS[normalizedInput]) requestLeafletAutoFit(true);
      updateRouteFromInputs(false);
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      results.style.display = 'none';
      updateClearButton();
    }, 200);
  });

  updateClearButton();
}

function updateLiveClock() {
  const clockEl = document.getElementById('live-clock');
  if (clockEl) {
    const now = new Date();
    clockEl.innerText = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
}

function refreshJourneyView() {
  if (currentRoutePath && currentRoutePath.length > 1) {
    refreshSelectedRouteJourney();
  }

  if ('geolocation' in navigator && isTracking) {
    navigator.geolocation.getCurrentPosition(
      (position) => applyDetectedPosition(position, document.getElementById('gps-status')),
      () => {},
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );
  }
}

// Global Initialization
document.addEventListener('DOMContentLoaded', () => {
  setupAutocomplete('from-input', 'from-results', 'from-source-helper');
  setupAutocomplete('to-input', 'to-results', 'to-source-helper');

  document.getElementById('map-pick-from')?.addEventListener('click', () => { trackEvent('map_pick', { field: 'from' }); applyMapPickToField('from-input'); });
  document.getElementById('map-pick-to')?.addEventListener('click', () => { trackEvent('map_pick', { field: 'to' }); applyMapPickToField('to-input'); });
  document.getElementById('map-pick-dismiss')?.addEventListener('click', hideMapPickOverlay);
  document.getElementById('map-pick-overlay')?.addEventListener('click', (event) => event.stopPropagation());
  setupMapPlaceSearch();
  document.getElementById('choose-to-on-map')?.addEventListener('click', () => {
    trackEvent('choose_on_map');
    setActiveView('map');
    const mapCard = document.getElementById('map-card');
    requestAnimationFrame(() => {
      mapCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      openMapPickOverlay();
    });
  });

  const toggleCheckbox = document.getElementById('location-toggle');
  if (toggleCheckbox) {
    toggleCheckbox.checked = true;
    toggleCheckbox.addEventListener('change', (e) => {
      trackEvent('live_location_toggle', { state: e.target.checked ? 'on' : 'off' });
      if (e.target.checked) {
        setFromStationSource('live');
        if (currentNearestStation) {
          syncFromFieldWithLiveLocation(currentNearestStation, true);
        }
      } else {
        setFromStationSource('manual');
      }
    });
  }

  setFromStationSource('live');
  updatePanelVisibility();
  renderMetroMap();

  const collapsibleToggle = document.querySelector('.collapsible-toggle');
  const collapsibleContent = document.querySelector('.collapsible-content');
  const collapsibleIcon = document.querySelector('.collapsible-icon');

  if (collapsibleToggle && collapsibleContent) {
    collapsibleToggle.addEventListener('click', () => {
      const expanded = collapsibleToggle.getAttribute('aria-expanded') === 'true';
      collapsibleToggle.setAttribute('aria-expanded', String(!expanded));
      collapsibleContent.hidden = expanded;
      if (collapsibleIcon) {
        collapsibleIcon.textContent = expanded ? '+' : '−';
      }
    });
  }

  const mapCard = document.getElementById('map-card');
  if (mapCard) {
    mapCard.style.display = 'none';
  }

  const journeyBtn = document.getElementById('journey-view-btn');
  const mapBtn = document.getElementById('map-view-btn');

  if (journeyBtn) journeyBtn.addEventListener('click', () => { trackEvent('view_switch', { view: 'journey' }); setActiveView('journey'); });
  if (mapBtn) mapBtn.addEventListener('click', () => { trackEvent('view_switch', { view: 'map' }); setActiveView('map'); });

  setInterval(updateLiveClock, 1000);
  setInterval(refreshJourneyView, JOURNEY_REFRESH_INTERVAL_MS);
  updateLiveClock();

  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.innerText = new Date().getFullYear();

  startGPSLiveTracking();
  startMotionTracking();
  setInterval(() => showNoGpsStatus(), 5000);
});

function initAudioContext() {
  if (!alarmAudioContext) {
    alarmAudioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (alarmAudioContext.state === 'suspended') {
    alarmAudioContext.resume();
  }
}

function playAlarmSound() {
  initAudioContext();
  if (alarmIntervalId) return;

  const beep = () => {
    if (!alarmAudioContext) return;
    const startTime = alarmAudioContext.currentTime;
    const tone = (frequency, offset = 0) => {
      const osc = alarmAudioContext.createOscillator();
      const gain = alarmAudioContext.createGain();
      osc.connect(gain);
      gain.connect(alarmAudioContext.destination);
      osc.type = 'square';
      osc.frequency.setValueAtTime(frequency, startTime + offset);
      gain.gain.setValueAtTime(0.0001, startTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.8, startTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + offset + 0.28);
      osc.start(startTime + offset);
      osc.stop(startTime + offset + 0.3);
    };

    tone(1046);
    tone(1318, 0.32);
  };

  beep();
  alarmIntervalId = setInterval(beep, 700);
}

function startAlarmVibration() {
  if (!navigator.vibrate || alarmVibrationIntervalId) return;

  const vibrate = () => navigator.vibrate([200, 100, 200, 100, 200]);
  vibrate();
  alarmVibrationIntervalId = setInterval(vibrate, 900);
}

function stopAlarmSound() {
  if (alarmIntervalId) {
    clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
}

function stopAlarmVibration() {
  if (alarmVibrationIntervalId) {
    clearInterval(alarmVibrationIntervalId);
    alarmVibrationIntervalId = null;
  }
  if (navigator.vibrate) navigator.vibrate(0);
}

function stopActiveAlarm() {
  stopAlarmSound();
  stopAlarmVibration();
  alarmTriggered = false;
  const modal = document.getElementById('destination-alarm-modal');
  if (modal) modal.style.display = 'none';
}

function toggleDestinationAlarm() {
  isDestinationAlarmSet = !isDestinationAlarmSet;
  localStorage.setItem(DESTINATION_ALARM_KEY, String(isDestinationAlarmSet));
  trackEvent('alarm_toggle', { state: isDestinationAlarmSet ? 'on' : 'off' });

  if (isDestinationAlarmSet) {
    initAudioContext();
    alarmTriggered = false;
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  } else {
    stopActiveAlarm();
  }

  updateAlarmButtonUI();
  updateDestinationHelperLabel();
}

function updateDestinationHelperLabel() {
  const toInput = document.getElementById('to-input');
  const helper = document.getElementById('to-source-helper');
  if (!toInput || !helper) return;

  const destination = normalizeStationName(toInput.value);
  if (!destination || !STATIONS[destination]) return;

  let baseMessage = `Destination station set to ${destination}.`;

  if (isDestinationAlarmSet) {
    baseMessage += ` (Alarm will be triggered ${DESTINATION_ALARM_THRESHOLD_METERS} meters before station)`;
  }

  helper.innerText = baseMessage;
}

function checkDestinationAlarm(nearestStation, distanceMeters) {
  if (!isDestinationAlarmSet || alarmTriggered) return;
  if (!currentRoutePath || !Array.isArray(currentRoutePath) || currentRoutePath.length < 2) return;

  const destinationStation = currentRoutePath[currentRoutePath.length - 1];

  if (nearestStation === destinationStation && distanceMeters <= DESTINATION_ALARM_THRESHOLD_METERS) {
    triggerDestinationAlarm(destinationStation);
  }
}

async function triggerDestinationAlarm(stationName) {
  alarmTriggered = true;
  playAlarmSound();
  startAlarmVibration();

  showAlarmModal(stationName);

  if ("Notification" in window && Notification.permission === "granted") {
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        if (registration && registration.showNotification) {
          await registration.showNotification("Namma Metro Alert 🚆", {
            body: `Approaching destination station: ${stationName}! Get ready to disembark.`,
            tag: "destination-alert",
            renotify: true,
            vibrate: [200, 100, 200, 100, 200]
          });
          return;
        }
      }

      new Notification("Namma Metro Alert 🚆", {
        body: `Approaching destination station: ${stationName}! Get ready to disembark.`,
        requireInteraction: true
      });
    } catch (err) {
      console.warn("Notification display warning:", err);
    }
  }
}

function showAlarmModal(stationName) {
  let modal = document.getElementById('destination-alarm-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'destination-alarm-modal';
    modal.className = 'alarm-modal';
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="alarm-modal-content">
      <div class="alarm-icon">🔔</div>
      <h2>Approaching Destination!</h2>
      <p>You are approaching <strong>${stationName}</strong>. Please prepare to exit the train.</p>
      <button type="button" class="dismiss-alarm-btn" id="dismiss-alarm-btn">Dismiss Alarm</button>
    </div>
  `;
  modal.style.display = 'flex';

  document.getElementById('dismiss-alarm-btn')?.addEventListener('click', dismissDestinationAlarm);
}

function dismissDestinationAlarm() {
  stopActiveAlarm();
  isDestinationAlarmSet = false;
  localStorage.setItem(DESTINATION_ALARM_KEY, 'false');
  updateAlarmButtonUI();
  updateDestinationHelperLabel();
}

function updateAlarmButtonUI() {
  const btn = document.getElementById('destination-alarm-btn');
  if (!btn) return;

  if (isDestinationAlarmSet) {
    btn.classList.add('alarm-active');
    btn.innerHTML = '🔔 Alarm Set';
  } else {
    btn.classList.remove('alarm-active');
    btn.innerHTML = '🔕 Set Alarm';
  }
}

// Which links people tap on the planner page (Analytics already records outbound links).
document.addEventListener('click', (event) => {
  const link = event.target.closest && event.target.closest('a[href]');
  if (!link) return;
  let url;
  try { url = new URL(link.href, location.href); } catch (e) { return; }
  if (url.origin !== location.origin) return;
  const area = link.closest('[id]');
  trackEvent('internal_link_click', {
    link_path: url.pathname,
    link_area: area ? area.id : (link.closest('section, footer, nav')?.tagName.toLowerCase() || 'page')
  });
}, { capture: true });
