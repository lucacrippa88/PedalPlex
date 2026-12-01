// Check published and verified gear counts and award badges
async function checkAndAwardGearBadges() {
  const token = localStorage.getItem('authToken');
  if (!token) return; // Guest users don't get badges
  
  try {
    // Get user stats from API to get TOTAL gear counts
    const statsRes = await fetch('https://api.pedalplex.com/USER_GET_STATS.php', {
      method: 'GET',
      headers: {
        'Authorization': 'Bearer ' + token
      }
    });
    
    if (!statsRes.ok) return;
    const stats = await statsRes.json();
    const publishedGearCount = stats.published_gears || 0;
    const verifiedGearCount = stats.verified_gears || 0;
    
    // Load badges.json to get criteria
    const badgesRes = await fetch('json/badges.json');
    const badgesData = await badgesRes.json();
    
    // Find all gear-related badges that user qualifies for
    const eligibleBadges = badgesData.badges.filter(badge => {
      if (badge.criteria && badge.criteria.published_gears) {
        return publishedGearCount >= badge.criteria.published_gears;
      }
      if (badge.criteria && badge.criteria.verified_gears) {
        return verifiedGearCount >= badge.criteria.verified_gears;
      }
      return false;
    });
    
    if (eligibleBadges.length === 0) return;
    
    // Get user's current badges
    const userRes = await fetch('https://api.pedalplex.com/USER_CHECK_AUTH_JWT.php', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      }
    });
    
    if (!userRes.ok) return;
    const userData = await userRes.json();
    const currentBadges = userData.badges || [];
    
    // Extract badge IDs from current badges (they're objects with {id, earned_at})
    const currentBadgeIds = currentBadges.map(b => b.id || b);
    
    // Find badges user doesn't have yet
    const newBadges = eligibleBadges.filter(badge => 
      !currentBadgeIds.includes(badge.id)
    );
    
    if (newBadges.length === 0) return;
    
    // Award each new badge
    for (const badge of newBadges) {
      const awardRes = await fetch('https://api.pedalplex.com/USER_AWARD_BADGE.php', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          badge_id: badge.id
        })
      });
      
      if (awardRes.ok) {
        const result = await awardRes.json();
        console.log('Gear badge award response:', result);
        
        if (result.success) {
          console.log('Gear badge awarded successfully:', badge.id);
          
          // Store in localStorage to show popup
          const pendingBadges = JSON.parse(localStorage.getItem('pendingBadges') || '[]');
          pendingBadges.push({
            id: badge.id,
            name: badge.name,
            description: badge.description,
            image: badge.image,
            awarded_at: new Date().toISOString()
          });
          localStorage.setItem('pendingBadges', JSON.stringify(pendingBadges));
        } else {
          console.error('Badge award failed:', result.error || 'Unknown error');
        }
      } else {
        const errorText = await awardRes.text();
        console.error('Badge award HTTP error:', awardRes.status, errorText);
      }
    }
    
    // Trigger badge popup check if any badges were awarded
    if (newBadges.length > 0 && typeof window.checkAndShowPendingBadges === 'function') {
      setTimeout(() => window.checkAndShowPendingBadges(), 500);
    }
    
  } catch (error) {
    console.error('Error checking gear badges:', error);
  }
}

// ==================== Global State ====================
var currentPage = 0;
var isLoading = false;
var hasMore = true;
let pedals = [];
let catalogData = [];
let catalogRenderIndex = 0;
let pedalJSON = null;
let sentinel = null;
var searchBookmark = null;
var catalogRequestId = 0; // incremented on every reset; responses from older requests are ignored
var currentSearchQuery = null;
var currentCategory = 'all';
var currentBrand = 'all';
var currentPublishedFilter = 'all'; // all | unverified | draft | private | reviewing | publicByMe | template | user
var currentSort = 'alpha'; // alpha (A-Z) | latest (New: by publishedAt) | trending (by rig usage) - via GET_CATALOG_LAZY.php
// ?sort=latest (e.g. from the "Latest gear added" notification) preselects "newest published"
if (new URLSearchParams(window.location.search).get("sort") === "latest") currentSort = 'latest';

