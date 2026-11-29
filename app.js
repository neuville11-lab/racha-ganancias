import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, addDoc, collection, deleteDoc, doc, getDocs, orderBy, query, serverTimestamp, where } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const sources = ["Surebets", "Promociones", "Ventas", "Otros"];
const colors = { Surebets: "#4eb897", Promociones: "#ff9e78", Ventas: "#8870ee", Otros: "#aaa5b7" };
const currency = (cents) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format((cents || 0) / 100);
const formatMonth = (key) => new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(new Date(`${key}-15T12:00:00`));
const formatDate = (value) => new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T12:00:00`));
const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const configured = Object.values(firebaseConfig).every((value) => value && !value.startsWith("PEGA_AQUI"));
const demoMode = new URLSearchParams(window.location.search).get("demo") === "1";
let auth, db, currentUser, selectedMonth = monthKey(new Date()), entries = [], salesItems = [], demoEntries = null, demoSales = null, activeSource = "Todos", activeSalesFilter = "all", busy = false;

function show(id) { $(id).classList.remove("hidden"); }
function hide(id) { $(id).classList.add("hidden"); }
function toast(message) { $("toast").textContent = message; show("toast"); window.setTimeout(() => hide("toast"), 2800); }
function showLoginError(message) { $("login-error").textContent = message; show("login-error"); }
function localDate(date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
function offsetMonth(key, offset) { const date = new Date(`${key}-15T12:00:00`); date.setMonth(date.getMonth()+offset); return monthKey(date); }
function monthBounds(key) { const start = new Date(`${key}-01T12:00:00`); const end = new Date(start); end.setMonth(end.getMonth()+1); return { start: localDate(start), end: localDate(end) }; }
function makeDemoEntries() {
  const sample = [
    [0, 4, "Surebets", "Jornada de Champions", 6830, "Dos partidos, cuota combinada"], [0, 11, "Promociones", "Bono de bienvenida", 15000, "Liberación del bono"], [0, 16, "Ventas", "Auriculares vendidos", 8400, "Venta online"], [0, 22, "Surebets", "Liga española", 7250, ""], [0, 26, "Otros", "Cashback tarjeta", 1390, ""],
    [-1, 3, "Ventas", "Cámara compacta", 24500, ""], [-1, 9, "Surebets", "Premier League", 8970, ""], [-1, 14, "Promociones", "Promoción semanal", 12000, ""], [-1, 19, "Ventas", "Zapatillas", 18900, ""], [-1, 25, "Surebets", "Euroliga", 8900, ""],
    [-2, 5, "Surebets", "Jornada europea", 9850, ""], [-2, 12, "Promociones", "Bono de recarga", 17500, ""], [-2, 21, "Ventas", "Teclado mecánico", 22980, ""],
    [-3, 6, "Ventas", "Monitor vendido", 21000, ""], [-3, 15, "Surebets", "Liga italiana", 8400, ""], [-3, 24, "Promociones", "Oferta de temporada", 6600, ""],
    [-4, 2, "Surebets", "Partidos del fin de semana", 12180, ""], [-4, 11, "Ventas", "Reloj de segunda mano", 19800, ""], [-4, 20, "Promociones", "Reembolso promocional", 14000, ""],
    [-5, 7, "Ventas", "Mandos de consola", 15750, ""], [-5, 17, "Surebets", "Liga de baloncesto", 7250, ""], [-5, 26, "Promociones", "Bono de bienvenida", 1450, ""],
  ];
  return sample.map(([offset, day, source, title, amountCents, note], index) => ({ id: `demo-${index}`, date: `${offsetMonth(monthKey(new Date()), offset)}-${String(day).padStart(2, "0")}`, source, title, amountCents, note }));
}
function makeDemoSales() {
  const rows = [
    [0, 3, 20, "Vinted · Chaqueta vaquera", "sold", 4200, 8900, 8100, 800, "Destacado 3 días"],
    [0, 13, 0, "Vinted · Zapatillas vintage", "active", 2800, 6500, 0, 500, "En promoción"],
    [-1, 4, 18, "Vinted · Cámara compacta", "sold", 5600, 10900, 10200, 0, ""],
    [-1, 11, 0, "Vinted · Jersey de lana", "active", 1900, 5200, 0, 350, ""],
    [-2, 6, 23, "Vinted · Bolso de piel", "sold", 3400, 7900, 7500, 600, ""],
    [-3, 9, 0, "Vinted · Lote de videojuegos", "active", 2500, 6000, 0, 0, "Pendiente de envío"],
    [-4, 2, 14, "Vinted · Reloj analógico", "sold", 4800, 9900, 9200, 0, ""],
    [-5, 7, 21, "Vinted · Sudadera retro", "sold", 1500, 4800, 4500, 400, ""],
  ];
  return rows.map(([offset, purchaseDay, saleDay, title, status, purchaseCents, expectedCents, saleCents, promotionCents, note], index) => {
    const month = offsetMonth(monthKey(new Date()), offset);
    return { id: `demo-sale-${index}`, title, status, purchaseCents, expectedCents, saleCents, promotionCents, purchaseDate: `${month}-${String(purchaseDay).padStart(2, "0")}`, saleDate: saleDay ? `${month}-${String(saleDay).padStart(2, "0")}` : "", note };
  });
}
function daysBetween(start, end) { return Math.max(0, Math.round((new Date(`${end}T12:00:00`) - new Date(`${start}T12:00:00`)) / 86400000)); }
function saleProfit(item) { return (item.status === "sold" ? item.saleCents : item.expectedCents) - item.purchaseCents - item.promotionCents; }

function openSaleModal() {
  const form = $("sale-form");
  form.reset();
  form.elements.purchaseDate.value = localDate(new Date());
  form.elements.promotion.value = "0";
  hide("sale-form-error");
  syncSaleStatus();
  updateSalePreview();
  show("sale-modal");
}
function closeSaleModal() { hide("sale-modal"); }
function syncSaleStatus() {
  const sold = $("sale-status").value === "sold";
  $("sold-fields").classList.toggle("hidden", !sold);
  $("sale-form").elements.salePrice.required = sold;
  $("sale-form").elements.saleDate.required = sold;
  if (sold && !$("sale-form").elements.saleDate.value) $("sale-form").elements.saleDate.value = localDate(new Date());
}
function updateSalePreview() {
  const form = $("sale-form").elements;
  const status = form.status.value;
  const basis = Number(status === "sold" ? form.salePrice.value : form.expected.value) || 0;
  const profit = Math.round(basis * 100) - Math.round((Number(form.purchase.value) || 0) * 100) - Math.round((Number(form.promotion.value) || 0) * 100);
  const box = $("sale-profit-preview");
  box.classList.toggle("loss", profit < 0);
  box.querySelector("span").textContent = status === "sold" ? "BENEFICIO REAL" : "BENEFICIO POTENCIAL";
  box.querySelector("strong").textContent = `${profit < 0 ? "−" : "+"}${currency(Math.abs(profit))}`;
  box.querySelector("small").textContent = status === "sold" ? "venta real − compra − promoción" : "estimado de venta − compra − promoción";
}

function render() {
  const thisMonth = entries.filter((entry) => entry.date.startsWith(selectedMonth));
  const total = thisMonth.reduce((sum, entry) => sum + entry.amountCents, 0);
  const previousMonth = offsetMonth(selectedMonth, -1);
  const previousTotal = entries.filter((entry) => entry.date.startsWith(previousMonth)).reduce((sum, entry) => sum + entry.amountCents, 0);
  $("month-label").textContent = formatMonth(selectedMonth);
  $("total-value").textContent = currency(total);
  $("count-value").textContent = String(thisMonth.length);
  $("count-caption").textContent = thisMonth.length === 1 ? "movimiento este mes" : "movimientos este mes";
  $("average-value").textContent = currency(thisMonth.length ? Math.round(total / thisMonth.length) : 0);
  const chip = $("change-chip");
  chip.textContent = previousTotal ? `${total >= previousTotal ? "+" : ""}${Math.round((total - previousTotal) / previousTotal * 100)}%` : (total ? "NUEVO" : "—");
  chip.style.background = total >= previousTotal ? "var(--lime)" : "#ffb2a1";
  $("count-dots").innerHTML = Array.from({ length: Math.min(thisMonth.length, 14) }, () => "<i></i>").join("");
  renderChart(); renderSources(thisMonth, total); renderRows(thisMonth, total);
}

function renderChart() {
  const months = Array.from({ length: 6 }, (_, index) => offsetMonth(selectedMonth, index - 5));
  const totals = months.map((month) => entries.filter((entry) => entry.date.startsWith(month)).reduce((sum, entry) => sum + entry.amountCents, 0));
  const max = Math.max(...totals, 100);
  $("chart").innerHTML = months.map((month, i) => {
    const height = totals[i] ? Math.max(7, totals[i] / max * 100) : 3;
    const label = new Intl.DateTimeFormat("es-ES", { month: "short" }).format(new Date(`${month}-15T12:00:00`)).replace(".", "");
    return `<button type="button" class="bar-column ${month === selectedMonth ? "current" : ""}" data-month="${month}" aria-label="Ver ${escapeHtml(formatMonth(month))}: ${escapeHtml(currency(totals[i]))}"><div class="bar-track"><div class="bar ${month === selectedMonth ? "current" : ""}" style="height:${height}%"><span class="bar-value">${escapeHtml(currency(totals[i]))}</span></div></div><span class="bar-month">${escapeHtml(label)}</span></button>`;
  }).join("");
  document.querySelectorAll("[data-month]").forEach((bar) => bar.addEventListener("click", () => { selectedMonth = bar.dataset.month; void loadEntries().catch((error) => toast(error.message)); }));
  $("chart-total").textContent = currency(totals.reduce((sum, amount) => sum + amount, 0));
}

function renderSources(rows, total) {
  const amounts = Object.fromEntries(sources.map((source) => [source, rows.filter((entry) => entry.source === source).reduce((sum, entry) => sum + entry.amountCents, 0)]));
  const active = sources.filter((source) => amounts[source] > 0);
  $("source-list").innerHTML = active.map((source) => {
    const percent = total ? Math.round(amounts[source] / total * 100) : 0;
    return `<button type="button" class="source-row source-filter-row ${activeSource === source ? "source-selected" : ""}" data-source-filter="${escapeHtml(source)}" aria-pressed="${activeSource === source}"><span class="source-name"><i style="background:${colors[source]}"></i>${escapeHtml(source === "Ventas" ? "Ventas online" : source)}</span><span class="source-track"><span class="source-fill" style="display:block;width:${percent}%;background:${colors[source]}"></span></span><span class="source-amount">${escapeHtml(currency(amounts[source]))}</span></button>`;
  }).join("");
  document.querySelectorAll("[data-source-filter]").forEach((sourceButton) => sourceButton.addEventListener("click", () => { activeSource = activeSource === sourceButton.dataset.sourceFilter ? "Todos" : sourceButton.dataset.sourceFilter; render(); document.getElementById("movimientos").scrollIntoView({ behavior: "smooth", block: "start" }); }));
  if (active.length) { show("source-list"); hide("source-empty"); } else { hide("source-list"); show("source-empty"); }
}

function renderRows(rows, total) {
  const queryText = $("search").value.trim().toLocaleLowerCase("es-ES");
  const shown = rows.filter((entry) => (activeSource === "Todos" || entry.source === activeSource) && `${entry.title} ${entry.source} ${entry.note}`.toLocaleLowerCase("es-ES").includes(queryText));
  $("filter-pills").innerHTML = ["Todos", ...sources].map((source) => `<button type="button" class="filter-pill ${activeSource === source ? "selected" : ""}" data-quick-filter="${escapeHtml(source)}" aria-pressed="${activeSource === source}">${source === "Todos" ? "Todo" : escapeHtml(source)}</button>`).join("");
  document.querySelectorAll("[data-quick-filter]").forEach((button) => button.addEventListener("click", () => { activeSource = button.dataset.quickFilter; render(); }));
  $("records-subtitle").textContent = activeSource === "Todos" ? `Un vistazo a lo que has sumado en ${formatMonth(selectedMonth)}.` : `${activeSource} · ${formatMonth(selectedMonth)}`;
  $("entries-body").innerHTML = shown.map((entry) => `<tr><td>${escapeHtml(formatDate(entry.date))}</td><td><span class="origin-tag"><i style="background:${colors[entry.source] || colors.Otros}"></i>${escapeHtml(entry.source)}</span></td><td class="concept">${escapeHtml(entry.title)}</td><td>${escapeHtml(entry.note || "—")}</td><td class="amount-cell">+${escapeHtml(currency(entry.amountCents))}</td><td><button class="delete-row" data-delete="${escapeHtml(entry.id)}" title="Borrar movimiento" aria-label="Borrar ${escapeHtml(entry.title)}">×</button></td></tr>`).join("");
  $("entry-count").textContent = `${shown.length} ${shown.length === 1 ? "movimiento" : "movimientos"}`;
  $("table-total").textContent = currency(shown.reduce((sum, entry) => sum + entry.amountCents, 0));
  if (!rows.length) show("empty-state"); else hide("empty-state");
  if (rows.length && !shown.length) $("entries-body").innerHTML = `<tr><td colspan="6" style="text-align:center;padding:30px;color:#9c97a5">No hay coincidencias con esa búsqueda.</td></tr>`;
  document.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => void removeEntry(button.dataset.delete)));
}

async function loadEntries() {
  if (!currentUser) return;
  if (demoMode) { demoEntries ??= makeDemoEntries(); entries = demoEntries; render(); return; }
  const { start } = monthBounds(offsetMonth(selectedMonth, -5));
  const { end } = monthBounds(selectedMonth);
  const q = query(collection(db, "users", currentUser.uid, "earnings"), where("date", ">=", start), where("date", "<", end), orderBy("date", "desc"));
  const snapshot = await getDocs(q);
  entries = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  render();
}

async function removeEntry(id) {
  if (!window.confirm("¿Borrar este movimiento?")) return;
  if (demoMode) { demoEntries = entries.filter((entry) => entry.id !== id); entries = demoEntries; render(); toast("Quitado de esta vista previa; no se ha guardado."); return; }
  try { await deleteDoc(doc(db, "users", currentUser.uid, "earnings", id)); await loadEntries(); toast("Movimiento borrado."); }
  catch (error) { console.error(error); toast("No se pudo borrar. Revisa las reglas de Firestore."); }
}

async function loadSales() {
  if (!currentUser) return;
  if (demoMode) { demoSales ??= makeDemoSales(); salesItems = demoSales; renderSales(); return; }
  const q = query(collection(db, "users", currentUser.uid, "sales"), orderBy("purchaseDate", "desc"));
  const snapshot = await getDocs(q);
  salesItems = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderSales();
}

function renderSales() {
  const sold = salesItems.filter((item) => item.status === "sold");
  const available = salesItems.filter((item) => item.status === "active");
  const stockCost = available.reduce((sum, item) => sum + item.purchaseCents + item.promotionCents, 0);
  const realized = sold.reduce((sum, item) => sum + saleProfit(item), 0);
  const potential = available.reduce((sum, item) => sum + saleProfit(item), 0);
  const averageDays = sold.length ? Math.round(sold.reduce((sum, item) => sum + daysBetween(item.purchaseDate, item.saleDate), 0) / sold.length) : null;
  $("sales-capital").textContent = currency(stockCost);
  $("sales-realized").textContent = currency(realized);
  $("sales-realized").className = `sales-result ${realized < 0 ? "loss" : ""}`;
  $("sales-potential").textContent = currency(potential);
  $("sales-potential").className = `sales-result ${potential < 0 ? "loss" : ""}`;
  $("sales-days").textContent = averageDays === null ? "—" : `${averageDays} días`;
  const search = $("sales-search").value.trim().toLocaleLowerCase("es-ES");
  const filters = [["all", "Todos", salesItems.length], ["active", "En venta", available.length], ["sold", "Vendidos", sold.length]];
  $("sales-filters").innerHTML = filters.map(([key, label, count]) => `<button type="button" class="filter-pill ${activeSalesFilter === key ? "selected" : ""}" data-sale-filter="${key}" aria-pressed="${activeSalesFilter === key}">${label}<span>${count}</span></button>`).join("");
  document.querySelectorAll("[data-sale-filter]").forEach((button) => button.addEventListener("click", () => { activeSalesFilter = button.dataset.saleFilter; renderSales(); }));
  const shown = salesItems.filter((item) => (activeSalesFilter === "all" || item.status === activeSalesFilter) && `${item.title} ${item.note}`.toLocaleLowerCase("es-ES").includes(search));
  $("sales-caption").textContent = activeSalesFilter === "all" ? "Sigue cada compra desde que la publicas hasta que la vendes." : `${shown.length} ${activeSalesFilter === "active" ? "artículos en venta" : "artículos vendidos"}.`;
  $("sales-body").innerHTML = shown.map((item) => {
    const profit = saleProfit(item);
    const days = item.status === "sold" ? daysBetween(item.purchaseDate, item.saleDate) : daysBetween(item.purchaseDate, localDate(new Date()));
    const dates = `Compra ${formatDate(item.purchaseDate)}${item.status === "sold" ? ` · Venta ${formatDate(item.saleDate)}` : " · Aún en venta"}`;
    return `<tr><td class="sale-product"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(dates)}</small>${item.note ? `<small>${escapeHtml(item.note)}</small>` : ""}</td><td><span class="sale-status ${item.status}">${item.status === "sold" ? "Vendido" : "En venta"}</span></td><td>${escapeHtml(currency(item.purchaseCents))}</td><td>${escapeHtml(currency(item.expectedCents))}</td><td>${item.status === "sold" ? escapeHtml(currency(item.saleCents)) : "—"}</td><td>${escapeHtml(currency(item.promotionCents))}</td><td class="sale-profit ${profit < 0 ? "loss" : ""}">${profit >= 0 ? "+" : "−"}${escapeHtml(currency(Math.abs(profit)))}</td><td>${days} d</td><td><button class="delete-row" data-sale-delete="${escapeHtml(item.id)}" title="Borrar artículo" aria-label="Borrar ${escapeHtml(item.title)}">×</button></td></tr>`;
  }).join("");
  $("sales-count").textContent = `${shown.length} ${shown.length === 1 ? "artículo" : "artículos"}`;
  $("sales-open-count").textContent = String(available.length);
  if (!shown.length) { show("sales-empty"); $("sales-empty").querySelector("b").textContent = salesItems.length ? "No hay artículos con este filtro." : "Tu primer artículo, bien medido."; }
  else hide("sales-empty");
  document.querySelectorAll("[data-sale-delete]").forEach((button) => button.addEventListener("click", () => void removeSale(button.dataset.saleDelete)));
}

async function removeSale(id) {
  if (!window.confirm("¿Borrar este artículo del inventario?")) return;
  if (demoMode) { demoSales = salesItems.filter((item) => item.id !== id); salesItems = demoSales; renderSales(); toast("Quitado de la vista previa; no se ha guardado."); return; }
  try { await deleteDoc(doc(db, "users", currentUser.uid, "sales", id)); await loadSales(); toast("Artículo borrado."); }
  catch (error) { console.error(error); toast("No se pudo borrar el artículo."); }
}

function setView(view) {
  const sales = view === "sales";
  $("overview-view").classList.toggle("hidden", sales);
  $("sales-view").classList.toggle("hidden", !sales);
  $("nav-overview").classList.toggle("active", !sales);
  $("nav-sales").classList.toggle("active", sales);
  $("nav-movements").classList.remove("active");
  document.querySelector(".breadcrumb b").textContent = sales ? "Ventas Vinted" : "Resumen";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setUser(user) {
  currentUser = user;
  hide("loading");
  if (!user) { show("sign-in"); hide("app"); return; }
  hide("sign-in"); show("app");
  $("user-name").textContent = demoMode ? "Vista de ejemplo" : user.displayName || user.email || "Mi cuenta";
  $("avatar").textContent = demoMode ? "V" : (user.displayName || user.email || "R").trim().charAt(0).toUpperCase();
  void loadEntries().catch((error) => { console.error(error); toast("No se pudieron cargar los datos. Revisa la configuración de Firestore."); });
  void loadSales().catch((error) => { console.error(error); toast("No se pudo cargar el inventario de ventas."); });
}

$("sale-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const form = new FormData(event.currentTarget);
  const title = String(form.get("title")).trim();
  const status = String(form.get("status"));
  const purchaseDate = String(form.get("purchaseDate"));
  const saleDate = status === "sold" ? String(form.get("saleDate")) : "";
  const purchase = Number(form.get("purchase"));
  const expected = Number(form.get("expected"));
  const salePrice = status === "sold" ? Number(form.get("salePrice")) : 0;
  const promotion = Number(form.get("promotion") || 0);
  if (!title || !purchaseDate || !["active", "sold"].includes(status) || !Number.isFinite(purchase) || purchase <= 0 || !Number.isFinite(expected) || expected <= 0 || !Number.isFinite(promotion) || promotion < 0 || (status === "sold" && (!Number.isFinite(salePrice) || salePrice <= 0 || !saleDate))) return;
  if (status === "sold" && saleDate < purchaseDate) {
    $("sale-form-error").textContent = "La fecha de venta debe ser igual o posterior a la compra.";
    show("sale-form-error");
    return;
  }
  const item = {
    title: title.slice(0, 100), status,
    purchaseCents: Math.round(purchase * 100), expectedCents: Math.round(expected * 100),
    saleCents: Math.round(salePrice * 100), promotionCents: Math.round(promotion * 100),
    purchaseDate, saleDate, note: String(form.get("note") || "").trim().slice(0, 300),
  };
  busy = true;
  $("sale-save").disabled = true;
  $("sale-save").textContent = "Guardando…";
  try {
    if (demoMode) {
      demoSales ??= makeDemoSales();
      demoSales.unshift({ ...item, id: `demo-sale-added-${Date.now()}` });
      salesItems = demoSales;
      closeSaleModal();
      event.currentTarget.reset();
      renderSales();
      toast("Añadido a la vista previa; no se ha guardado.");
      return;
    }
    await addDoc(collection(db, "users", currentUser.uid, "sales"), { ...item, createdAt: serverTimestamp() });
    closeSaleModal();
    event.currentTarget.reset();
    await loadSales();
    toast("Artículo añadido al inventario.");
  } catch (error) {
    console.error(error);
    $("sale-form-error").textContent = "No se pudo guardar. Comprueba la conexión y las reglas de Firestore.";
    show("sale-form-error");
  } finally {
    busy = false;
    $("sale-save").disabled = false;
    $("sale-save").innerHTML = 'Guardar artículo <span>✳</span>';
  }
});

$("nav-overview").addEventListener("click", (event) => { event.preventDefault(); setView("overview"); });
$("nav-sales").addEventListener("click", () => { setView("sales"); });
$("nav-movements").addEventListener("click", (event) => { event.preventDefault(); setView("overview"); $("nav-overview").classList.remove("active"); $("nav-movements").classList.add("active"); window.setTimeout(() => $("movimientos").scrollIntoView({ behavior: "smooth", block: "start" }), 80); });
$("sale-add").addEventListener("click", openSaleModal);
$("sales-empty-add").addEventListener("click", openSaleModal);
$("sale-close").addEventListener("click", closeSaleModal);
$("sale-cancel").addEventListener("click", closeSaleModal);
$("sale-close-bg").addEventListener("click", closeSaleModal);
$("sales-search").addEventListener("input", () => renderSales());
$("sale-status").addEventListener("change", () => { syncSaleStatus(); updateSalePreview(); });
$("sale-form").querySelectorAll("input").forEach((input) => input.addEventListener("input", updateSalePreview));

$("month-prev").addEventListener("click", () => { selectedMonth = offsetMonth(selectedMonth, -1); void loadEntries().catch((e) => toast(e.message)); });
$("month-next").addEventListener("click", () => { selectedMonth = offsetMonth(selectedMonth, 1); void loadEntries().catch((e) => toast(e.message)); });
$("search").addEventListener("input", () => render());
$("export").addEventListener("click", () => {
  const rows = entries.filter((entry) => entry.date.startsWith(selectedMonth));
  if (!rows.length) return toast("No hay movimientos para exportar.");
  const content = "\uFEFF" + [["Fecha", "Origen", "Concepto", "Ganancia (€)", "Nota"], ...rows.map((item) => [item.date, item.source, item.title, (item.amountCents / 100).toFixed(2).replace(".", ","), item.note || ""])].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = `racha-${selectedMonth}.csv`; link.click(); URL.revokeObjectURL(url);
});

function openModal() { $("entry-form").elements.date.value = new Date().toLocaleDateString("en-CA"); hide("form-error"); show("modal"); }
function closeModal() { hide("modal"); }
$("add-open").addEventListener("click", openModal); $("empty-add").addEventListener("click", openModal);
$("floating-add").addEventListener("click", openModal);
$("modal-close").addEventListener("click", closeModal); $("cancel-entry").addEventListener("click", closeModal); $("modal-close-bg").addEventListener("click", closeModal);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeModal(); });
$("entry-form").addEventListener("submit", async (event) => {
  event.preventDefault(); if (busy) return;
  const form = new FormData(event.currentTarget); const amount = Number(form.get("amount"));
  const date = String(form.get("date")); const source = String(form.get("source")); const title = String(form.get("title")).trim(); const note = String(form.get("note")).trim();
  if (!sources.includes(source) || !Number.isFinite(amount) || amount <= 0 || !title) return;
  busy = true; $("save-entry").disabled = true; $("save-entry").textContent = "Guardando…";
  try {
    if (demoMode) {
      demoEntries ??= makeDemoEntries();
      demoEntries.push({ id: `demo-added-${Date.now()}`, date, source, title, amountCents: Math.round(amount * 100), note: note.slice(0, 300) });
      closeModal(); event.currentTarget.reset(); selectedMonth = date.slice(0, 7); await loadEntries(); toast("Solo en esta vista previa; no se ha guardado."); return;
    }
    await addDoc(collection(db, "users", currentUser.uid, "earnings"), { date, source, title, amountCents: Math.round(amount * 100), note: note.slice(0, 300), createdAt: serverTimestamp() });
    closeModal(); event.currentTarget.reset(); selectedMonth = date.slice(0, 7); await loadEntries(); toast("Ganancia anotada. ¡Que siga la racha!");
  } catch (error) { console.error(error); $("form-error").textContent = "No se pudo guardar. Comprueba la conexión y las reglas de Firestore."; show("form-error"); }
  finally { busy = false; $("save-entry").disabled = false; $("save-entry").innerHTML = 'Guardar ganancia <span>✳</span>'; }
});

$("google-login").addEventListener("click", async () => {
  hide("login-error"); if (!configured) return showLoginError("Falta conectar Firebase. Añade los datos de tu app en firebase-config.js para activar el acceso.");
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (error) { console.error(error); showLoginError(error.code === "auth/unauthorized-domain" ? "Añade este dominio a los dominios autorizados de Firebase Authentication." : "No se pudo iniciar sesión. Revisa que Google esté activado en Firebase."); }
});
$("logout").addEventListener("click", async () => { try { await signOut(auth); } catch (error) { console.error(error); toast("No se pudo cerrar la sesión."); } });

if (demoMode) {
  show("demo-banner");
  setUser({ uid: "demo", displayName: "Vista de ejemplo", email: "" });
} else if (!configured) {
  hide("loading"); show("sign-in"); showLoginError("La página está lista, pero falta la configuración de Firebase para habilitar Google y guardar tus datos.");
} else {
  const app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, (user) => setUser(user), (error) => { console.error(error); hide("loading"); show("sign-in"); showLoginError("No se pudo conectar con el servicio de acceso."); });
}

