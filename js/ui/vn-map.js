'use strict';
/* vn-map.js
   Bản đồ tương tác định vị địa chỉ giao hàng chính xác tới từng ngõ/số nhà (mức zoom 21).
   - Chế độ Đường phố: Bản đồ tiếng Việt chuẩn khu vực Việt Nam (hl=vi&gl=vn), không cần API key.
   - Chế độ Vệ tinh 2026 (HD): Ảnh vệ tinh độ phân giải cao bản mới nhất 2026 kèm tên đường tiếng Việt (lyrs=y&hl=vi&gl=vn, zoom 21).
   - Khẳng định chủ quyền tuyệt đối: Quần đảo Hoàng Sa (Đặc khu Hoàng Sa - TP. Đà Nẵng)
     và Quần đảo Trường Sa (Đặc khu Trường Sa - Tỉnh Khánh Hòa) là của Việt Nam. */

const HOANG_SA_ISLANDS = [
  { name: 'Đảo Hoàng Sa', lat: 16.5347, lng: 111.6119 },
  { name: 'Đảo Phú Lâm', lat: 16.8353, lng: 112.3386 },
  { name: 'Đảo Tri Tôn', lat: 15.7850, lng: 111.2036 },
  { name: 'Đảo Linh Côn', lat: 16.6680, lng: 112.7330 },
  { name: 'Đảo Quang Hòa', lat: 16.4475, lng: 111.7069 },
  { name: 'Đảo Bạch Quy', lat: 16.0583, lng: 111.7667 },
  { name: 'Đảo Duy Mộng', lat: 16.4639, lng: 111.7444 },
  { name: 'Đảo Hữu Nhật', lat: 16.5064, lng: 111.5861 }
];

const TRUONG_SA_ISLANDS = [
  { name: 'Đảo Trường Sa Lớn', lat: 8.6442, lng: 111.9197 },
  { name: 'Đảo Song Tử Tây', lat: 11.4289, lng: 114.3319 },
  { name: 'Đảo Sinh Tồn', lat: 9.8869, lng: 114.3300 },
  { name: 'Đảo Nam Yết', lat: 10.1794, lng: 114.3650 },
  { name: 'Đảo Sơn Ca', lat: 10.3769, lng: 114.4797 },
  { name: 'Đảo Phan Vinh', lat: 8.9753, lng: 113.7083 },
  { name: 'Đảo An Bang', lat: 7.8906, lng: 112.9214 },
  { name: 'Đảo Trường Sa Đông', lat: 8.9325, lng: 112.3492 },
  { name: 'Đá Tây', lat: 8.8583, lng: 112.2500 },
  { name: 'Đảo Cô Lin', lat: 9.7711, lng: 114.2561 },
  { name: 'Đảo Len Đao', lat: 9.7767, lng: 114.3689 },
  { name: 'Đá Gạc Ma', lat: 9.7139, lng: 114.2869 }
];

let activeAddrMap = null;

function destroyAddressPreviewMap() {
  if (activeAddrMap && activeAddrMap.map) {
    try { activeAddrMap.map.remove(); } catch { /* bỏ qua */ }
  }
  activeAddrMap = null;
}