// ==================== Helpers ====================
function setPedalJSON(jsonString) { pedalJSON = jsonString; }

function resetCatalogState() {
  catalogRequestId++;
  currentPage = 0;
  isLoading = false;
  hasMore = true;
  pedals = [];
  catalogData = [];
  catalogRenderIndex = 0;
  searchBookmark = null;

  const catalog = document.getElementById("catalog");
  catalog.innerHTML = `
    <div id="catalog-loader">
      <div class="bx--loading bx--loading--small">
        <svg class="bx--loading__svg" viewBox="0 0 100 100">
          <circle class="bx--loading__stroke" cx="50" cy="50" r="44"></circle>
        </svg>
      </div>
    </div>`;

  if (sentinel) { sentinel.remove(); sentinel = null; }
  setupCatalogObserver();
}

// ==================== Category Filter ====================
// Populate filter options from categories.json; counts from category_counts.json (generated statically)
$(function () {
  $.when(
    $.getJSON("json/categories.json"),
    $.getJSON("json/category_counts.json")
  ).done(function (catResult, countsResult) {
    const list      = catResult[0];
    const catCounts = countsResult[0] || {};
    const $filter   = $("#categoryFilter");
    list.forEach(cat => {
      const label = cat.charAt(0).toUpperCase() + cat.slice(1);
      const n = catCounts[cat];
      $filter.append($("<option>").val(cat).text(n != null ? label + " (" + n + ")" : label));
    });
  }).fail(function () {
    // Fallback: load categories without counts
    $.getJSON("json/categories.json").done(function (list) {
      const $filter = $("#categoryFilter");
      list.forEach(cat => {
        $filter.append($("<option>").val(cat).text(cat.charAt(0).toUpperCase() + cat.slice(1)));
      });
    });
  });
});

// ==================== Brand Filter ====================
// Populate brand filter options: {brand: public gears} from the brands DB (GET_BRANDS.php?counts=1, so a brand added
// from create.html shows up by itself); json/brands.json (written by generate_pages.py) is the fallback.
$(function () {
  function fill(brandCounts) {
    const brands = Object.keys(brandCounts).sort((a, b) => a.localeCompare(b));
    const $filter = $("#brandFilter");
    brands.forEach(brand => {
      $filter.append($("<option>").val(brand).text(brand + " (" + brandCounts[brand] + ")"));
    });
    window.brandsTotal = brands.length;
    $("#brandCount").text(brands.length + " brands");
  }

  $.getJSON("https://api.pedalplex.com/GET_BRANDS.php?counts=1").done(function (brandCounts) {
    if (brandCounts && !Array.isArray(brandCounts) && Object.keys(brandCounts).length) {
      fill(brandCounts);
    } else {
      loadFallback();
    }
  }).fail(loadFallback);

  function loadFallback() {
    $.getJSON("json/brands.json").done(fill).fail(function () {
      console.error("Failed to load brands for the brand filter");
    });
  }
});

// ==================== Sort Filter ====================
function syncSortButtons() {
  $("#sortFilter .bx--content-switcher-btn").each(function () {
    const selected = $(this).data("sort") === currentSort;
    $(this).toggleClass("bx--content-switcher--selected", selected).attr("aria-selected", selected);
  });
}
$(syncSortButtons);

$(document).on("click", "#sortFilter .bx--content-switcher-btn", function () {
  const sort = $(this).data("sort");
  if (sort === currentSort) return;
  currentSort = sort;
  syncSortButtons();
  searchBookmark = null;
  resetCatalogState();
  loadNextCatalogPage();
});

