'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { transaction } = require('../database/db');
const { fail, authorize, person, text, publicCode } = require('../security/index');
const audit = require('./audit-service');
const {
  VN_PROVINCES, vnNorm, stripAdminPrefix, getProvinceByCode, findProvinceByText,
  getWardByCode, findWardInProvince, formatFullAddress, inspectAddress
} = require('../../js/core/vn-addresses');

const LEGACY_MAP_PATH = path.join(__dirname, '../data/vn-legacy-map.json');
let legacyCache = null;
const geocodeCache = new Map();

const PROVINCE_CENTERS = {
  '01': [21.0285, 105.8542], '79': [10.7769, 106.7009], '31': [20.8449, 106.6881],
  '48': [16.0544, 108.2022], '92': [10.0452, 105.7469], '46': [16.4637, 107.5909],
  '91': [10.0125, 105.0809], '24': [21.1861, 106.0763], '96': [9.1769, 105.1524],
  '04': [22.6657, 106.2579], '66': [12.7100, 108.2378], '11': [21.3860, 103.0230],
  '75': [10.9574, 106.8426], '82': [10.4598, 105.6329], '52': [13.8800, 108.4500],
  '42': [18.3428, 105.9057], '33': [20.6464, 106.0511], '56': [12.2388, 109.1967],
  '12': [22.3964, 103.4582], '68': [11.9404, 108.4583], '20': [21.8537, 106.7615],
  '15': [22.4856, 103.9707], '40': [18.6796, 105.6813], '37': [20.2506, 105.9745],
  '25': [21.3227, 105.4020], '51': [15.1214, 108.8044], '22': [20.9599, 107.0425],
  '44': [16.8163, 107.1003], '14': [21.3256, 103.9188], '80': [11.3100, 106.0983],
  '19': [21.5942, 105.8482], '38': [19.8067, 105.7852], '08': [21.8236, 105.2180],
  '86': [10.2537, 105.9722]
};

function sanitizeSovereignText(s) {
  return String(s || '')
    .replace(/Paracel Islands|Xisha|Sansha/gi, 'Quần đảo Hoàng Sa (Việt Nam)')
    .replace(/Spratly Islands|Nansha/gi, 'Quần đảo Trường Sa (Việt Nam)')
    .replace(/South China Sea/gi, 'Biển Đông (Việt Nam)');
}

