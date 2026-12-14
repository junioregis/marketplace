const DATA_URL = "./data.json";

const FALLBACK_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="#fafafa"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="20">Imagem indisponível</text>
    </svg>`
  );

const CATEGORY_EMOJI = {
  Todos: "✨",
  Veículos: "🚗",
  Consoles: "🎮",
  Eletrodomésticos: "☕",
  "Jogos de Tabuleiro": "🎲",
  Periféricos: "⌨️",
  "Jogos Xbox 360": "🕹️",
  Acessórios: "🧰",
  Livros: "📚"
};

const getCategoryEmoji = (category) => CATEGORY_EMOJI[category] || "📦";

let produtos = [];
let activeCategory = "Todos";
let searchQuery = "";
let sortMode = "priority";
let currentModalImages = [];
let currentModalImgIdx = 0;

const gridEl = document.getElementById("catalogGrid");
const filtersEl = document.getElementById("categoryFilters");
const statsBarEl = document.getElementById("statsBar");
const sortSelect = document.getElementById("sortSelect");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");

const modalBackdrop = document.getElementById("itemModal");
const closeModalBtn = document.getElementById("closeModalBtn");
const modalMainImg = document.getElementById("modalMainImg");
const modalPrevBtn = document.getElementById("modalPrevBtn");
const modalNextBtn = document.getElementById("modalNextBtn");
const modalImgCounter = document.getElementById("modalImgCounter");
const modalThumbs = document.getElementById("modalThumbs");
const modalMeta = document.getElementById("modalMeta");
const modalTitle = document.getElementById("modalTitle");
const modalDesc = document.getElementById("modalDesc");
const modalSpecs = document.getElementById("modalSpecs");
const modalPrice = document.getElementById("modalPrice");
const modalCopyBtn = document.getElementById("modalCopyBtn");

const formatBRL = (value) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function copyInterest(item, btnElement) {
  const text = `Olá! Tenho interesse no item: ${item.titulo} (${formatBRL(item.preco)})`;
  if (!btnElement.dataset.defaultLabel) {
    btnElement.dataset.defaultLabel = btnElement.textContent;
  }

  const onSuccess = () => {
    if (btnElement._copyTimer) {
      clearTimeout(btnElement._copyTimer);
    }
    btnElement.textContent = "Copiado! Cole no WhatsApp";
    btnElement.classList.add("btn-copied");
    btnElement._copyTimer = setTimeout(() => {
      btnElement.textContent = btnElement.dataset.defaultLabel || "Tenho interesse";
      btnElement.classList.remove("btn-copied");
      btnElement._copyTimer = null;
    }, 2200);
  };

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(onSuccess).catch(() => fallbackCopy(text, onSuccess));
  } else {
    fallbackCopy(text, onSuccess);
  }
}

function fallbackCopy(text, callback) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
    callback();
  } finally {
    document.body.removeChild(textarea);
  }
}

function matchesSearch(item, term) {
  if (!term) return true;
  return (
    (item.titulo || "").toLowerCase().includes(term) ||
    (item.descricao || "").toLowerCase().includes(term) ||
    (item.categoria || "").toLowerCase().includes(term)
  );
}

function getPriority(item) {
  const raw = item.prioridade ?? item.rating ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function renderFilters() {
  const term = searchQuery.trim().toLowerCase();
  const matchingSearch = produtos.filter((item) => matchesSearch(item, term));

  const counts = new Map();
  const prioStats = new Map();

  produtos.forEach((p) => {
    if (!p.categoria) return;
    if (!counts.has(p.categoria)) {
      counts.set(p.categoria, 0);
      prioStats.set(p.categoria, { sum: 0, total: 0 });
    }
    const stat = prioStats.get(p.categoria);
    stat.sum += getPriority(p);
    stat.total += 1;
  });

  matchingSearch.forEach((p) => {
    if (p.categoria) {
      counts.set(p.categoria, (counts.get(p.categoria) || 0) + 1);
    }
  });

  const sortedCats = [...counts.keys()].sort((a, b) => {
    const statA = prioStats.get(a);
    const statB = prioStats.get(b);
    const avgA = statA && statA.total ? statA.sum / statA.total : 0;
    const avgB = statB && statB.total ? statB.sum / statB.total : 0;
    if (avgB !== avgA) return avgB - avgA;

    const countDiff = (statB?.total || 0) - (statA?.total || 0);
    return countDiff !== 0 ? countDiff : a.localeCompare(b, "pt-BR");
  });

  const categories = [
    { name: "Todos", count: matchingSearch.length },
    ...sortedCats.map((cat) => ({ name: cat, count: counts.get(cat) || 0 }))
  ];

  filtersEl.innerHTML = "";

  categories.forEach(({ name, count }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `filter-btn ${name === activeCategory ? "active" : ""}`;

    const label = document.createElement("span");
    label.className = "filter-label";
    label.textContent = `${getCategoryEmoji(name)} ${name}`;

    const badge = document.createElement("span");
    badge.className = "filter-count";
    badge.textContent = String(count);

    btn.append(label, badge);
    btn.onclick = () => {
      activeCategory = name;
      renderFilters();
      renderCatalog();
    };
    filtersEl.appendChild(btn);
  });
}

function renderCatalog() {
  const term = searchQuery.trim().toLowerCase();

  const filtered = produtos
    .filter((item) => {
      const matchCat = activeCategory === "Todos" || item.categoria === activeCategory;
      return matchCat && matchesSearch(item, term);
    })
    .sort((a, b) => {
      if (sortMode === "price-asc") {
        const priceDiff = (Number(a.preco) || 0) - (Number(b.preco) || 0);
        return priceDiff !== 0 ? priceDiff : a._rand - b._rand;
      }
      if (sortMode === "price-desc") {
        const priceDiff = (Number(b.preco) || 0) - (Number(a.preco) || 0);
        return priceDiff !== 0 ? priceDiff : a._rand - b._rand;
      }

      const prioDiff = getPriority(b) - getPriority(a);
      return prioDiff !== 0 ? prioDiff : a._rand - b._rand;
    });

  statsBarEl.textContent = `${filtered.length} ${filtered.length === 1 ? "item" : "itens"}`;

  gridEl.innerHTML = "";

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "state-box";

    const msg = document.createElement("p");
    msg.textContent = "Nenhum produto encontrado para este filtro.";

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "btn state-reset-btn";
    resetBtn.textContent = "Limpar filtros";
    resetBtn.onclick = () => {
      activeCategory = "Todos";
      searchQuery = "";
      searchInput.value = "";
      clearSearchBtn.hidden = true;
      renderFilters();
      renderCatalog();
    };

    empty.append(msg, resetBtn);
    gridEl.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const imgs = Array.isArray(item.imagens) && item.imagens.length ? item.imagens : [FALLBACK_IMG];

    const card = document.createElement("article");
    card.className = "card";

    // Media
    const media = document.createElement("div");
    media.className = "card-media";
    media.onclick = () => openModal(item);

    const img = document.createElement("img");
    img.src = imgs[0];
    img.alt = item.titulo || "Produto";
    img.loading = "lazy";
    img.onerror = () => {
      img.onerror = null;
      img.src = FALLBACK_IMG;
    };
    media.appendChild(img);

    if (imgs.length > 1) {
      const photoCount = document.createElement("span");
      photoCount.className = "photo-count";
      photoCount.textContent = `+${imgs.length - 1} fotos`;
      media.appendChild(photoCount);
    }

    // Body
    const body = document.createElement("div");
    body.className = "card-body";

    const meta = document.createElement("div");
    meta.className = "card-meta";

    const catSpan = document.createElement("span");
    catSpan.className = "category-label";
    catSpan.textContent = item.categoria ? `${getCategoryEmoji(item.categoria)} ${item.categoria}` : "";
    meta.appendChild(catSpan);

    if (item.condicao) {
      const condSpan = document.createElement("span");
      condSpan.className = "tag-condition";
      condSpan.textContent = item.condicao;
      meta.appendChild(condSpan);
    }

    const title = document.createElement("h2");
    title.className = "card-title";
    title.textContent = item.titulo || "";
    title.onclick = () => openModal(item);

    const desc = document.createElement("p");
    desc.className = "card-desc";
    desc.textContent = item.descricao || "";

    const footer = document.createElement("div");
    footer.className = "card-footer";

    const price = document.createElement("span");
    price.className = "price";
    price.textContent = formatBRL(item.preco);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const detailsBtn = document.createElement("button");
    detailsBtn.type = "button";
    detailsBtn.className = "btn";
    detailsBtn.textContent = "Detalhes";
    detailsBtn.onclick = () => openModal(item);

    const interestBtn = document.createElement("button");
    interestBtn.type = "button";
    interestBtn.className = "btn btn-primary";
    interestBtn.textContent = "Tenho interesse";
    interestBtn.onclick = () => copyInterest(item, interestBtn);

    actions.append(detailsBtn, interestBtn);
    footer.append(price, actions);
    body.append(meta, title, desc, footer);
    card.append(media, body);
    gridEl.appendChild(card);
  });
}

function setModalImage(index) {
  if (!currentModalImages.length) return;
  const total = currentModalImages.length;
  currentModalImgIdx = ((index % total) + total) % total;

  modalMainImg.src = currentModalImages[currentModalImgIdx];
  modalImgCounter.textContent = `${currentModalImgIdx + 1} / ${total}`;

  modalThumbs.querySelectorAll(".modal-thumb").forEach((t, i) => {
    t.classList.toggle("active", i === currentModalImgIdx);
  });
}

function openModal(item) {
  const imgs = Array.isArray(item.imagens) && item.imagens.length ? item.imagens : [FALLBACK_IMG];
  currentModalImages = imgs;
  currentModalImgIdx = 0;

  modalMeta.innerHTML = "";
  const catSpan = document.createElement("span");
  catSpan.className = "category-label";
  catSpan.textContent = item.categoria ? `${getCategoryEmoji(item.categoria)} ${item.categoria}` : "";
  modalMeta.appendChild(catSpan);

  if (item.condicao) {
    const condSpan = document.createElement("span");
    condSpan.className = "tag-condition";
    condSpan.textContent = item.condicao;
    modalMeta.appendChild(condSpan);
  }

  modalTitle.textContent = item.titulo || "";
  modalDesc.textContent = item.descricao || "";
  modalPrice.textContent = formatBRL(item.preco);

  modalMainImg.alt = item.titulo || "Produto";
  modalMainImg.onerror = () => {
    modalMainImg.onerror = null;
    modalMainImg.src = FALLBACK_IMG;
  };

  const hasMultiple = imgs.length > 1;
  modalPrevBtn.hidden = !hasMultiple;
  modalNextBtn.hidden = !hasMultiple;
  modalImgCounter.hidden = !hasMultiple;

  modalThumbs.innerHTML = "";
  if (hasMultiple) {
    imgs.forEach((src, idx) => {
      const thumb = document.createElement("img");
      thumb.src = src;
      thumb.alt = `Foto ${idx + 1}`;
      thumb.className = `modal-thumb ${idx === 0 ? "active" : ""}`;
      thumb.onerror = () => {
        thumb.onerror = null;
        thumb.src = FALLBACK_IMG;
      };
      thumb.onclick = () => setModalImage(idx);
      modalThumbs.appendChild(thumb);
    });
  }

  setModalImage(0);

  const entries = item.detalhes ? Object.entries(item.detalhes) : [];
  modalSpecs.innerHTML = "";
  if (entries.length > 0) {
    modalSpecs.style.display = "block";
    entries.forEach(([k, v]) => {
      const row = document.createElement("div");
      row.className = "spec-row";

      const keyEl = document.createElement("span");
      keyEl.className = "spec-key";
      keyEl.textContent = k;

      const valEl = document.createElement("span");
      valEl.className = "spec-val";
      valEl.textContent = String(v);

      row.append(keyEl, valEl);
      modalSpecs.appendChild(row);
    });
  } else {
    modalSpecs.style.display = "none";
  }

  modalCopyBtn.classList.remove("btn-copied");
  modalCopyBtn.textContent = "Tenho interesse";
  modalCopyBtn.onclick = () => copyInterest(item, modalCopyBtn);

  document.body.style.overflow = "hidden";
  modalBackdrop.classList.add("open");
}

function closeModal() {
  modalBackdrop.classList.remove("open");
  document.body.style.overflow = "";
}

async function init() {
  try {
    const response = await fetch(DATA_URL, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const raw = await response.json();
    produtos = raw.map((item) => ({ ...item, _rand: Math.random() }));
    renderFilters();
    renderCatalog();
  } catch (err) {
    statsBarEl.textContent = "Erro ao carregar";
    const errBox = document.createElement("div");
    errBox.className = "state-box";
    errBox.textContent = `Não foi possível carregar data.json (${err.message}).`;
    gridEl.replaceChildren(errBox);
  }
}

closeModalBtn.onclick = closeModal;
modalPrevBtn.onclick = () => setModalImage(currentModalImgIdx - 1);
modalNextBtn.onclick = () => setModalImage(currentModalImgIdx + 1);
modalBackdrop.onclick = (e) => {
  if (e.target === modalBackdrop) closeModal();
};
document.addEventListener("keydown", (e) => {
  if (!modalBackdrop.classList.contains("open")) return;
  if (e.key === "Escape") closeModal();
  if (e.key === "ArrowLeft" && currentModalImages.length > 1) setModalImage(currentModalImgIdx - 1);
  if (e.key === "ArrowRight" && currentModalImages.length > 1) setModalImage(currentModalImgIdx + 1);
});

sortSelect.addEventListener("change", (e) => {
  sortMode = e.target.value;
  renderCatalog();
});

searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value;
  clearSearchBtn.hidden = searchQuery.length === 0;
  renderFilters();
  renderCatalog();
});

clearSearchBtn.onclick = () => {
  searchInput.value = "";
  searchQuery = "";
  clearSearchBtn.hidden = true;
  searchInput.focus();
  renderFilters();
  renderCatalog();
};

init();