function updateGearsCatalogHeader() {
  const isFiltered = (currentCategory !== 'all') || (currentBrand !== 'all') || (currentSearchQuery !== null && currentSearchQuery !== '');
  const isMobile = window.innerWidth <= 1024;
  if (isFiltered && isMobile) {
    $('#pedalplex-gears-catalog, #about-pedalplex-gears-catalog').hide();
  } else {
    $('#pedalplex-gears-catalog, #about-pedalplex-gears-catalog').show();
  }
}

// ==================== Active Filter Tags ====================
function renderActiveFilters() {
  const $bar = $('#active-filters');
  $bar.empty();

  const tags = [];

  if (currentCategory && currentCategory !== 'all') {
    tags.push({ label: currentCategory.charAt(0).toUpperCase() + currentCategory.slice(1), clear: function() {
      currentCategory = 'all';
      $('#categoryFilter').val('all');
      searchBookmark = null; currentSearchQuery = null;
      resetCatalogState(); loadNextCatalogPage();
      updateGearsCatalogHeader(); renderActiveFilters();
    }});
  }

  if (currentBrand && currentBrand !== 'all') {
    tags.push({ label: currentBrand, clear: function() {
      currentBrand = 'all';
      $('#brandFilter').val('all');
      searchBookmark = null; currentSearchQuery = null;
      resetCatalogState(); loadNextCatalogPage();
      updateGearsCatalogHeader(); renderActiveFilters();
    }});
  }

  if (tags.length === 0) {
    $bar.hide();
    return;
  }

  tags.forEach(function(tag) {
    const $tag = $('<span class="active-filter-tag">')
      .text(tag.label);
    const $x = $('<button class="active-filter-tag__close" aria-label="Remove filter">')
      .html('&times;')
      .on('click', tag.clear);
    $tag.append($x);
    $bar.append($tag);
  });

  if (tags.length > 1) {
    const $clearAll = $('<button class="active-filter-clear-all">').text('Clear all').on('click', function() {
      currentCategory = 'all'; currentBrand = 'all';
      $('#categoryFilter').val('all'); $('#brandFilter').val('all');
      searchBookmark = null; currentSearchQuery = null;
      resetCatalogState(); loadNextCatalogPage();
      updateGearsCatalogHeader(); renderActiveFilters();
    });
    $bar.append($clearAll);
  }

  $bar.css('display', 'flex');
}

$(document).on("change", "#categoryFilter", function () {
  currentCategory = $(this).val();
  searchBookmark = null;
  currentSearchQuery = null;
  resetCatalogState();
  loadNextCatalogPage();
  updateGearsCatalogHeader();
  renderActiveFilters();
});

$(document).on("change", "#brandFilter", function () {
  currentBrand = $(this).val();
  searchBookmark = null;
  currentSearchQuery = null;
  resetCatalogState();
  loadNextCatalogPage();
  updateGearsCatalogHeader();
  renderActiveFilters();
});

// ==================== Lazy Catalog Render ====================
function renderCatalogIncremental(_, containerId, userRole, batchSize = 12) {

  const container = document.getElementById(containerId);
  const batch = catalogData.slice(catalogRenderIndex, catalogRenderIndex + batchSize);
  const frag = document.createDocumentFragment();

  batch.forEach(pedal => {
    const $pedalDiv = renderPedal(pedal, userRole);
    if (!$pedalDiv || !$pedalDiv[0]) {
      console.warn("Pedal non renderizzato:", pedal);
      return;
    }

    // On the gears catalog page use the new card layout
    const useCardLayout = (typeof wrapGearCard === 'function') &&
      (window.location.pathname.endsWith('/gears') || window.location.pathname.endsWith('/gears_lazy'));

    if (useCardLayout) {
      const $card = wrapGearCard(pedal, $pedalDiv, userRole);
      frag.appendChild($card[0]);
    } else {
      $pedalDiv.attr("data-author",    pedal.author || "");
      $pedalDiv.attr("data-published", (pedal.published || "draft").toLowerCase());
      frag.appendChild($pedalDiv[0]);
    }
  });

  // Rimuovi loader alla prima batch renderizzata
  const loaderEl = document.getElementById('catalog-loader');
  if (loaderEl) loaderEl.remove();

  container.appendChild(frag);
  catalogRenderIndex += batch.length;

  // mantieni sentinel alla fine
  if (sentinel) container.appendChild(sentinel);

  if (userRole !== "guest") setupEditPedalHandler(batch);

  // controlla se caricare batch successivo
  checkLoadNext();
}

