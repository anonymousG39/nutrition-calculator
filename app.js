const STORAGE_KEY = "nutrition-calculator-items-v1";
const $ = (id) => document.getElementById(id);
let items = loadItems();

function loadItems() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
function saveItems() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
  catch { alert("端末に保存できませんでした。ブラウザの設定を確認してください。"); }
}
function number(id) {
  const value = $(id).value.trim();
  return value === "" ? 0 : Number(value);
}
function cleanNumber(n) { return Math.round((n + Number.EPSILON) * 10) / 10; }

function addItem() {
  const name = $("foodName").value.trim() || `食材 ${items.length + 1}`;
  const values = [number("carbs"), number("protein"), number("fat")];
  if (values.some(v => !Number.isFinite(v) || v < 0)) {
    alert("栄養素は0以上の数値で入力してください。"); return;
  }
  if (values.every(v => v === 0)) {
    alert("炭水化物・タンパク質・脂質のいずれかを入力してください。"); return;
  }
  items.push({ id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())), name, values });
  saveItems();
  ["foodName","carbs","protein","fat"].forEach(id => $(id).value = "");
  render();
}
function deleteItem(id) {
  items = items.filter(item => item.id !== id);
  saveItems(); render();
}
function clearItems() {
  if (!items.length) return;
  if (!confirm("登録した食材をすべて削除しますか？")) return;
  items = []; saveItems(); render();
}
function render() {
  const totals = [0,0,0];
  items.forEach(item => item.values.forEach((v,i) => totals[i] += Number(v) || 0));
  totals.forEach((v,i) => totals[i] = cleanNumber(v));
  const kcal = totals[0] * 4 + totals[1] * 4 + totals[2] * 9;
  $("kcal").textContent = cleanNumber(kcal).toLocaleString("ja-JP");
  $("totalCarbs").textContent = `${totals[0].toFixed(1)} g`;
  $("totalProtein").textContent = `${totals[1].toFixed(1)} g`;
  $("totalFat").textContent = `${totals[2].toFixed(1)} g`;
  $("carbKcal").textContent = `${cleanNumber(totals[0]*4)} kcal`;
  $("proteinKcal").textContent = `${cleanNumber(totals[1]*4)} kcal`;
  $("fatKcal").textContent = `${cleanNumber(totals[2]*9)} kcal`;
  $("count").textContent = `${items.length}件`;
  const list = $("foodList");
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty"; empty.textContent = "まだ食材がありません";
    list.append(empty); return;
  }
  items.forEach(item => {
    const card = document.createElement("article"); card.className = "food";
    const top = document.createElement("div"); top.className = "food-top";
    const name = document.createElement("span"); name.className = "food-name"; name.textContent = item.name;
    const del = document.createElement("button"); del.className = "delete"; del.textContent = "削除";
    del.addEventListener("click", () => deleteItem(item.id));
    top.append(name,del);
    const vals = document.createElement("div"); vals.className = "food-values";
    ["炭水化物","タンパク質","脂質"].forEach((label,i) => {
      const cell = document.createElement("div");
      cell.append(document.createTextNode(label));
      const b = document.createElement("b"); b.textContent = `${Number(item.values[i]).toFixed(1)}g`;
      cell.append(b); vals.append(cell);
    });
    card.append(top,vals); list.append(card);
  });
}
$("addButton").addEventListener("click", addItem);
$("clearButton").addEventListener("click", clearItems);
["foodName","carbs","protein","fat"].forEach(id => $(id).addEventListener("keydown", e => {
  if (e.key === "Enter") addItem();
}));
render();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.error));
}