function createSovereigntyLayers(L, map) {
  const group = L.layerGroup();

  // Vùng chủ quyền Quần đảo Hoàng Sa & Trường Sa (viền nét đứt đỏ cờ)
  L.polygon([
    [17.25, 111.05], [17.25, 113.05], [15.65, 113.05], [15.65, 111.05]
  ], { color: '#dc2626', weight: 1.5, dashArray: '5,5', fillColor: '#ef4444', fillOpacity: 0.05, interactive: false }).addTo(group);

  L.polygon([
    [11.75, 111.55], [11.75, 115.85], [7.55, 115.85], [7.55, 111.55]
  ], { color: '#dc2626', weight: 1.5, dashArray: '5,5', fillColor: '#ef4444', fillOpacity: 0.05, interactive: false }).addTo(group);

  // Nhãn Biển Đông (Việt Nam)
  L.marker([13.25, 112.85], {
    interactive: false,
    icon: L.divIcon({
      className: 'vn-sea-label',
      html: `<div class="vn-sea-title">BIỂN ĐÔNG</div><div class="vn-sea-sub">VIỆT NAM</div>`,
      iconSize: [180, 44],
      iconAnchor: [90, 22]
    })
  }).addTo(group);

  // Cột mốc chủ quyền Quần đảo Hoàng Sa
  L.marker([16.55, 112.05], {
    icon: L.divIcon({
      className: 'vn-archipelago-marker',
      html: `<div class="vn-sov-badge"><span class="vn-flag-star">★</span><span>QUẦN ĐẢO HOÀNG SA</span></div>
             <div class="vn-sov-sub">Đặc khu Hoàng Sa · TP. Đà Nẵng · Việt Nam</div>`,
      iconSize: [240, 46],
      iconAnchor: [120, 23]
    })
  }).bindPopup('<b>🇻🇳 Quần đảo Hoàng Sa</b><br>Đặc khu Hoàng Sa, Thành phố Đà Nẵng — Chủ quyền thiêng liêng của Việt Nam.').addTo(group);

  // Cột mốc chủ quyền Quần đảo Trường Sa
  L.marker([9.65, 113.55], {
    icon: L.divIcon({
      className: 'vn-archipelago-marker',
      html: `<div class="vn-sov-badge"><span class="vn-flag-star">★</span><span>QUẦN ĐẢO TRƯỜNG SA</span></div>
             <div class="vn-sov-sub">Đặc khu Trường Sa · Tỉnh Khánh Hòa · Việt Nam</div>`,
      iconSize: [246, 46],
      iconAnchor: [123, 23]
    })
  }).bindPopup('<b>🇻🇳 Quần đảo Trường Sa</b><br>Đặc khu Trường Sa, Tỉnh Khánh Hòa — Chủ quyền thiêng liêng của Việt Nam.').addTo(group);

  // Các đảo chi tiết thuộc Hoàng Sa & Trường Sa (hiện rõ khi phóng gần z >= 7)
  const islandDetailGroup = L.layerGroup();
  const addIslandMarkers = (list, adminLabel) => {
    list.forEach(isl => {
      L.marker([isl.lat, isl.lng], {
        icon: L.divIcon({
          className: 'vn-island-pin',
          html: `<span class="vn-island-dot">★</span><span class="vn-island-name">${esc(isl.name)}</span>`,
          iconSize: [150, 22],
          iconAnchor: [10, 11]
        })
      }).bindPopup(`<b>🇻🇳 ${esc(isl.name)}</b><br>${esc(adminLabel)}, Việt Nam`).addTo(islandDetailGroup);
    });
  };
  addIslandMarkers(HOANG_SA_ISLANDS, 'Đặc khu Hoàng Sa, TP. Đà Nẵng');
  addIslandMarkers(TRUONG_SA_ISLANDS, 'Đặc khu Trường Sa, Tỉnh Khánh Hòa');

  const syncZoomVisibility = () => {
    const z = map.getZoom();
    if (z >= 7) {
      if (!map.hasLayer(islandDetailGroup)) map.addLayer(islandDetailGroup);
    } else if (map.hasLayer(islandDetailGroup)) {
      map.removeLayer(islandDetailGroup);
    }
  };
  map.on('zoomend', syncZoomVisibility);
  group.addTo(map);
  syncZoomVisibility();
}