// ==================== Lazy Load ====================
function loadNextCatalogPage(extraParams = {}) {
  if (isLoading || !hasMore) return;
  isLoading = true;
  const requestId = catalogRequestId;

  let url = "";
  let params = [];

  const token = localStorage.getItem("authToken");

  // ==================== SEARCH MODE (search + category + published filter) ====================
  // A date sort (latest/oldest) with no text search / published filter goes through the catalog
  // endpoint, which supports both the category and the sort.
  const dateSortOnly = currentSort !== 'alpha' &&
                       currentSearchQuery === null &&
                       currentCategory === 'all' &&
                       currentBrand === 'all' &&
                       currentPublishedFilter === 'all' &&
                       Object.keys(extraParams).length === 0;
  const isSearchMode = !dateSortOnly && (
                       currentSearchQuery !== null ||
                       currentCategory !== 'all' ||
                       currentBrand !== 'all' ||
                       currentPublishedFilter !== 'all' ||
                       Object.keys(extraParams).length > 0);

  if (isSearchMode) {
    url = "https://api.pedalplex.com/SEARCH_GEAR_LAZY.php";

    // query testo libero: il brand NON va nel testo, perché il backend lo filtra già in modo esatto
    // con il parametro brand. Nel full-text i token numerici ("1981", "29") non fanno match.
    let queryToSend = (currentSearchQuery && currentSearchQuery.trim()) ? currentSearchQuery.trim() : "";

    params.push("q=" + encodeURIComponent(queryToSend));
    params.push("limit=100");

    // filtro categoria
    if (currentCategory && currentCategory !== "all") {
      params.push("category=" + encodeURIComponent(currentCategory));
    }

    // filtro brand
    if (currentBrand && currentBrand !== "all") {
      params.push("brand=" + encodeURIComponent(currentBrand));
    }

    // filtro published
    if (currentPublishedFilter && currentPublishedFilter !== 'all') {
      params.push("published=" + encodeURIComponent(currentPublishedFilter));
    }

    // aggiungi extraParams al GET
    for (let k in extraParams) {
      params.push(k + "=" + encodeURIComponent(extraParams[k]));
    }

    // bookmark per paginazione
    if (searchBookmark) {
      params.push("bookmark=" + encodeURIComponent(searchBookmark));
    }

  // ==================== CATALOG MODE (nessun filtro) ====================
  } else {
    currentPage++;
    url = "https://api.pedalplex.com/GET_CATALOG_LAZY.php";
    params.push("page=" + currentPage);
    params.push("limit=100");

    // newest publications first / most used in rigs first
    if (currentSort === 'latest' || currentSort === 'trending') {
      params.push("sort=" + currentSort);
    }

    if (currentCategory && currentCategory !== "all") {
      params.push("category=" + encodeURIComponent(currentCategory));
    }

    if (currentBrand && currentBrand !== "all") {
      params.push("brand=" + encodeURIComponent(currentBrand));
    }
  }

  url += "?" + params.join("&");

  fetch(url, { headers: token ? { Authorization: "Bearer " + token } : {} })
    .then(r => r.json())
    .then(data => {
      if (requestId !== catalogRequestId) return;
      if (!data) {
        hasMore = false;
        if (sentinel) sentinel.remove();
        return;
      }

      // ---------- SEARCH MODE ----------
      if (isSearchMode) {
        if (!Array.isArray(data.docs) || data.docs.length === 0) {
          hasMore = false;
          if (sentinel) sentinel.remove();
          const loaderEl = document.getElementById('catalog-loader');
          if (loaderEl) loaderEl.remove();
          if (catalogData.length === 0) {
            const container = document.getElementById("catalog");
            if (container) {
              container.innerHTML = '<div style="width:100%; text-align:center; padding: 3rem 1rem; color: #888; font-size: 1.1rem;">No gear found.</div>';
            }
          }
          return;
        }

        catalogData = catalogData.concat(data.docs);
        searchBookmark = data.bookmark || null;
        hasMore = !!searchBookmark;

        if (!hasMore) {
          if (sentinel) sentinel.remove();
        }

      // ---------- CATALOG MODE ----------
      } else {
        if (!Array.isArray(data) || data.length === 0) {
          hasMore = false;
          if (sentinel) sentinel.remove();
          const loaderEl = document.getElementById('catalog-loader');
          if (loaderEl) loaderEl.remove();
          if (catalogData.length === 0) {
            const container = document.getElementById("catalog");
            if (container) {
              container.innerHTML = '<div style="width:100%; text-align:center; padding: 3rem 1rem; color: #888; font-size: 1.1rem;">No gear found.</div>';
            }
          }
          return;
        }
        catalogData = catalogData.concat(data);
      }

      renderCatalogIncremental([], "catalog", (window.currentUser?.role) || "guest", 100);
    })
    .catch(err => {
      if (requestId !== catalogRequestId) return;
      console.error("Catalog lazy error:", err);
      const loaderEl = document.getElementById('catalog-loader');
      if (loaderEl) loaderEl.remove();
      isLoading = false;
    })
    .finally(() => {
      if (requestId === catalogRequestId) isLoading = false;
    });
}