async function fetchJsonTimeout(url, options = {}, ms = 4500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function isReasonableForProvince(lat, lng, prov) {
  if (!(lat >= 6.0 && lat <= 23.6 && lng >= 102.0 && lng <= 118.0)) return false;
  const center = PROVINCE_CENTERS[prov.code];
  if (!center) return true;
  // Khoảng cách tối đa ~2.8 độ (~300km) đủ cho các tỉnh sáp nhập rộng (Lâm Đồng, TP.HCM - Côn Đảo, An Giang - Phú Quốc)
  return Math.hypot(lat - center[0], lng - center[1]) <= 2.8;
}

async function geocodeVietnamAddress({ street, provinceCode, wardCode }) {
  const prov = getProvinceByCode(provinceCode);
  fail(prov, 'Vui lòng chọn Tỉnh/Thành phố hợp lệ.', 'provinceCode');
  const ward = getWardByCode(prov.code, wardCode);
  fail(ward, 'Vui lòng chọn Phường/Xã/Đặc khu hợp lệ.', 'wardCode');
  const cleanStreet = text(String(street || ''), 250).replace(/\s+/g, ' ').replace(/,+$/, '').trim();
  fail(cleanStreet.length >= 2, 'Vui lòng nhập địa chỉ cụ thể trước khi định vị.', 'street');

  const canonical = formatFullAddress({ street: cleanStreet, wardName: ward.name, provinceName: prov.name });
  const wNorm = vnNorm(ward.name);

  // Chủ quyền biển đảo Việt Nam: Đặc khu Hoàng Sa (TP. Đà Nẵng) & Đặc khu Trường Sa (Tỉnh Khánh Hòa)
  if (wNorm.includes('hoang sa') && prov.code === '48') {
    return { ok: true, lat: 16.5347, lng: 111.6119, zoom: 9, accuracy: 'sovereign', matchedAddress: `${canonical}, Việt Nam`, canonical };
  }
  if (wNorm.includes('truong sa') && prov.code === '56') {
    return { ok: true, lat: 8.6442, lng: 111.9197, zoom: 8, accuracy: 'sovereign', matchedAddress: `${canonical}, Việt Nam`, canonical };
  }
  if (wNorm.includes('con dao') && prov.code === '79') {
    return { ok: true, lat: 8.6852, lng: 106.6064, zoom: 14, accuracy: 'island', matchedAddress: `${canonical}, Việt Nam`, canonical };
  }
  if (wNorm.includes('ly son') && prov.code === '51') {
    return { ok: true, lat: 15.3808, lng: 109.1167, zoom: 14, accuracy: 'island', matchedAddress: `${canonical}, Việt Nam`, canonical };
  }
  if (wNorm.includes('phu quy') && prov.code === '68') {
    return { ok: true, lat: 10.5311, lng: 108.9439, zoom: 14, accuracy: 'island', matchedAddress: `${canonical}, Việt Nam`, canonical };
  }

  const cacheKey = `${prov.code}|${ward.code}|${vnNorm(cleanStreet)}`;
  if (geocodeCache.has(cacheKey)) return geocodeCache.get(cacheKey);

  // Tìm gợi ý Quận/Huyện cũ từ bảng ánh xạ để hỗ trợ bộ định vị tìm số nhà chính xác hơn
  const { rows } = loadLegacyIndex();
  const legacyHit = rows.find(r => r[3] === prov.code && r[4] === ward.code);
  const oldHint = legacyHit ? [legacyHit[1], legacyHit[0]].filter(Boolean).join(', ') : '';

  const queries = [
    `${cleanStreet}, ${ward.name}, ${prov.short}`,
    ...(oldHint ? [`${cleanStreet}, ${oldHint}`] : []),
    `${cleanStreet}, ${prov.short}`
  ];

  // 1. ArcGIS World Geocoder (định vị tốt tới tận số nhà / tên phố tại Việt Nam)
  for (const q of queries.slice(0, 2)) {
    const arcUrl = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?' +
      new URLSearchParams({ SingleLine: q, countryCode: 'VNM', maxLocations: '4', outFields: 'Addr_type,Match_addr', f: 'json' });
    const arc = await fetchJsonTimeout(arcUrl);
    if (arc && Array.isArray(arc.candidates)) {
      const best = arc.candidates.find(c => c.score >= 78 && c.location && isReasonableForProvince(c.location.y, c.location.x, prov));
      if (best) {
        const result = {
          ok: true,
          lat: Number(best.location.y.toFixed(6)),
          lng: Number(best.location.x.toFixed(6)),
          zoom: best.score >= 85 ? 18 : 17,
          accuracy: 'street',
          matchedAddress: sanitizeSovereignText(canonical),
          canonical
        };
        if (geocodeCache.size > 300) geocodeCache.clear();
        geocodeCache.set(cacheKey, result);
        return result;
      }
    }
  }

  // 2. Dự phòng Nominatim (tìm đường / phường tại Việt Nam)
  const firstStreetSegment = cleanStreet.split(',')[0].trim();
  const nomQueries = [
    `${firstStreetSegment}, ${ward.name}, ${prov.short}, Việt Nam`,
    `${firstStreetSegment}, ${prov.short}, Việt Nam`,
    `${ward.name}, ${prov.short}, Việt Nam`
  ];
  for (const nq of nomQueries) {
    const nomUrl = 'https://nominatim.openstreetmap.org/search?' +
      new URLSearchParams({ q: nq, format: 'jsonv2', limit: '3', countrycodes: 'vn' });
    const nom = await fetchJsonTimeout(nomUrl, { headers: { 'User-Agent': 'ApexSportCapstone/2.0', 'Accept-Language': 'vi' } });
    if (Array.isArray(nom) && nom.length) {
      const hit = nom.find(item => isReasonableForProvince(Number(item.lat), Number(item.lon), prov));
      if (hit) {
        const result = {
          ok: true,
          lat: Number(Number(hit.lat).toFixed(6)),
          lng: Number(Number(hit.lon).toFixed(6)),
          zoom: 16,
          accuracy: 'area',
          matchedAddress: sanitizeSovereignText(canonical),
          canonical
        };
        if (geocodeCache.size > 300) geocodeCache.clear();
        geocodeCache.set(cacheKey, result);
        return result;
      }
    }
  }

  // 3. Dự phòng ngoại tuyến theo tâm Tỉnh/Thành phố (người dùng vẫn kéo ghim chỉnh tay được)
  const fallbackCenter = PROVINCE_CENTERS[prov.code] || [16.0544, 108.2022];
  return {
    ok: true,
    lat: fallbackCenter[0],
    lng: fallbackCenter[1],
    zoom: 13,
    accuracy: 'province',
    matchedAddress: canonical,
    canonical
  };
}

function expandSegment(seg) {
  const s = String(seg || '').trim().replace(/\s+/g, ' ');
  return s
    .replace(/^Q\.?\s*(\d+)\b/i, 'Quận $1')
    .replace(/^Q\.\s*/i, 'Quận ')
    .replace(/^H\.\s*/i, 'Huyện ')
    .replace(/^TX\.\s*/i, 'Thị xã ')
    .replace(/^P\.?\s*(\d+)\b/i, 'Phường $1')
    .replace(/^P\.\s*/i, 'Phường ')
    .replace(/^X\.\s*/i, 'Xã ')
    .replace(/^TT\.\s*/i, 'Thị trấn ')
    .replace(/^ĐK\.\s*/i, 'Đặc khu ')
    .replace(/^(TP\.?\s*HCM|TPHCM|Sài Gòn|Sai Gon)$/i, 'Thành phố Hồ Chí Minh')
    .replace(/^(BR-?VT|Bà Rịa\s*-?\s*Vũng Tàu)$/i, 'Bà Rịa - Vũng Tàu')
    .replace(/^HN$/i, 'Thành phố Hà Nội')
    .replace(/^ĐN$/i, 'Thành phố Đà Nẵng')
    .replace(/^HP$/i, 'Thành phố Hải Phòng')
    .replace(/^CT$/i, 'Thành phố Cần Thơ');
}

function loadLegacyIndex() {
  if (legacyCache) return legacyCache;
  const rows = JSON.parse(fs.readFileSync(LEGACY_MAP_PATH, 'utf8'));
  const byProv = new Map();
  for (const [op, od, ow, newProvCode, newWardCode] of rows) {
    const pKey = stripAdminPrefix(op);
    const dKey = stripAdminPrefix(od);
    const wKey = stripAdminPrefix(ow);
    if (!byProv.has(pKey)) byProv.set(pKey, []);
    byProv.get(pKey).push({ op, od, ow, pKey, dKey, wKey, newProvCode, newWardCode });
  }
  legacyCache = { rows, byProv };
  return legacyCache;
}

const OLD_PROV_SYNONYMS = {
  'hcm': 'ho chi minh', 'tphcm': 'ho chi minh', 'tp hcm': 'ho chi minh', 'sai gon': 'ho chi minh',
  'hn': 'ha noi', 'hp': 'hai phong', 'dn': 'da nang', 'ct': 'can tho',
  'brvt': 'ba ria vung tau', 'ba ria vt': 'ba ria vung tau',
  'tth': 'thua thien hue', 'thua thien hue': 'hue', 'hue': 'hue',
  'dak nong': 'dak nong', 'hoa binh': 'hoa binh'
};

function matchOldProvinceKey(seg, byProv) {
  const expanded = expandSegment(seg);
  const base = stripAdminPrefix(expanded);
  const canonical = OLD_PROV_SYNONYMS[base] || base;
  if (byProv.has(canonical)) return canonical;
  for (const key of byProv.keys()) {
    if (key === canonical) return key;
  }
  const newProv = findProvinceByText(expanded, true);
  if (newProv) {
    const k = stripAdminPrefix(newProv.short);
    if (byProv.has(k)) return k;
  }
  return null;
}

function resolveLegacyAddress(rawAddress) {
  const raw = String(rawAddress || '').trim();
  if (!raw) return { isLegacy: false, valid2Tier: false, suggested: null, candidates: [] };
  const inspected = inspectAddress(raw);
  if (inspected.valid2Tier) {
    return {
      isLegacy: false,
      valid2Tier: true,
      parsed: inspected,
      suggested: null,
      candidates: []
    };
  }

  const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) {
    return { isLegacy: true, valid2Tier: false, suggested: null, candidates: [] };
  }

  const { byProv } = loadLegacyIndex();
  const lastSeg = parts.at(-1);
  const oldProvKey = matchOldProvinceKey(lastSeg, byProv);
  const fallbackNewProv = findProvinceByText(expandSegment(lastSeg), true);

  if (!oldProvKey && !fallbackNewProv) {
    return { isLegacy: true, valid2Tier: false, suggested: null, candidates: [] };
  }

  const entries = oldProvKey ? (byProv.get(oldProvKey) || []) : [];

  // Case 1: 4+ segments -> [street..., wardSeg, distSeg, provSeg]
  if (parts.length >= 4 && entries.length) {
    const distSeg = expandSegment(parts.at(-2));
    const wardSeg = expandSegment(parts.at(-3));
    const dKey = stripAdminPrefix(distSeg);
    const wKey = stripAdminPrefix(wardSeg);
    const street = parts.slice(0, -3).join(', ').trim();
    const hit = entries.find(e => e.dKey === dKey && e.wKey === wKey)
      || entries.find(e => (e.dKey.includes(dKey) || dKey.includes(e.dKey)) && e.wKey === wKey);
    if (hit) {
      const p = getProvinceByCode(hit.newProvCode);
      const w = p ? getWardByCode(p.code, hit.newWardCode) : null;
      if (p && w) {
        return {
          isLegacy: true,
          valid2Tier: false,
          suggested: {
            street,
            provinceCode: p.code,
            provinceName: p.name,
            wardCode: w.code,
            wardName: w.name,
            fullAddress: formatFullAddress({ street, wardName: w.name, provinceName: p.name }),
            matchedFrom: [hit.ow, hit.od, hit.op].filter(Boolean).join(', ')
          },
          candidates: []
        };
      }
    }
  }

  // Case 2: 3 segments -> [street, wardOrDistSeg, provSeg]
  if (parts.length >= 3) {
    const midRaw = parts.at(-2);
    const midExp = expandSegment(midRaw);
    const midKey = stripAdminPrefix(midExp);
    const street = parts.slice(0, -2).join(', ').trim();

    // Maybe midSeg is already a valid new ward in a merged province (e.g. user wrote old province name with new ward)
    if (fallbackNewProv && !/^(quận|huyện|thị xã)\b/i.test(midExp)) {
      const directWard = findWardInProvince(fallbackNewProv.code, midExp);
      if (directWard) {
        return {
          isLegacy: true,
          valid2Tier: false,
          suggested: {
            street,
            provinceCode: fallbackNewProv.code,
            provinceName: fallbackNewProv.name,
            wardCode: directWard.code,
            wardName: directWard.name,
            fullAddress: formatFullAddress({ street, wardName: directWard.name, provinceName: fallbackNewProv.name }),
            matchedFrom: lastSeg
          },
          candidates: []
        };
      }
    }

    if (entries.length) {
      // Check if midSeg is an old ward unique within old province
      if (!/^(quận|huyện|thị xã)\b/i.test(midExp)) {
        const wardHits = entries.filter(e => e.wKey === midKey);
        const uniqueTargets = [...new Map(wardHits.map(h => [`${h.newProvCode}:${h.newWardCode}`, h])).values()];
        if (uniqueTargets.length === 1) {
          const hit = uniqueTargets[0];
          const p = getProvinceByCode(hit.newProvCode);
          const w = p ? getWardByCode(p.code, hit.newWardCode) : null;
          if (p && w) {
            return {
              isLegacy: true,
              valid2Tier: false,
              suggested: {
                street,
                provinceCode: p.code,
                provinceName: p.name,
                wardCode: w.code,
                wardName: w.name,
                fullAddress: formatFullAddress({ street, wardName: w.name, provinceName: p.name }),
                matchedFrom: [hit.ow, hit.od, hit.op].filter(Boolean).join(', ')
              },
              candidates: []
            };
          }
        }
      }

      // Check if midSeg is an old district (e.g. "Q.1", "Quận Hải Châu", "Huyện Quảng Xương")
      const distHits = entries.filter(e => e.dKey === midKey);
      if (distHits.length) {
        const p = getProvinceByCode(distHits[0].newProvCode) || fallbackNewProv;
        const uniqWards = [];
        const seen = new Set();
        for (const h of distHits) {
          if (seen.has(h.newWardCode)) continue;
          seen.add(h.newWardCode);
          const w = p ? getWardByCode(p.code, h.newWardCode) : null;
          if (w) uniqWards.push(w);
        }
        if (p) {
          return {
            isLegacy: true,
            valid2Tier: false,
            suggested: {
              street,
              provinceCode: p.code,
              provinceName: p.name,
              wardCode: uniqWards.length === 1 ? uniqWards[0].code : '',
              wardName: uniqWards.length === 1 ? uniqWards[0].name : '',
              fullAddress: uniqWards.length === 1 ? formatFullAddress({ street, wardName: uniqWards[0].name, provinceName: p.name }) : '',
              matchedFrom: [distHits[0].od, distHits[0].op].filter(Boolean).join(', ')
            },
            candidates: uniqWards.slice(0, 20)
          };
        }
      }
    }
  }

  // Case 3: Province-level match only (e.g. "123 Đường Giao Hàng, TP Hồ Chí Minh" or "... Bình Dương")
  const targetProv = fallbackNewProv || (entries[0] ? getProvinceByCode(entries[0].newProvCode) : null);
  if (targetProv) {
    const street = parts.slice(0, -1).join(', ').trim();
    return {
      isLegacy: true,
      valid2Tier: false,
      suggested: {
        street,
        provinceCode: targetProv.code,
        provinceName: targetProv.name,
        wardCode: '',
        wardName: '',
        fullAddress: '',
        matchedFrom: lastSeg
      },
      candidates: []
    };
  }

  return { isLegacy: true, valid2Tier: false, suggested: null, candidates: [] };
}

