const DB_KEY = "nutrition-calculator-food-db-v2";
const MEAL_KEY = "nutrition-calculator-items-v1";
const $ = id => document.getElementById(id);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const clean = n => Math.round((Number(n) + Number.EPSILON) * 10) / 10;
const read = (key, fallback=[]) => { try { const v=JSON.parse(localStorage.getItem(key) || "null"); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };
let foods = read(DB_KEY).map(f => ({...f, unit:f.unit || "g", values:Array.isArray(f.values)?f.values.map(v=>Number(v)||0):[0,0,0]}));
let meals = read(MEAL_KEY).map(x => ({
  id:x.id || uid(), foodId:x.foodId || null, name:x.name || "食材",
  amount:x.amount ?? null, unit:x.unit || "g", price:x.price ?? null,
  values:Array.isArray(x.values) ? x.values.map(v=>Number(v)||0) : [0,0,0]
}));
function persist() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(foods)); localStorage.setItem(MEAL_KEY, JSON.stringify(meals)); }
  catch { alert("端末に保存できませんでした。ブラウザの設定や空き容量を確認してください。"); }
}
function val(id) { const v=$(id).value.trim(); return v === "" ? NaN : Number(v); }
function nutrientVal(id) { const v=$(id).value.trim(); return v === "" ? 0 : Number(v); }
function saveFood() {
  const name=$("dbName").value.trim(), amount=val("dbAmount"), unit=$("dbUnit").value.trim(), price=val("dbPrice");
  const values=["dbCarbs","dbProtein","dbFat"].map(nutrientVal);
  if (!name) return alert("食品名を入力してください。");
  if (!Number.isFinite(amount) || amount <= 0) return alert("基準量は0より大きい数値にしてください。");
  if (!unit) return alert("単位を入力してください（g、ml、個、枚など）。");
  if (!Number.isFinite(price) || price < 0) return alert("価格は0以上で入力してください。");
  if (values.some(v => !Number.isFinite(v) || v < 0)) return alert("栄養素は0以上の数値で入力してください。");
  foods.push({id:uid(),name,amount,unit,price,values}); persist();
  ["dbName","dbAmount","dbUnit","dbPrice","dbCarbs","dbProtein","dbFat"].forEach(id => $(id).value=""); render();
}
function removeFood(id) {
  if (!confirm("この食品をデータベースから削除しますか？食事に追加済みの記録は残ります。")) return;
  foods=foods.filter(f=>f.id!==id); persist(); render();
}
function editFood(id) {
  const f=foods.find(x=>x.id===id); if(!f) return;
  const name=prompt("食品名",f.name); if(name===null) return;
  const amount=prompt("基準量",f.amount); if(amount===null) return;
  const unit=prompt("単位（g、ml、個、枚など）",f.unit||"g"); if(unit===null) return;
  const price=prompt("価格 (円)",f.price); if(price===null) return;
  const c=prompt("炭水化物 (g)",f.values[0]); if(c===null) return;
  const protein=prompt("タンパク質 (g)",f.values[1]); if(protein===null) return;
  const fat=prompt("脂質 (g)",f.values[2]); if(fat===null) return;
  const nums=[Number(amount),Number(price),Number(c),Number(protein),Number(fat)];
  if(!name.trim() || !unit.trim() || nums.some(n=>!Number.isFinite(n)||n<0) || nums[0]===0) return alert("入力内容を確認してください。");
  f.name=name.trim(); f.amount=nums[0]; f.unit=unit.trim(); f.price=nums[1]; f.values=nums.slice(2); persist(); render();
}
function addToMeal(id) {
  const f=foods.find(x=>x.id===id); if(!f) return;
  const amount=Number($("amount-"+id).value);
  if(!Number.isFinite(amount)||amount<=0) return alert("追加量は0より大きい数値にしてください。");
  const ratio=amount/f.amount;
  meals.push({id:uid(),foodId:f.id,name:f.name,amount,unit:f.unit||"g",price:clean(f.price*ratio),values:f.values.map(v=>clean(v*ratio))});
  persist(); render(); showPage("calculatorPage");
}
function removeMeal(id) { meals=meals.filter(m=>m.id!==id); persist(); render(); }
function clearMeal() {
  if(!meals.length) return;
  if(!confirm("今回の食事の記録をすべて削除しますか？食品データベースは残ります。")) return;
  meals=[]; persist(); render();
}
function makeButton(text,cls,handler) { const b=document.createElement("button"); b.textContent=text; b.className=cls; b.addEventListener("click",handler); return b; }
function renderDatabase() {
  $("dbCount").textContent=foods.length+"件"; $("dbListCount").textContent=foods.length+"件";
  const list=$("databaseList"); list.replaceChildren();
  const q=$("searchFood").value.trim().toLowerCase();
  const found=foods.filter(f=>f.name.toLowerCase().includes(q));
  if(!found.length) { const p=document.createElement("p"); p.className="empty"; p.textContent=foods.length?"該当する食品がありません":"食品がまだ登録されていません"; list.append(p); return; }
  found.forEach(f=>{
    const card=document.createElement("article"); card.className="food";
    const top=document.createElement("div"); top.className="food-top";
    const name=document.createElement("span"); name.className="food-name"; name.textContent=f.name;
    const actions=document.createElement("div"); actions.className="actions"; actions.append(makeButton("編集","tiny",()=>editFood(f.id)),makeButton("削除","delete",()=>removeFood(f.id)));
    top.append(name,actions);
    const unit=f.unit||"g";
    const meta=document.createElement("p"); meta.className="food-meta"; meta.textContent=`基準量 ${f.amount}${unit} ・ ${f.price}円`;
    const vals=document.createElement("div"); vals.className="food-values";
    ["炭水化物","タンパク質","脂質"].forEach((label,i)=>{ const cell=document.createElement("div"); cell.append(document.createTextNode(label)); const b=document.createElement("b"); b.textContent=Number(f.values[i]||0).toFixed(1)+"g"; cell.append(b); vals.append(cell); });
    const addrow=document.createElement("div"); addrow.className="add-row";
    const lab=document.createElement("label"); lab.textContent=`追加量 (${unit})`;
    const input=document.createElement("input"); input.type="number"; input.min="0.001"; input.step="any"; input.inputMode="decimal"; input.value=f.amount; input.id="amount-"+f.id; lab.append(input);
    addrow.append(lab,makeButton("食事に追加","add-small",()=>addToMeal(f.id)));
    card.append(top,meta,vals,addrow); list.append(card);
  });
}
function renderMeals() {
  $("mealCount").textContent=meals.length+"件"; const list=$("mealList"); list.replaceChildren();
  if(!meals.length) { const p=document.createElement("p"); p.className="empty"; p.textContent="食品データベースから追加してください"; list.append(p); }
  meals.forEach(m=>{
    const card=document.createElement("article"); card.className="food"; const top=document.createElement("div"); top.className="food-top";
    const name=document.createElement("span"); name.className="food-name"; name.textContent=m.name; top.append(name,makeButton("削除","delete",()=>removeMeal(m.id)));
    const meta=document.createElement("p"); meta.className="food-meta"; meta.textContent=`${m.amount===null?"旧記録":m.amount+(m.unit||"g")} ・ ${m.price===null?"価格未登録":clean(m.price)+"円"}`;
    const vals=document.createElement("div"); vals.className="food-values";
    ["炭水化物","タンパク質","脂質"].forEach((label,i)=>{ const cell=document.createElement("div"); cell.append(document.createTextNode(label)); const b=document.createElement("b"); b.textContent=Number(m.values[i]||0).toFixed(1)+"g"; cell.append(b); vals.append(cell); });
    card.append(top,meta,vals); list.append(card);
  });
}
function renderSummary() {
  const totals=[0,0,0]; let price=0; let hasPrice=false;
  meals.forEach(m=>{ m.values.forEach((v,i)=>totals[i]+=Number(v)||0); if(m.price!==null&&Number.isFinite(Number(m.price))){price+=Number(m.price);hasPrice=true;} });
  totals.forEach((v,i)=>totals[i]=clean(v)); const kcal=totals[0]*4+totals[1]*4+totals[2]*9;
  $("kcal").textContent=clean(kcal).toLocaleString("ja-JP");
  $("totalCarbs").textContent=totals[0].toFixed(1)+" g"; $("totalProtein").textContent=totals[1].toFixed(1)+" g"; $("totalFat").textContent=totals[2].toFixed(1)+" g";
  $("carbKcal").textContent=clean(totals[0]*4)+" kcal"; $("proteinKcal").textContent=clean(totals[1]*4)+" kcal"; $("fatKcal").textContent=clean(totals[2]*9)+" kcal";
  $("totalPrice").textContent=hasPrice?Math.round(price).toLocaleString("ja-JP")+"円":"—";
}
function showPage(id) {
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===id));
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.page===id));
  window.scrollTo({top:0,behavior:"instant"});
}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
function render(){renderDatabase();renderMeals();renderSummary();}
$("saveFoodButton").addEventListener("click",saveFood); $("clearButton").addEventListener("click",clearMeal); $("searchFood").addEventListener("input",renderDatabase);
render();
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.error));