// ==================== Scroll Observer ====================
function checkLoadNext() {
  if (isLoading || !hasMore || !sentinel) return;
  const rect = sentinel.getBoundingClientRect();
  if (rect.top - window.innerHeight < 500) loadNextCatalogPage();
}

function setupCatalogObserver() {
  if (!sentinel) {
    sentinel = document.createElement('div');
    sentinel.id = 'catalog-sentinel';
    sentinel.style.height = '1px';
    document.getElementById('catalog').appendChild(sentinel);
  }
}

window.addEventListener('scroll', checkLoadNext);
window.addEventListener('resize', checkLoadNext);

// ==================== Single Pedal View ====================
function getPedalIdFromURL() {
  const params = new URLSearchParams(window.location.search);
  return params.get("id");
}

function initSinglePedalView(pedalId, userRole){
  window.singlePedalMode = true;
  const token = localStorage.getItem("authToken");
  const resultsDiv = $("#catalog");
  resultsDiv.empty();
  resultsDiv.append('<div id="catalog-global-loader"></div>');

  const cleanId = decodeURIComponent(pedalId.trim());

  fetch("https://api.pedalplex.com/GET_GEARS_BY_IDS.php", {
    method:"POST",
    headers: {
      "Content-Type":"application/json",
      "Authorization": token ? "Bearer "+token : ""
    },
    body: JSON.stringify({ids:[cleanId]})
  })
  .then(r=>r.json())
  .then(data=>{
    $("#catalog-global-loader").remove();
    const pedals = data.docs || [];
    if(pedals.length===0){
      Swal.fire({icon:"error", title:"Pedal not found", confirmButtonText:"Back to Catalog"})
        .then(()=>window.location.href="/gears");
      return;
    }
    catalogData = pedals;
    catalogRenderIndex = 0;
    renderCatalogIncremental([], 'catalog', userRole, 100);
    if(userRole!=="guest") setupEditPedalHandler(pedals);
  })
  .catch(err => {
    console.error("Single pedal fetch error:", err);
    $("#catalog-global-loader").remove();
  });
}