function enrichAddressDTO(item) {
  const structured = item.provinceCode && item.wardCode
    ? { provinceCode: item.provinceCode, wardCode: item.wardCode, street: item.street }
    : null;
  const check = inspectAddress(item.fullAddress, structured);
  if (check.valid2Tier) {
    return {
      id: item.id,
      name: item.name,
      phone: item.phone,
      provinceCode: check.provinceCode,
      provinceName: check.provinceName,
      wardCode: check.wardCode,
      wardName: check.wardName,
      street: check.street,
      fullAddress: check.fullAddress,
      type: item.type === 'office' ? 'office' : 'home',
      isDefault: Boolean(item.isDefault),
      isLegacy: false,
      suggested: null,
      candidates: []
    };
  }
  const legacy = resolveLegacyAddress(item.fullAddress);
  return {
    id: item.id,
    name: item.name,
    phone: item.phone,
    provinceCode: item.provinceCode || '',
    provinceName: item.provinceName || '',
    wardCode: item.wardCode || '',
    wardName: item.wardName || '',
    street: item.street || item.fullAddress || '',
    fullAddress: item.fullAddress || '',
    type: item.type === 'office' ? 'office' : 'home',
    isDefault: Boolean(item.isDefault),
    isLegacy: Boolean(item.fullAddress),
    suggested: legacy.suggested,
    candidates: legacy.candidates || []
  };
}

