const PHONE = /(?:\+64[\s-]?\d|\b0\d[\s-]?\d{3}[\s-]?\d{3,})\b/;
const ACCOMMODATION = /\b(?:motels?|hotels?|holiday\s*parks?|backpackers?|lodges?|motor\s*lodges?|campgrounds?|top\s*10|hostels?|motor\s*inns?|motor\s*camps?|bed\s+and\s+breakfast|bnb|apartments?)\b/i;
const VENUE = /\b(?:tavern|resort|homestead|roadhouse|inn)\b/i;
const STREET_WORD = /\b(?:street|road|rd|avenue|ave|drive|dr|lane|ln|crescent|cres|terrace|tce|highway|hwy|esplanade|boulevard|close|quay|parade|court|place)\b/i;
const STREET_SUFFIX = /\b[A-Za-z]+\s+St\b/;
const NUMBERED = /\b\d{1,5}[a-z]?\s+[A-Za-z]/;

function isSaintPlace(value) {
  return /^St\s+[A-Z][A-Za-zÀ-ÿ'’.-]+$/.test(value);
}

function looksLikeStreet(value) {
  if (!value || isSaintPlace(value.trim())) return false;
  const withoutSaints = value.replace(/\bSt\s+[A-Z][A-Za-zÀ-ÿ'’.-]+\b/g, ' ');
  return STREET_WORD.test(withoutSaints)
    || STREET_SUFFIX.test(withoutSaints)
    || NUMBERED.test(withoutSaints)
    || /\bSt\b/i.test(withoutSaints);
}

function needsPublicName(name) {
  return looksLikeStreet(name)
    || ACCOMMODATION.test(name)
    || VENUE.test(name)
    || /^The\s+(?!Warehouse\b|Dowse\b)/i.test(name);
}

function cleanLocality(value) {
  if (typeof value !== 'string') return null;
  const cut = value.split(/\s+[-–]\s+/)[0].trim();
  if (!cut || cut.length > 40 || /available|between|hour|\bam\b|\bpm\b/i.test(cut)) return null;
  if (/^(nz|new zealand)$/i.test(cut)) return null;
  if (looksLikeStreet(cut)) return null;
  return cut;
}

function localityFrom(address) {
  if (typeof address !== 'string' || !address.trim()) return null;
  const parts = address.split(',')
    .map((part) => cleanLocality(part))
    .filter(Boolean);
  return parts.at(-1) ?? null;
}

function placeLabel(name, locality) {
  const cleanedLocality = cleanLocality(locality);
  if (cleanedLocality) return cleanedLocality;
  const tail = name.split(',').at(-1)?.replace(/\(.*\)/, '').trim();
  if (tail && cleanLocality(tail)) return cleanLocality(tail);
  const head = name.split(/[,(]/)[0].trim();
  if (head && !needsPublicName(head) && head.length < 32) return head;
  return null;
}

function publicName(charger, locality) {
  const raw = charger.name ?? '';
  if (!needsPublicName(raw)) return raw;
  const place = placeLabel(raw, locality);
  return `${charger.network || 'CCS'}${place ? `, ${place}` : ''}`;
}

function publicText(value) {
  if (typeof value !== 'string') return value ?? null;
  const cleaned = value.replace(new RegExp(PHONE.source, 'g'), '').replace(/\s{2,}/g, ' ').trim();
  if (!cleaned || ACCOMMODATION.test(cleaned) || VENUE.test(cleaned) || looksLikeStreet(cleaned)) return null;
  return cleaned;
}

function publicUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    decoded = value;
  }
  if (ACCOMMODATION.test(decoded) || VENUE.test(decoded) || looksLikeStreet(decoded) || PHONE.test(decoded)) return null;
  return value;
}

export function sanitizeChargers(data) {
  const chargers = (data.chargers ?? []).map((charger) => {
    const locality = localityFrom(charger.address) ?? cleanLocality(charger.address);
    const next = {
      ...charger,
      name: publicName(charger, locality),
      host: publicText(charger.host),
      address: locality,
      operator: publicText(charger.operator) ?? charger.network ?? null,
      statusDetail: publicText(charger.statusDetail),
      price: publicText(charger.price),
      hours: publicText(charger.hours),
      notes: publicText(charger.notes),
      url: publicUrl(charger.url),
    };
    delete next.phone;
    delete next.sourceIds;
    if (next.links) {
      next.links = Object.fromEntries(Object.entries(next.links).flatMap(([key, url]) => {
        const clean = publicUrl(url);
        return clean ? [[key, clean]] : [];
      }));
    }
    return next;
  });
  return { ...data, chargers, count: chargers.length };
}
