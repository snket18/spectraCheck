// ----------------------------------------------------------------------------
// adulterantInfo.js — read-only, sourced reference data per milk adulterant.
//
// HONEST SCOPE: there is no established, adulterant-specific "X% -> disease Y"
// threshold. `fssaiLegal` is REGULATORY, not a toxicological harm dose. This is
// educational context + screening, NOT medical advice or a laboratory test.
// ----------------------------------------------------------------------------

export const SCREENING_NOTE =
  'Screening result, not laboratory certification. No established adulterant-specific threshold says "at X% you get disease Y"; effects depend on adulterant, dose, frequency, and individual health. Confirm any positive result with a certified FSSAI lab. Not medical advice.';

export const ADULTERANT_INFO = [
  {
    key: 'water',
    pctKey: 'water_pct',
    name: 'Water dilution',
    scanVerdict: 'WATER_DILUTION',
    spectralSignature: 'Reduced scattering amplitude, dimmer + flatter 400-700nm curve; lowers fat & SNF.',
    fssaiLegal: 'No added water; milk must meet FSSAI fat + SNF minimums (e.g. toned 3.0 fat / 8.5 SNF). Any dilution is non-conforming.',
    prohibited: true,
    healthEffects: ['Reduced nutrition: protein, fat, SNF, minerals, vitamins, calories', 'Malnutrition, esp. children/infants', 'Contaminated water can add pathogens (e.g. Salmonella, E. coli) + other contaminants', 'Extra water can disrupt electrolytes'],
    atRisk: ['Infants', 'Children', 'Undernourished people', 'Anyone on contaminated supply'],
    detectionNote: 'Screening estimate, not assay. Certified checks use lactometer + freezing-point depression. Pure milk is naturally ~87% water.',
  },
  {
    key: 'urea',
    pctKey: 'urea_pct',
    name: 'Urea (synthetic)',
    scanVerdict: 'SYNTHETIC_UREA',
    spectralSignature: 'Localized ~430nm absorption notch + slight baseline deviation; fakes SNF/protein.',
    fssaiLegal: 'FSSAI max total urea 70 mg/100 mL (0.07% / 700 ppm); proposed rules make added urea strictly prohibited. Natural milk urea ~0.02-0.07 g/L (~20-40 mg/100mL); added urea ~20x natural.',
    prohibited: true,
    healthEffects: ['GI irritation: nausea, vomiting, diarrhoea, stomach cramps, bloating', 'Headache, confusion, electrolyte depletion', 'Overburdens kidneys -> renal/kidney failure', 'Harmful to heart + liver', 'Association with renal disease reported (causality not proven in cross-sectional studies)'],
    atRisk: ['Children', 'Pregnant people', 'People with kidney/heart/liver disease', 'Sick / vulnerable'],
    detectionNote: 'My scanner reports presence + rough level, not mg. Only a certified quantitative method confirms >70 mg/100mL. Boiling does NOT remove urea.',
  },
  {
    key: 'starch',
    pctKey: 'starch_pct',
    name: 'Starch',
    scanVerdict: 'STARCH',
    spectralSignature: 'Increased scattering + intensity, shift toward blue (higher blue-to-red); restores thickness/SNF.',
    fssaiLegal: 'No quantitative legal limit in milk; added starch is prohibited as an adulterant.',
    prohibited: true,
    healthEffects: ['Undigested starch irritates colon -> diarrhoea', 'Gastrointestinal irritation', 'Especially dangerous for diabetics (accumulated starch)', 'Risk for celiac / wheat sensitivity if wheat flour used', 'Fakes SNF; hides water dilution'],
    atRisk: ['Diabetics', 'Celiac / wheat-sensitive', 'Infants', 'Anyone with GI issues'],
    detectionNote: 'Screening estimate. Certified iodine test detects ~0.02% w/v (some methods ~0.005%); not a disease threshold.',
  },
  {
    key: 'detergent',
    pctKey: 'detergent_pct',
    name: 'Detergent / soap',
    scanVerdict: 'DETERGENT',
    spectralSignature: 'Scatter anomalies ~460-540nm; foam + soapy smell; destroys proteins.',
    fssaiLegal: 'Not permitted at all; no quantitative limit; proposed rules make it criminal.',
    prohibited: true,
    healthEffects: ['Chemical burns: mouth, throat, digestive tract', 'Gastrointestinal: nausea, vomiting, diarrhoea, pain, gastritis, intestinal inflammation', 'Food poisoning', 'Phosphate effects', 'Kidney + liver damage', 'Destroys milk proteins + vitamins', 'Alkaline tissue damage; some detergents contain carcinogenic dioxane'],
    atRisk: ['Everyone', 'Children', 'People with kidney/liver disease', 'Sensitive individuals'],
    detectionNote: 'Screening estimate. No safe %; presence = prohibited. Certified chemical testing recommended.',
  },
];

export function adulterantInfo(key) {
  return ADULTERANT_INFO.find((a) => a.key === key) || null;
}

// Lowercase name -> info key
export function infoKeyForAdulterant(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('water')) return 'water';
  if (n.includes('urea')) return 'urea';
  if (n.includes('starch')) return 'starch';
  if (n.includes('detergent') || n.includes('soap')) return 'detergent';
  return null;
}

// ---------------------------------------------------------------------------
// FSSAI status — PASS only for a clean pure sample; FAIL for any adulteration.
// NOT a disease prediction; prohibited additives are never "safe at low %".
// ---------------------------------------------------------------------------
const FSSAI_PCT_THRESHOLD = 1.0; // screening noise floor; presence still reviewed

export function computeFssaiStatus(classification) {
  if (!classification || classification.invalidImage || classification.verdict === 'INVALID_IMAGE') {
    return 'N/A';
  }
  const pure = classification.verdict === 'PURE';
  const anyPct =
    (Number(classification.water_pct) || 0) > FSSAI_PCT_THRESHOLD ||
    (Number(classification.urea_pct) || 0) > FSSAI_PCT_THRESHOLD ||
    (Number(classification.starch_pct) || 0) > FSSAI_PCT_THRESHOLD ||
    (Number(classification.detergent_pct) || 0) > FSSAI_PCT_THRESHOLD;
  const adulteratedVerdict = !pure && classification.verdict !== 'INVALID_IMAGE';
  return pure && !anyPct && !adulteratedVerdict ? 'PASS' : 'FAIL';
}

// For display on saved records: FAIL if stored FAIL or any adulteration present.
export function fssaiForScan(scan) {
  if (!scan) return 'N/A';
  if (scan.fssai_status === 'FAIL') return 'FAIL';
  const pct =
    (Number(scan.water_pct) || 0) > FSSAI_PCT_THRESHOLD ||
    (Number(scan.urea_pct) || 0) > FSSAI_PCT_THRESHOLD ||
    (Number(scan.starch_pct) || 0) > FSSAI_PCT_THRESHOLD ||
    (Number(scan.detergent_pct) || 0) > FSSAI_PCT_THRESHOLD;
  const adulterated = scan.verdict !== 'PURE' || pct;
  if (adulterated) return 'FAIL';
  return scan.fssai_status ?? 'PASS';
}