// ==================== Navigation + Init ====================
function initNavCatalog(userRole){
  renderNavBar(userRole);
  updatePedalCountsFromServer();
  const pedalIdFromURL = getPedalIdFromURL();
  if(pedalIdFromURL) initSinglePedalView(pedalIdFromURL,userRole);
  else {
    setupCatalogObserver();
    loadNextCatalogPage();
  }

}

// ==================== CREATE NEW PEDAL ====================
// Guests must pass a reCAPTCHA (verified again by the server) before their gear is sent
function askGuestCaptcha() {
  return Swal.fire({
    title: 'One last step',
    html: '<p style="margin:0 0 12px;">Please confirm you are not a robot to submit your gear.</p><div id="gear-captcha" style="display:flex;justify-content:center;min-height:78px;"></div>',
    showCancelButton: true,
    confirmButtonText: 'Submit gear',
    cancelButtonText: 'Cancel',
    background: '#2e2e2e',
    color: '#ffffff',
    customClass: { confirmButton: 'bx--btn bx--btn--primary', cancelButton: 'bx--btn bx--btn--secondary' },
    didOpen: () => {
      if (typeof grecaptcha === 'undefined') { Swal.showValidationMessage('Verification unavailable, please try again later'); return; }
      grecaptcha.ready(() => grecaptcha.render('gear-captcha', { sitekey: '6LerYkksAAAAAMbhqqezJ-JOvmUVyZkQMT9Q6fm1', theme: 'dark' }));
    },
    preConfirm: () => {
      const t = (typeof grecaptcha !== 'undefined') ? grecaptcha.getResponse() : '';
      if (!t) { Swal.showValidationMessage('Please complete the verification'); return false; }
      return t;
    }
  });
}