function renderOrUpdateAddressMap(containerId, { lat, lng, zoom = 18, label = '', mode = 'street', onPinMoved }) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!window.L) {
    el.innerHTML = `<div class="h-full grid place-items-center p-4 text-center text-xs text-slate-500 bg-slate-100">
      <div><i class="fa-solid fa-location-dot text-orange-500 text-xl mb-1"></i>
      <div class="font-bold text-slate-700">${esc(label)}</div>
      <div>Tọa độ: ${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}</div></div></div>`;
    return;
  }

  const L = window.L;
  if (activeAddrMap && activeAddrMap.el !== el) {
    destroyAddressPreviewMap();
  }

  if (!activeAddrMap) {
    el.innerHTML = '';
    const map = L.map(el, {
      center: [lat, lng],
      zoom,
      maxZoom: 21,
      zoomControl: true,
      attributionControl: true
    });
    map.attributionControl.setPrefix('🇻🇳 Bản đồ 2026 · Hoàng Sa, Trường Sa là của Việt Nam');

    // Bản đồ đường phố chuẩn Việt Nam (hl=vi&gl=vn): hiện rõ số nhà, ngõ, trường học, không cần API key
    const streetBase = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&hl=vi&gl=vn&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 21,
      maxNativeZoom: 21
    });

    // Ảnh vệ tinh HD bản mới nhất 2026 kèm nhãn đường phố tiếng Việt (hl=vi&gl=vn, độ phân giải tới zoom 21)
    const satelliteBase = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&hl=vi&gl=vn&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      maxZoom: 21,
      maxNativeZoom: 20
    });

    if (mode === 'satellite') {
      satelliteBase.addTo(map);
    } else {
      streetBase.addTo(map);
    }

    createSovereigntyLayers(L, map);

    const pinIcon = L.divIcon({
      className: 'apex-map-pin-wrap',
      html: `<div class="apex-map-pin"><i class="fa-solid fa-location-dot"></i></div><div class="apex-map-pulse"></div>`,
      iconSize: [38, 44],
      iconAnchor: [19, 40],
      popupAnchor: [0, -36]
    });

    const marker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
    if (label) marker.bindPopup(`<b>📍 Địa chỉ nhận hàng</b><br>${esc(label)}`).openPopup();

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      if (onPinMoved) onPinMoved(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
    });
    map.on('click', ev => {
      marker.setLatLng(ev.latlng);
      if (onPinMoved) onPinMoved(Number(ev.latlng.lat.toFixed(6)), Number(ev.latlng.lng.toFixed(6)));
    });

    activeAddrMap = { el, map, marker, streetBase, satelliteBase, mode, homeLatLng: [lat, lng], homeZoom: zoom };
    setTimeout(() => { try { map.invalidateSize(); } catch { /* bỏ qua */ } }, 80);
    return;
  }

  const M = activeAddrMap;
  M.homeLatLng = [lat, lng];
  M.homeZoom = zoom;
  if (M.mode !== mode) {
    M.mode = mode;
    if (mode === 'satellite') {
      if (M.map.hasLayer(M.streetBase)) M.map.removeLayer(M.streetBase);
      if (!M.map.hasLayer(M.satelliteBase)) M.satelliteBase.addTo(M.map);
    } else {
      if (M.map.hasLayer(M.satelliteBase)) M.map.removeLayer(M.satelliteBase);
      if (!M.map.hasLayer(M.streetBase)) M.streetBase.addTo(M.map);
    }
  }
  M.marker.setLatLng([lat, lng]);
  if (label) M.marker.bindPopup(`<b>📍 Địa chỉ nhận hàng</b><br>${esc(label)}`).openPopup();
  M.map.setView([lat, lng], zoom, { animate: !reduceMotion });
  setTimeout(() => { try { M.map.invalidateSize(); } catch { /* bỏ qua */ } }, 60);
}

function flyAddressMapToSovereign(target) {
  if (!activeAddrMap || !activeAddrMap.map) return;
  if (target === 'hoangsa') {
    activeAddrMap.map.flyTo([16.5347, 111.95], 8, { duration: reduceMotion ? 0 : 0.8 });
  } else if (target === 'truongsa') {
    activeAddrMap.map.flyTo([9.65, 113.55], 7, { duration: reduceMotion ? 0 : 0.8 });
  } else if (target === 'pin' && activeAddrMap.homeLatLng) {
    activeAddrMap.map.flyTo(activeAddrMap.homeLatLng, activeAddrMap.homeZoom || 18, { duration: reduceMotion ? 0 : 0.6 });
    activeAddrMap.marker.openPopup();
  }
}