function validateStructuredInput(body) {
  const profile = person({ name: body.name || '', phone: body.phone || '', address: '' }, false);
  const provinceCode = text(String(body.provinceCode || ''), 10);
  const wardCode = text(String(body.wardCode || ''), 20);
  const streetRaw = text(String(body.street || ''), 250).replace(/\s+/g, ' ').replace(/,+$/, '').trim();

  const province = getProvinceByCode(provinceCode);
  fail(province, 'Vui lòng chọn Tỉnh/Thành phố theo danh mục 34 tỉnh/thành sau sáp nhập.', 'provinceCode');
  const ward = getWardByCode(province.code, wardCode);
  fail(ward, 'Vui lòng chọn Phường/Xã/Đặc khu hợp lệ.', 'wardCode');
  fail(streetRaw.length >= 2, 'Vui lòng nhập số nhà, tên đường hoặc thôn/xóm cụ thể (tối thiểu 2 ký tự).', 'street');

  const check = inspectAddress('', { provinceCode: province.code, wardCode: ward.code, street: streetRaw });
  fail(check.valid2Tier, 'Địa chỉ cụ thể không nên chứa cấp Quận/Huyện cũ. Hãy chọn Phường/Xã ở ô khu vực.', 'street');

  const addressType = body.type === 'office' ? 'office' : 'home';
  const isDefault = body.isDefault === true;
  return {
    name: profile.name,
    phone: profile.phone,
    provinceCode: province.code,
    provinceName: province.name,
    wardCode: ward.code,
    wardName: ward.name,
    street: streetRaw,
    fullAddress: check.fullAddress,
    type: addressType,
    isDefault
  };
}