// source (optional): an existing gear to clone; the builder opens pre-filled with a copy of it
function createNewPedal(source) {
  const isGuest = !window.currentUser || window.currentUser.role === "guest";
  const cloneSource = (source && source._id) ? source : null;

  Swal.fire({
    title: cloneSource ? `Clone of ${gearLabel(cloneSource)}` : 'Gear Builder',
    html: `<iframe src="create.html" class="builder-iframe" style="width:100%; height:80vh; border:none;" id="swal-builder-iframe"></iframe>`,
    didOpen: () => {
      if (!cloneSource) return;
      const copy = JSON.parse(JSON.stringify(cloneSource));
      Object.keys(copy).forEach(k => { if (k.charAt(0) === '_') delete copy[k]; }); // _id, _rev, _attachments...
      delete copy.id; delete copy.verified; delete copy.canEdit; delete copy.publishedAt; delete copy.createdByGuest;
      delete copy.author; delete copy.authorId;
      copy.published = 'unverified';

      const iframe = document.getElementById('swal-builder-iframe');
      iframe.addEventListener('load', () => {
        const checkReady = setInterval(() => {
          if (iframe.contentWindow && typeof iframe.contentWindow.syncUIFromJSON === 'function') {
            clearInterval(checkReady);
            iframe.contentWindow.syncUIFromJSON(copy);
          }
        }, 100);
      });
    },
    width: '100%',
    allowOutsideClick: false,
    allowEscapeKey: false,
    showCloseButton: false,
    showConfirmButton: true,
    showCancelButton: true,
    // showDenyButton: true,
    confirmButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M13 24 4 15 5.414 13.586 13 21.171 26.586 7.586 28 9 13 24z'></path></svg>Create Gear",
    // denyButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M12 12H14V24H12z'></path><path d='M18 12H20V24H18z'></path><path d='M4,6V8H6V28a2,2,0,0,0,2,2H24a2,2,0,0,0,2-2V8h2V6ZM8,28V8H24V28Z'></path><path d='M12 2H20V4H12z'></path></svg>Delete Gear",
    cancelButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M20,10H7.8149l3.5874-3.5859L10,5,4,11,10,17l1.4023-1.4146L7.8179,12H20a6,6,0,0,1,0,12H12v2h8a8,8,0,0,0,0-16Z'></path></svg>Cancel",
    customClass: {
      popup: 'builder-swal',
      confirmButton: 'bx--btn bx--btn--primary',
      denyButton: 'bx--btn bx--btn--danger',
      cancelButton: 'bx--btn bx--btn--secondary'
    },
    background: '#2e2e2e',
    color: '#ffffff',
    preConfirm: () => {
      const iframe = document.getElementById('swal-builder-iframe');
      if (!iframe || !iframe.contentWindow || !iframe.contentWindow.getPedalValidation) {
        Swal.showValidationMessage('Builder not ready');
        return false;
      }
      const validation = iframe.contentWindow.getPedalValidation();
      if (validation.cssError) {
        Swal.showValidationMessage(`CSS Error: ${validation.cssError}`);
        return false;
      }
      if (validation.hasMissingFields) {
        Swal.showValidationMessage("Please fill all required fields!");
        return false;
      }
      if (validation.duplicateFound) {
        Swal.showValidationMessage("Duplicate control labels detected!");
        return false;
      }
      return validation.pedal;
    }
  }).then(async result => {
    if (result.isConfirmed) {
      const newPedal = result.value;
      newPedal.author = window.currentUser?.username || "unknown";
      newPedal.authorId = window.currentUser?.userid || null;
      const token = localStorage.getItem('authToken');
      const headers = { 'Content-Type': 'application/json' };

      if (isGuest) {
        // No account: credited to the site by the server, which also flags it and queues it for review
        const cap = await askGuestCaptcha();
        if (!cap.isConfirmed) return;
        newPedal._captcha = cap.value;
      } else {
        headers['Authorization'] = 'Bearer ' + token;
      }

      fetch('https://api.pedalplex.com/CREATE_GEAR.php', {
        method: 'POST',
        headers,
        body: JSON.stringify(newPedal)
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          Swal.fire({
            title: isGuest ? 'Submitted!' : 'Created!',
            text: isGuest ? 'Thanks! Your gear is now in the catalog, flagged as unverified until it has been checked.' : undefined,
            icon: 'success',
            confirmButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M13 24 4 15 5.414 13.586 13 21.171 26.586 7.586 28 9 13 24z'></path></svg>Ok",
            customClass: { confirmButton: 'bx--btn bx--btn--primary' }
          }).then(() => {
            // guests: the server forces "unverified" and the gear is visible to everyone, so reload from the server
            if (isGuest) { resetCatalogState(); loadNextCatalogPage(); updatePedalCountsFromServer(); return; }
            pedals.push({...newPedal, _id:data.id, _rev:data.rev, canEdit:true});
            catalogData.push({...newPedal, _id:data.id, _rev:data.rev, canEdit:true});
            renderCatalogIncremental([], 'catalog', window.currentUser.role || "user", 12);
            updatePedalCountsFromServer();
          });
        } else {
          Swal.fire('Error', data.error || 'Failed to create', 'error');
        }
      })
      .catch(err => {
        Swal.fire('Error', err.message || 'Failed to create', 'error');
      });
    }
  });
}

// ==================== CLONE GEAR (everyone, guests included) ====================
// The catalog list may carry a light version of the gear: fetch the full document when controls are missing.
$(document).on("click", ".clone-btn", function () {
  const pedal = $(this).data("pedal");
  if (!pedal) return;

  if (pedal.controls && pedal.controls.length) { createNewPedal(pedal); return; }

  const token = localStorage.getItem("authToken");
  fetch("https://api.pedalplex.com/GET_GEARS_BY_IDS.php", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": token ? "Bearer " + token : "" },
    body: JSON.stringify({ ids: [pedal._id] })
  })
  .then(r => r.json())
  .then(data => {
    if (!data.docs || !data.docs.length) throw new Error("Gear not found");
    createNewPedal(data.docs[0]);
  })
  .catch(err => Swal.fire('Error', err.message || 'Failed to load the gear', 'error'));
});



