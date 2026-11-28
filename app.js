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
let auth, db, currentUser, selectedMonth = monthKey(new Date()), entries = [], busy = false;

function show(id) { $(id).classList.remove("hidden"); }
function hide(id) { $(id).classList.add("hidden"); }
function toast(message) { $("toast").textContent = message; show("toast"); window.setTimeout(() => hide("toast"), 2800); }
function showLoginError(message) { $("login-error").textContent = message; show("login-error"); }
function localDate(date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
function offsetMonth(key, offset) { const date = new Date(`${key}-15T12:00:00`); date.setMonth(date.getMonth()+offset); return monthKey(date); }
function monthBounds(key) { const start = new Date(`${key}-01T12:00:00`); const end = new Date(start); end.setMonth(end.getMonth()+1); return { start: localDate(start), end: localDate(end) }; }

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
    return `<div class="bar-column ${month === selectedMonth ? "current" : ""}"><div class="bar-track"><div class="bar ${month === selectedMonth ? "current" : ""}" style="height:${height}%"><span class="bar-value">${escapeHtml(currency(totals[i]))}</span></div></div><span class="bar-month">${escapeHtml(label)}</span></div>`;
  }).join("");
  $("chart-total").textContent = currency(totals.reduce((sum, amount) => sum + amount, 0));
}

function renderSources(rows, total) {
  const amounts = Object.fromEntries(sources.map((source) => [source, rows.filter((entry) => entry.source === source).reduce((sum, entry) => sum + entry.amountCents, 0)]));
  const active = sources.filter((source) => amounts[source] > 0);
  $("source-list").innerHTML = active.map((source) => {
    const percent = total ? Math.round(amounts[source] / total * 100) : 0;
    return `<div class="source-row"><span class="source-name"><i style="background:${colors[source]}"></i>${escapeHtml(source === "Ventas" ? "Ventas online" : source)}</span><span class="source-track"><span class="source-fill" style="display:block;width:${percent}%;background:${colors[source]}"></span></span><span class="source-amount">${escapeHtml(currency(amounts[source]))}</span></div>`;
  }).join("");
  if (active.length) { show("source-list"); hide("source-empty"); } else { hide("source-list"); show("source-empty"); }
}

function renderRows(rows, total) {
  const queryText = $("search").value.trim().toLocaleLowerCase("es-ES");
  const shown = rows.filter((entry) => `${entry.title} ${entry.source} ${entry.note}`.toLocaleLowerCase("es-ES").includes(queryText));
  $("records-subtitle").textContent = `Un vistazo a lo que has sumado en ${formatMonth(selectedMonth)}.`;
  $("entries-body").innerHTML = shown.map((entry) => `<tr><td>${escapeHtml(formatDate(entry.date))}</td><td><span class="origin-tag"><i style="background:${colors[entry.source] || colors.Otros}"></i>${escapeHtml(entry.source)}</span></td><td class="concept">${escapeHtml(entry.title)}</td><td>${escapeHtml(entry.note || "—")}</td><td class="amount-cell">+${escapeHtml(currency(entry.amountCents))}</td><td><button class="delete-row" data-delete="${escapeHtml(entry.id)}" title="Borrar movimiento" aria-label="Borrar ${escapeHtml(entry.title)}">×</button></td></tr>`).join("");
  $("entry-count").textContent = `${shown.length} ${shown.length === 1 ? "movimiento" : "movimientos"}`;
  $("table-total").textContent = currency(total);
  if (!rows.length) show("empty-state"); else hide("empty-state");
  if (rows.length && !shown.length) $("entries-body").innerHTML = `<tr><td colspan="6" style="text-align:center;padding:30px;color:#9c97a5">No hay coincidencias con esa búsqueda.</td></tr>`;
  document.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => void removeEntry(button.dataset.delete)));
}

async function loadEntries() {
  if (!currentUser) return;
  const { start } = monthBounds(offsetMonth(selectedMonth, -5));
  const { end } = monthBounds(selectedMonth);
  const q = query(collection(db, "users", currentUser.uid, "earnings"), where("date", ">=", start), where("date", "<", end), orderBy("date", "desc"));
  const snapshot = await getDocs(q);
  entries = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  render();
}

async function removeEntry(id) {
  if (!window.confirm("¿Borrar este movimiento?")) return;
  try { await deleteDoc(doc(db, "users", currentUser.uid, "earnings", id)); await loadEntries(); toast("Movimiento borrado."); }
  catch (error) { console.error(error); toast("No se pudo borrar. Revisa las reglas de Firestore."); }
}

function setUser(user) {
  currentUser = user;
  hide("loading");
  if (!user) { show("sign-in"); hide("app"); return; }
  hide("sign-in"); show("app");
  $("user-name").textContent = user.displayName || user.email || "Mi cuenta";
  $("avatar").textContent = (user.displayName || user.email || "R").trim().charAt(0).toUpperCase();
  void loadEntries().catch((error) => { console.error(error); toast("No se pudieron cargar los datos. Revisa la configuración de Firestore."); });
}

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
$("modal-close").addEventListener("click", closeModal); $("cancel-entry").addEventListener("click", closeModal); $("modal-close-bg").addEventListener("click", closeModal);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeModal(); });
$("entry-form").addEventListener("submit", async (event) => {
  event.preventDefault(); if (busy) return;
  const form = new FormData(event.currentTarget); const amount = Number(form.get("amount"));
  const date = String(form.get("date")); const source = String(form.get("source")); const title = String(form.get("title")).trim(); const note = String(form.get("note")).trim();
  if (!sources.includes(source) || !Number.isFinite(amount) || amount <= 0 || !title) return;
  busy = true; $("save-entry").disabled = true; $("save-entry").textContent = "Guardando…";
  try {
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

if (!configured) {
  hide("loading"); show("sign-in"); showLoginError("La página está lista, pero falta la configuración de Firebase para habilitar Google y guardar tus datos.");
} else {
  const app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, (user) => setUser(user), (error) => { console.error(error); hide("loading"); show("sign-in"); showLoginError("No se pudo conectar con el servicio de acceso."); });
}