function addressService(pool, { runtimeDir = path.join(__dirname, '../runtime') } = {}) {
  let tableChecked = null;
  const storePath = path.join(runtimeDir, 'user-addresses.json');

  async function hasTable(db) {
    if (tableChecked !== null) return tableChecked;
    const [[row]] = await db.query(
      "SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='user_addresses'"
    );
    tableChecked = Number(row.c) > 0;
    return tableChecked;
  }

  async function readFileStore() {
    try {
      return JSON.parse(await fsp.readFile(storePath, 'utf8'));
    } catch {
      return {};
    }
  }

  async function writeFileStore(store) {
    await fsp.mkdir(runtimeDir, { recursive: true });
    await fsp.writeFile(storePath, JSON.stringify(store, null, 2), 'utf8');
  }

  function mapDbRow(r) {
    return enrichAddressDTO({
      id: r.public_code,
      name: r.recipient_name,
      phone: r.recipient_phone,
      provinceCode: r.province_code,
      provinceName: r.province_name,
      wardCode: r.ward_code,
      wardName: r.ward_name,
      street: r.street_address,
      fullAddress: r.full_address,
      type: r.address_type,
      isDefault: Boolean(r.is_default)
    });
  }

  function seedFromUser(user) {
    if (!user || !user.default_address || !String(user.default_address).trim()) return [];
    const check = inspectAddress(user.default_address);
    return [enrichAddressDTO({
      id: 'addr_default_' + user.public_code,
      name: user.full_name,
      phone: user.phone || '',
      provinceCode: check.valid2Tier ? check.provinceCode : '',
      provinceName: check.valid2Tier ? check.provinceName : '',
      wardCode: check.valid2Tier ? check.wardCode : '',
      wardName: check.valid2Tier ? check.wardName : '',
      street: check.valid2Tier ? check.street : user.default_address,
      fullAddress: check.valid2Tier ? check.fullAddress : user.default_address,
      type: 'home',
      isDefault: true
    })];
  }

  async function ensureSeededInDb(db, user) {
    const [rows] = await db.execute(
      'SELECT * FROM user_addresses WHERE user_id=? ORDER BY is_default DESC, id ASC FOR UPDATE',
      [user.id]
    );
    if (rows.length || !user.default_address || !String(user.default_address).trim()) return rows;
    const check = inspectAddress(user.default_address);
    const code = publicCode('addr_');
    const full = check.valid2Tier ? check.fullAddress : String(user.default_address).trim();
    const street = check.valid2Tier ? check.street : full;
    if (full.length >= 10 && user.phone) {
      await db.execute(
        `INSERT INTO user_addresses(public_code,user_id,recipient_name,recipient_phone,province_code,province_name,ward_code,ward_name,street_address,full_address,address_type,is_default)
         VALUES(?,?,?,?,?,?,?,?,?,?,'home',TRUE)`,
        [code, user.id, user.full_name, user.phone, check.provinceCode || '', check.provinceName || '', check.wardCode || '', check.wardName || '', street.slice(0, 300), full.slice(0, 500)]
      );
      const [seeded] = await db.execute(
        'SELECT * FROM user_addresses WHERE user_id=? ORDER BY is_default DESC, id ASC FOR UPDATE',
        [user.id]
      );
      return seeded;
    }
    return rows;
  }

  async function list(db, user) {
    if (!user) return [];
    if (await hasTable(db)) {
      const [rows] = await db.execute(
        'SELECT * FROM user_addresses WHERE user_id=? ORDER BY is_default DESC, id ASC',
        [user.id]
      );
      if (rows.length) return rows.map(mapDbRow);
      return seedFromUser(user);
    }
    const store = await readFileStore();
    const listData = store[user.public_code];
    if (Array.isArray(listData) && listData.length) {
      return listData.map(enrichAddressDTO);
    }
    return seedFromUser(user);
  }

  async function syncDefaultToUser(db, actor, nextDefaultAddress) {
    const nextAddr = String(nextDefaultAddress || '').slice(0, 500);
    if ((actor.default_address || '') === nextAddr) return;
    const before = audit.userSnapshot(actor);
    await db.execute('UPDATE users SET default_address=? WHERE id=?', [nextAddr, actor.id]);
    await audit.record(db, actor, 'update', 'users', actor.public_code, actor.full_name, before,
      audit.userSnapshot({ ...actor, default_address: nextAddr }));
  }

  async function save(req, code, body) {
    const data = validateStructuredInput(body || {});
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'profile.edit', true);
      if (await hasTable(db)) {
        const current = await ensureSeededInDb(db, actor);
        let target = null;
        if (code) {
          target = current.find(r => r.public_code === code)
            || (code === 'addr_default_' + actor.public_code ? current.find(r => r.is_default) : null);
          fail(target, 'Địa chỉ giao hàng không tồn tại.', undefined, 404);
        } else {
          fail(current.length < 10, 'Sổ địa chỉ tối đa 10 địa chỉ giao hàng.');
        }

        const makeDefault = Boolean(data.isDefault || current.length === 0 || (target && target.is_default));
        if (makeDefault) {
          await db.execute('UPDATE user_addresses SET is_default=FALSE WHERE user_id=?', [actor.id]);
        }

        let savedCode = target ? target.public_code : publicCode('addr_');
        if (!target) {
          await db.execute(
            `INSERT INTO user_addresses(public_code,user_id,recipient_name,recipient_phone,province_code,province_name,ward_code,ward_name,street_address,full_address,address_type,is_default)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
            [savedCode, actor.id, data.name, data.phone, data.provinceCode, data.provinceName, data.wardCode, data.wardName, data.street, data.fullAddress, data.type, makeDefault]
          );
        } else {
          await db.execute(
            `UPDATE user_addresses SET recipient_name=?,recipient_phone=?,province_code=?,province_name=?,ward_code=?,ward_name=?,street_address=?,full_address=?,address_type=?,is_default=? WHERE id=?`,
            [data.name, data.phone, data.provinceCode, data.provinceName, data.wardCode, data.wardName, data.street, data.fullAddress, data.type, makeDefault, target.id]
          );
        }

        if (makeDefault) {
          await syncDefaultToUser(db, actor, data.fullAddress);
        }
        const [[savedRow]] = await db.execute('SELECT * FROM user_addresses WHERE public_code=?', [savedCode]);
        return { ok: true, address: mapDbRow(savedRow) };
      }

      // Fallback store when user_addresses table has not been created by root yet
      const store = await readFileStore();
      let items = Array.isArray(store[actor.public_code]) && store[actor.public_code].length
        ? [...store[actor.public_code]]
        : seedFromUser(actor);

      let idx = -1;
      if (code) {
        idx = items.findIndex(x => x.id === code);
        if (idx < 0 && code === 'addr_default_' + actor.public_code) idx = items.findIndex(x => x.isDefault);
        fail(idx >= 0, 'Địa chỉ giao hàng không tồn tại.', undefined, 404);
      } else {
        fail(items.length < 10, 'Sổ địa chỉ tối đa 10 địa chỉ giao hàng.');
      }

      const makeDefault = Boolean(data.isDefault || items.length === 0 || (idx >= 0 && items[idx].isDefault));
      if (makeDefault) items = items.map(x => ({ ...x, isDefault: false }));
      const savedId = idx >= 0 ? items[idx].id : publicCode('addr_');
      const recordObj = {
        id: savedId,
        name: data.name,
        phone: data.phone,
        provinceCode: data.provinceCode,
        provinceName: data.provinceName,
        wardCode: data.wardCode,
        wardName: data.wardName,
        street: data.street,
        fullAddress: data.fullAddress,
        type: data.type,
        isDefault: makeDefault
      };
      if (idx >= 0) items[idx] = recordObj;
      else items.push(recordObj);
      items.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      store[actor.public_code] = items;
      await writeFileStore(store);
      if (makeDefault) await syncDefaultToUser(db, actor, data.fullAddress);
      return { ok: true, address: enrichAddressDTO(recordObj) };
    });
  }

  async function setDefault(req, code) {
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'profile.edit', true);
      if (await hasTable(db)) {
        const current = await ensureSeededInDb(db, actor);
        const target = current.find(r => r.public_code === code);
        fail(target, 'Địa chỉ giao hàng không tồn tại.', undefined, 404);
        await db.execute('UPDATE user_addresses SET is_default=FALSE WHERE user_id=?', [actor.id]);
        await db.execute('UPDATE user_addresses SET is_default=TRUE WHERE id=?', [target.id]);
        await syncDefaultToUser(db, actor, target.full_address);
        return { ok: true };
      }
      const store = await readFileStore();
      let items = Array.isArray(store[actor.public_code]) && store[actor.public_code].length
        ? [...store[actor.public_code]]
        : seedFromUser(actor);
      const target = items.find(x => x.id === code);
      fail(target, 'Địa chỉ giao hàng không tồn tại.', undefined, 404);
      items = items.map(x => ({ ...x, isDefault: x.id === code })).sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      store[actor.public_code] = items;
      await writeFileStore(store);
      await syncDefaultToUser(db, actor, target.fullAddress);
      return { ok: true };
    });
  }

  async function remove(req, code) {
    return transaction(pool, async db => {
      const actor = await authorize(db, req, 'profile.edit', true);
      if (await hasTable(db)) {
        const current = await ensureSeededInDb(db, actor);
        const target = current.find(r => r.public_code === code)
          || (code === 'addr_default_' + actor.public_code ? current.find(r => r.is_default) : null);
        fail(target, 'Địa chỉ giao hàng không tồn tại.', undefined, 404);
        await db.execute('DELETE FROM user_addresses WHERE id=?', [target.id]);
        const [remain] = await db.execute('SELECT * FROM user_addresses WHERE user_id=? ORDER BY id ASC FOR UPDATE', [actor.id]);
        if (target.is_default) {
          if (remain[0]) {
            await db.execute('UPDATE user_addresses SET is_default=TRUE WHERE id=?', [remain[0].id]);
            await syncDefaultToUser(db, actor, remain[0].full_address);
          } else {
            await syncDefaultToUser(db, actor, '');
          }
        }
        return { ok: true };
      }
      const store = await readFileStore();
      let items = Array.isArray(store[actor.public_code]) && store[actor.public_code].length
        ? [...store[actor.public_code]]
        : seedFromUser(actor);
      const idx = items.findIndex(x => x.id === code || (code === 'addr_default_' + actor.public_code && x.isDefault));
      fail(idx >= 0, 'Địa chỉ giao hàng không tồn tại.', undefined, 404);
      const [removed] = items.splice(idx, 1);
      if (removed.isDefault && items[0]) items[0].isDefault = true;
      store[actor.public_code] = items;
      await writeFileStore(store);
      if (removed.isDefault) await syncDefaultToUser(db, actor, items[0] ? items[0].fullAddress : '');
      return { ok: true };
    });
  }

  async function syncFromProfile(db, user, { name, phone, address }) {
    const trimmed = String(address || '').trim();
    const check = inspectAddress(trimmed);
    if (await hasTable(db)) {
      const [rows] = await db.execute('SELECT * FROM user_addresses WHERE user_id=? ORDER BY is_default DESC, id ASC FOR UPDATE', [user.id]);
      if (!trimmed) {
        if (rows[0]?.is_default && rows.length === 1) await db.execute('DELETE FROM user_addresses WHERE id=?', [rows[0].id]);
        return;
      }
      const def = rows.find(r => r.is_default) || rows[0];
      const full = check.valid2Tier ? check.fullAddress : trimmed;
      const street = check.valid2Tier ? check.street : trimmed;
      if (def) {
        await db.execute(
          `UPDATE user_addresses SET recipient_name=?,recipient_phone=?,province_code=?,province_name=?,ward_code=?,ward_name=?,street_address=?,full_address=?,is_default=TRUE WHERE id=?`,
          [name, phone, check.provinceCode || '', check.provinceName || '', check.wardCode || '', check.wardName || '', street.slice(0, 300), full.slice(0, 500), def.id]
        );
      } else {
        await db.execute(
          `INSERT INTO user_addresses(public_code,user_id,recipient_name,recipient_phone,province_code,province_name,ward_code,ward_name,street_address,full_address,address_type,is_default)
           VALUES(?,?,?,?,?,?,?,?,?,?,'home',TRUE)`,
          [publicCode('addr_'), user.id, name, phone, check.provinceCode || '', check.provinceName || '', check.wardCode || '', check.wardName || '', street.slice(0, 300), full.slice(0, 500)]
        );
      }
      return;
    }
    const store = await readFileStore();
    let items = Array.isArray(store[user.public_code]) ? [...store[user.public_code]] : [];
    if (!trimmed) {
      if (items.length === 1 && items[0].isDefault) { store[user.public_code] = []; await writeFileStore(store); }
      return;
    }
    const full = check.valid2Tier ? check.fullAddress : trimmed;
    const defIdx = items.findIndex(x => x.isDefault);
    const updated = {
      id: defIdx >= 0 ? items[defIdx].id : publicCode('addr_'),
      name,
      phone,
      provinceCode: check.provinceCode || '',
      provinceName: check.provinceName || '',
      wardCode: check.wardCode || '',
      wardName: check.wardName || '',
      street: check.valid2Tier ? check.street : trimmed,
      fullAddress: full,
      type: defIdx >= 0 ? items[defIdx].type : 'home',
      isDefault: true
    };
    if (defIdx >= 0) items[defIdx] = updated;
    else items.unshift(updated);
    store[user.public_code] = items;
    await writeFileStore(store);
  }

  async function saveFromOrderIfEmpty(db, user, structured) {
    if (!structured || !structured.provinceCode || !structured.wardCode) return;
    if (await hasTable(db)) {
      const [rows] = await db.execute('SELECT id FROM user_addresses WHERE user_id=? LIMIT 1 FOR UPDATE', [user.id]);
      if (rows.length || (user.default_address && user.default_address.trim())) return;
      await db.execute(
        `INSERT INTO user_addresses(public_code,user_id,recipient_name,recipient_phone,province_code,province_name,ward_code,ward_name,street_address,full_address,address_type,is_default)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,TRUE)`,
        [publicCode('addr_'), user.id, structured.name, structured.phone, structured.provinceCode, structured.provinceName, structured.wardCode, structured.wardName, structured.street, structured.fullAddress, structured.type || 'home']
      );
      await syncDefaultToUser(db, user, structured.fullAddress);
      return;
    }
    const store = await readFileStore();
    if ((store[user.public_code] && store[user.public_code].length) || (user.default_address && user.default_address.trim())) return;
    store[user.public_code] = [{
      id: publicCode('addr_'),
      name: structured.name,
      phone: structured.phone,
      provinceCode: structured.provinceCode,
      provinceName: structured.provinceName,
      wardCode: structured.wardCode,
      wardName: structured.wardName,
      street: structured.street,
      fullAddress: structured.fullAddress,
      type: structured.type || 'home',
      isDefault: true
    }];
    await writeFileStore(store);
    await syncDefaultToUser(db, user, structured.fullAddress);
  }

  function resolveEndpoint(body) {
    const raw = text(String(body?.address || ''), 500);
    fail(raw.length >= 3, 'Vui lòng nhập địa chỉ cần chuyển đổi.', 'address');
    return { ok: true, ...resolveLegacyAddress(raw) };
  }

  function geocodeEndpoint(body) {
    return geocodeVietnamAddress(body || {});
  }

  return {
    list, save, setDefault, remove, syncFromProfile, saveFromOrderIfEmpty,
    resolveEndpoint, geocodeEndpoint, validateStructuredInput, resolveLegacyAddress
  };
}

module.exports = { addressService, resolveLegacyAddress, validateStructuredInput, geocodeVietnamAddress };
