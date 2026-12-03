/* Browse pack metadata first, then load artwork from the selected archive. */
(() => {
  'use strict';
  const S = window.KrakenStudio, $ = s => document.querySelector(s);
  const dialog = $('#packDialog'), search = $('#packSearch'), list = $('#packResults'), status = $('#packStatus');
  let packs = [], pending = false, ready = false, activeKey = null, scanNote = 'Scanning pack folders…';

  function render() {
    const terms = search.value.trim().toLowerCase().split(/\s+/);
    const matches = packs.filter(pack => terms.every(term => pack.name.toLowerCase().includes(term)));
    status.textContent = scanNote || (search.value ? `${matches.length} of ${packs.length} packs` : `${packs.length} packs found`);
    list.replaceChildren();
    for (const pack of matches) {
      const button = document.createElement('button');
      const name = document.createElement('span'), count = document.createElement('small');
      name.textContent = pack.name;
      count.textContent = activeKey === pack.key ? 'Opening…' : pack.images.toLocaleString() + (pack.images === 1 ? ' image' : ' images');
      button.append(name, count);
      button.disabled = activeKey !== null;
      button.addEventListener('click', () => open(pack));
      list.append(button);
    }
  }

  async function refresh() {
    if (pending || ready || !dialog.open) return;
    pending = true;
    try {
      const response = await fetch('/api/dd/packs'), data = await response.json();
      if (!response.ok) throw Error(data.error);
      packs = data.packs;
      ready = !data.scanning;
      scanNote = data.scanning ? `Scanning pack folders · ${data.scanned} checked so far`
        : data.folders.length ? '' : "No Dungeondraft folders yet: add yours in Maelstrom's Settings, under Map Studio art.";
      render();
      if (data.scanning) setTimeout(refresh, 1000);
    } catch (e) {
      scanNote = 'Could not list the packs. Reopen the browser to retry.';
      render();
    } finally {
      pending = false;
    }
  }

  async function open(pack) {
    activeKey = pack.key;
    scanNote = '';
    render();
    try {
      const response = await fetch('/api/dd/pack?key=' + encodeURIComponent(pack.key)), data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (!data.assets.length) throw Error('No supported artwork was found in this pack.');
      $('#categories').dataset.source = window.KrakenLibrarySort.sourceOf(data.assets[0]);
      $('#categories').dataset.active = 'All';
      $('#assetSearch').value = '';
      window.KrakenBeta02.assetFilter = 'all';
      S.addAssets(data.assets);
      $('#ddStatus').textContent = pack.name + ' · ' + data.assets.length.toLocaleString() + ' images';
      dialog.close();
      if (S.mode === 'rooms') window.KrakenRooms.refreshAssets();
    } catch (e) {
      scanNote = 'Could not open ' + pack.name + '. ' + e.message;
    } finally {
      activeKey = null;
      render();
    }
  }
  search.addEventListener('input', render);
  $('#ddPackBtn').onclick = () => { dialog.showModal(); render(); void refresh(); };
})();