// ==================== UPDATE PEDAL COUNTS ====================
function updatePedalCountsFromServer(activeFilter = null) {
  const token = localStorage.getItem("authToken");

  // === MOSTRA LOADER INLINE ===
  showPedalCountsLoader();

  fetch("https://api.pedalplex.com/GET_CATALOG_COUNTS.php", {
    headers: token ? { Authorization: "Bearer " + token } : {}
  })
  .then(r => r.json())
  .then(counts => {

    const isActive = f => activeFilter === f ? "active-filter" : "";

    let countsHtml =
      `${counts.total} gear${counts.total === 1 ? "" : "s"} (` +
      `All: <span class="status-filter ${isActive("all")}" data-filter="all">${counts.total}</span>`;

    // Unverified gears (community-made, not checked yet) are visible to everyone; the admin gets the queue highlighted
    if (counts.unverified > 0 || window.currentUser?.role === "admin") {
      const unverifiedStyle = (window.currentUser?.role === "admin" && counts.unverified > 0)
        ? 'style="background:#f1c21b;color:#161616;border-radius:50%;padding:1px 5px;font-size:0.75rem;font-weight:bold;min-width:18px;text-align:center;"'
        : '';
      countsHtml += `, Unverified: <span class="status-filter ${isActive("unverified")}" data-filter="unverified" ${unverifiedStyle}>${counts.unverified || 0}</span>`;
    }

    if (window.currentUser?.role !== "guest") {

      countsHtml += `, Draft: <span class="status-filter ${isActive("draft")}" data-filter="draft">${counts.draft}</span>`;
      countsHtml += `, Private: <span class="status-filter ${isActive("private")}" data-filter="private">${counts.private}</span>`;

      const reviewingStyle = counts.reviewing > 0
        ? 'style="background:#ff0000;color:white;border-radius:50%;padding:1px 5px;font-size:0.75rem;font-weight:bold;min-width:18px;text-align:center;"'
        : '';

      countsHtml += `, Review: <span class="status-filter ${isActive("reviewing")}" data-filter="reviewing" ${reviewingStyle}>${counts.reviewing}</span>`;
      countsHtml += `, Template: <span class="status-filter ${isActive("template")}" data-filter="template">${counts.template}</span>`;

      countsHtml += `, By me: <span class="status-filter ${isActive("publicByMe")}" data-filter="publicByMe">${counts.publicByMe}</span>`;

      if (window.currentUser?.role === "admin") {
        countsHtml += `, By users: <span>${counts.byUsers}</span>`;
      }
    }

    countsHtml += `)`;

    $("#pedalCount").html(countsHtml);
    
    // Check and award gear publishing badges
    if (window.currentUser?.role !== "guest") {
      checkAndAwardGearBadges();
    }

    $(".status-filter[data-filter]").off("click").on("click", function () {
      const filter = $(this).data("filter");

      searchBookmark = null;
      catalogData = [];
      catalogRenderIndex = 0;

      currentPublishedFilter = filter;

      resetCatalogState();
      loadNextCatalogPage();
    });
  })
  .catch(err => {
    console.error("Counts fetch error:", err);
    $("#pedalCount").html(""); // fallback pulito
  });
}




// HELPER: show loader during counters fetch
function showPedalCountsLoader() {
  $("#pedalCount").html(`
    <span class="bx--inline-loading bx--inline-loading--small">
      <div class="bx--inline-loading__animation">
        <div class="bx--loading bx--loading--small">
          <svg class="bx--loading__svg" viewBox="0 0 100 100">
            <circle class="bx--loading__stroke" cx="50" cy="50" r="44"></circle>
          </svg>
        </div>
      </div>
      <span class="bx--inline-loading__text">Loading counters…</span>
    </span>
  `);
}
