const DB_KEY = "nutrition-calculator-food-db-v2";
const MEAL_KEY = "nutrition-calculator-items-v1";
const HISTORY_KEY = "nutrition-calculator-daily-history-v1";
const BACKUP_KEY = "nutrition-calculator-auto-backup-v1";
const $ = id => document.getElementById(id);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const clean = n => Math.round((Number(n) + Number.EPSILON) * 10) / 10;
const read = (key, fallback=[]) => { try { const v=JSON.parse(localStorage.getItem(key) || "null"); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };
let savedBackup = null;
try { savedBackup = JSON.parse(localStorage.getItem(BACKUP_KEY) || "null"); } catch {}
const readSafe = (key, backupField) => {
  try {
    const raw=localStorage.getItem(key);
    if(raw!==null){const value=JSON.parse(raw);if(Array.isArray(value))return value;}
  } catch {}
  return Array.isArray(savedBackup?.[backupField]) ? savedBackup[backupField] : [];
};
let history = readSafe(HISTORY_KEY,"history");
let foods = readSafe(DB_KEY,"foods").map(f => ({...f, unit:f.unit || "g", values:Array.isArray(f.values)?f.values.map(v=>Number(v)||0):[0,0,0]}));
let selectedFoodIds = new Set();
let meals = readSafe(MEAL_KEY,"meals").map(x => ({
  id:x.id || uid(), foodId:x.foodId || null, name:x.name || "食材",
  amount:x.amount ?? null, amountText:x.amountText || "", unit:x.unit || "g", price:x.price ?? null,
  values:Array.isArray(x.values) ? x.values.map(v=>Number(v)||0) : [0,0,0]
}));
function persist() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(foods));
    localStorage.setItem(MEAL_KEY, JSON.stringify(meals));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify({version:1,savedAt:new Date().toISOString(),foods,meals,history})); } catch {}
  } catch { alert("端末に保存できませんでした。ブラウザの設定や空き容量を確認してください。"); }
}
function exportBackup() {
  const data={app:"nutrition-calculator",version:1,exportedAt:new Date().toISOString(),foods,meals,history};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`nutrition-calculator-backup-${todayLocal()}.json`;document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
}
function importBackup(file) {
  const reader=new FileReader();
  reader.onload=()=>{
    try {
      const data=JSON.parse(reader.result);
      if(data.app!=="nutrition-calculator"||!Array.isArray(data.foods)||!Array.isArray(data.meals)||!Array.isArray(data.history)) throw new Error("形式が違います");
      if(!confirm(`バックアップの内容で現在のデータを置き換えます。\n食品 ${data.foods.length}件・食事記録 ${data.history.length}日分\n続行しますか？`)) return;
      foods=data.foods;meals=data.meals;history=data.history;persist();render();renderHistory();
      alert("バックアップを復元しました。");
    } catch { alert("バックアップファイルを読み込めませんでした。正しいJSONファイルか確認してください。"); }
  };
  reader.readAsText(file);
}
function setupBackupControls() {
  const list=$("databaseList");if(!list||$("backupControls"))return;
  const panel=document.createElement("section");panel.id="backupControls";panel.className="backup-controls";
  const heading=document.createElement("strong");heading.textContent="データのバックアップ";
  const note=document.createElement("p");note.className="food-meta";note.textContent="アプリ更新時は通常データは残ります。念のため、定期的にバックアップを端末へ保存できます。";
  const actions=document.createElement("div");actions.className="backup-actions";
  actions.append(makeButton("バックアップを保存","tiny",exportBackup));
  const fileInput=document.createElement("input");fileInput.type="file";fileInput.accept=".json,application/json";fileInput.hidden=true;
  const restore=makeButton("バックアップから復元","tiny",()=>fileInput.click());
  fileInput.addEventListener("change",()=>{if(fileInput.files?.[0])importBackup(fileInput.files[0]);fileInput.value="";});
  actions.append(restore);panel.append(heading,note,actions,fileInput);list.parentElement.insertBefore(panel,list);
}
function exportFoodDatabase() {
  const data={app:"nutrition-calculator-food-database",version:1,exportedAt:new Date().toISOString(),foods:foods.map(f=>({name:f.name,amount:Number(f.amount),unit:f.unit||"g",price:f.price===null?null:Number(f.price),values:(f.values||[0,0,0]).map(v=>Number(v)||0)}))};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`nutrition-foods-${todayLocal()}.json`;document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
  $("shareStatus").textContent=`食品データ${foods.length}件を書き出しました。`;
}
function importFoodDatabase(file) {
  const reader=new FileReader();
  reader.onload=()=>{
    try {
      const data=JSON.parse(reader.result);
      if(data.app!=="nutrition-calculator-food-database"||data.version!==1||!Array.isArray(data.foods))throw new Error("invalid format");
      const incoming=data.foods.map(f=>{
        if(typeof f.name!=="string"||!f.name.trim()||!Number.isFinite(Number(f.amount))||Number(f.amount)<=0||!Array.isArray(f.values)||f.values.length<3)throw new Error("invalid food");
        const values=f.values.slice(0,3).map(Number);
        if(values.some(v=>!Number.isFinite(v)||v<0))throw new Error("invalid nutrients");
        const price=f.price===null||f.price===undefined||f.price===""?null:Number(f.price);
        if(price!==null&&(!Number.isFinite(price)||price<0))throw new Error("invalid price");
        return {id:uid(),name:f.name.trim(),amount:Number(f.amount),unit:String(f.unit||"g"),price,values};
      });
      if(!incoming.length)throw new Error("empty database");
      const mode=$("importMode").value;
      if(mode==="replace") {
        if(!confirm(`共有データ${incoming.length}件で、現在の食品データベース${foods.length}件を置き換えます。食事記録は変更されません。続行しますか？`))return;
        foods=incoming;
      } else {
        const key=f=>`${f.name.trim().toLocaleLowerCase()}|${Number(f.amount)}|${String(f.unit||"g").trim().toLocaleLowerCase()}`;
        const existing=new Set(foods.map(key));
        const added=incoming.filter(f=>{const k=key(f);if(existing.has(k))return false;existing.add(k);return true;});
        foods.push(...added);
        $("shareStatus").textContent=`読み込み完了：${added.length}件追加、${incoming.length-added.length}件は重複のためスキップ。`;
      }
      persist();render();
      if(mode==="replace")$("shareStatus").textContent=`食品データベースを${incoming.length}件に置き換えました。`;
    } catch(err) { $("shareStatus").textContent="読み込めませんでした。対応する食品データJSONか確認してください。"; }
  };
  reader.readAsText(file);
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
function addDirectMeal() {
  const name=$("directName").value.trim();
  const amountText=$("directAmount").value.trim();
  const values=["directCarbs","directProtein","directFat"].map(nutrientVal);
  const priceText=$("directPrice").value.trim();
  const price=priceText==="" ? null : Number(priceText);
  if(!name) return alert("食品名を入力してください。");
  if(values.some(v=>!Number.isFinite(v)||v<0)) return alert("栄養素は0以上の数値で入力してください。");
  if(price!==null&&(!Number.isFinite(price)||price<0)) return alert("価格は0以上で入力してください。");
  meals.push({id:uid(),foodId:null,name,amount:null,amountText,unit:"",price,values});
  persist();
  ["directName","directAmount","directCarbs","directProtein","directFat","directPrice"].forEach(id=>$(id).value="");
  render();
}
function removeMeal(id) { meals=meals.filter(m=>m.id!==id); persist(); render(); }
function clearMeal() {
  if(!meals.length) return;
  if(!confirm("今回の食事の記録をすべて削除しますか？食品データベースは残ります。")) return;
  meals=[]; persist(); render();
}
function todayLocal() {
  const d=new Date(); const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,"0"),day=String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}
function mealTotals(items) {
  const values=[0,0,0]; let price=0,hasPrice=false;
  items.forEach(m=>{m.values.forEach((v,i)=>values[i]+=Number(v)||0);if(m.price!==null&&Number.isFinite(Number(m.price))){price+=Number(m.price);hasPrice=true;}});
  const kcal=values[0]*4+values[1]*4+values[2]*9;
  return {carbs:clean(values[0]),protein:clean(values[1]),fat:clean(values[2]),kcal:clean(kcal),price:hasPrice?clean(price):null};
}
function saveDailyRecord() {
  if(!meals.length) return alert("今回の食事に食品を追加してから保存してください。");
  const date=$("recordDate").value || todayLocal();
  const totals=mealTotals(meals);
  let day=history.find(x=>x.date===date);
  if(!day){day={date,meals:[]};history.push(day);}
  day.meals.push({id:uid(),savedAt:new Date().toISOString(),items:JSON.parse(JSON.stringify(meals)),totals});
  history.sort((a,b)=>a.date.localeCompare(b.date)); persist(); renderHistory();
  alert(`${date}の日別記録に保存しました。`);
}
function dailyTotals(day) {
  const out={kcal:0,carbs:0,protein:0,fat:0,price:0,hasPrice:false,mealCount:0};
  (day.meals||[]).forEach(m=>{const t=m.totals||mealTotals(m.items||[]);["kcal","carbs","protein","fat"].forEach(k=>out[k]+=Number(t[k])||0);if(t.price!==null&&t.price!==undefined){out.price+=Number(t.price)||0;out.hasPrice=true;}out.mealCount++;});
  Object.keys(out).forEach(k=>{if(["kcal","carbs","protein","fat","price"].includes(k))out[k]=clean(out[k]);});
  return out;
}
function deleteHistoryDay(date) {
  if(!confirm(`${date}の記録をすべて削除しますか？`)) return;
  history=history.filter(x=>x.date!==date);persist();renderHistory();
}
function renderHistory() {
  const days=[...history].sort((a,b)=>a.date.localeCompare(b.date));
  $("historyCount").textContent=days.length+"日分";
  const host=$("historyList");host.replaceChildren();
  if(!days.length){const p=document.createElement("p");p.className="empty";p.textContent="まだ記録がありません";host.append(p);}
  [...days].reverse().forEach(day=>{
    const t=dailyTotals(day),card=document.createElement("article");card.className="history-card";
    const top=document.createElement("div");top.className="food-top";
    const name=document.createElement("strong");name.textContent=day.date;
    const del=makeButton("削除","delete",()=>deleteHistoryDay(day.date));top.append(name,del);
    const kcal=document.createElement("div");kcal.className="history-kcal";kcal.textContent=`${t.kcal.toLocaleString("ja-JP")} kcal ・ ${t.mealCount}食分`;
    const macros=document.createElement("p");macros.className="food-meta";macros.textContent=`炭水化物 ${t.carbs}g ／ タンパク質 ${t.protein}g ／ 脂質 ${t.fat}g`;
    const cost=document.createElement("p");cost.className="food-meta";cost.textContent=t.hasPrice?`価格記録分 ${Math.round(t.price).toLocaleString("ja-JP")}円`:"価格データなし";
    card.append(top,kcal,macros,cost);host.append(card);
  });
  renderHistoryChart();
}
function renderHistoryChart() {
  const host=$("historyChart");host.replaceChildren();
  const days=[...history].sort((a,b)=>a.date.localeCompare(b.date)).slice(-30);
  if(!days.length){const p=document.createElement("p");p.className="empty";p.textContent="日別記録を保存すると折れ線グラフが表示されます";host.append(p);return;}
  const metric=$("historyMetric").value||"kcal",labels={kcal:"エネルギー",carbs:"炭水化物",protein:"タンパク質",fat:"脂質"},unit=metric==="kcal"?"kcal":"g";
  const vals=days.map(d=>dailyTotals(d)[metric]);
  const W=340,H=210,L=43,R=12,T=16,B=38,plotW=W-L-R,plotH=H-T-B,max=Math.max(...vals,1)*1.15;
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox",`0 0 ${W} ${H}`);svg.setAttribute("role","img");svg.setAttribute("aria-label",`${labels[metric]}の日別推移`);
  const make=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);Object.entries(attrs||{}).forEach(([k,v])=>e.setAttribute(k,v));if(text!==undefined)e.textContent=text;svg.append(e);return e;};
  for(let i=0;i<=4;i++){const y=T+plotH*i/4,v=max*(1-i/4);make("line",{x1:L,y1:y,x2:W-R,y2:y,stroke:"#e7ece6","stroke-width":1});make("text",{x:L-7,y:y+4,"text-anchor":"end",fill:"#899289","font-size":9},String(Math.round(v)));}
  const pts=vals.map((v,i)=>[L+(days.length===1?plotW/2:i*plotW/(days.length-1)),T+plotH-(v/max)*plotH]);
  if(pts.length>1)make("polyline",{points:pts.map(p=>p.join(",")).join(" "),fill:"none",stroke:"#28784c","stroke-width":2.5,"stroke-linecap":"round","stroke-linejoin":"round"});
  pts.forEach((pt,i)=>{make("circle",{cx:pt[0],cy:pt[1],r:3.5,fill:"#28784c"});if(days.length<=10||i===0||i===days.length-1||i%Math.ceil(days.length/5)===0){const d=days[i].date.slice(5).replace("-","/");make("text",{x:pt[0],y:H-13,"text-anchor":"middle",fill:"#788078","font-size":9},d);}});
  const title=document.createElement("p");title.className="chart-unit";title.textContent=`${labels[metric]}（${unit}）・直近${days.length}日分`;
  host.append(title,svg);
}
function recommendMeal(mode) {
  if(foods.length<2) return alert("おすすめを作るには、食品データベースに2種類以上登録してください。");
  const targetKcal=Number($("recommendKcal").value),targetProtein=Number($("recommendProtein").value),budgetText=$("recommendBudget").value.trim(),budget=budgetText===""?null:Number(budgetText);
  if(!Number.isFinite(targetKcal)||targetKcal<=0||!Number.isFinite(targetProtein)||targetProtein<0||(budget!==null&&(!Number.isFinite(budget)||budget<0)))return alert("目安の数値を確認してください。");
  let candidates=foods.map(f=>({...f,unit:f.unit||"g",kcal:(Number(f.values?.[0])||0)*4+(Number(f.values?.[1])||0)*4+(Number(f.values?.[2])||0)*9})).filter(f=>f.kcal>0&&Number(f.amount)>0);
  if(mode==="cheapest") candidates=candidates.filter(f=>f.price!==null&&f.price!==undefined&&Number.isFinite(Number(f.price))&&Number(f.price)>=0);
  if(candidates.length<2) return alert(mode==="cheapest"?"最安値の提案には、価格を登録した食品が2種類以上必要です。":"栄養素と基準量が登録された食品が2種類以上必要です。");
  let best=null;
  if(mode==="random") {
    const options=[];
    for(let trial=0;trial<250;trial++) {
      const shuffled=[...candidates];
      for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
      const count=2+Math.floor(Math.random()*Math.min(4,shuffled.length-1));
      const items=shuffled.slice(0,count).map(food=>{const servings=1+Math.floor(Math.random()*4),values=food.values.map(v=>clean((Number(v)||0)*servings)),price=food.price===null||food.price===undefined||food.price===""?null:clean(Number(food.price)*servings);return {food,servings,values,price};});
      const kcal=clean(items.reduce((sum,x)=>sum+x.values[0]*4+x.values[1]*4+x.values[2]*9,0));
      const protein=clean(items.reduce((sum,x)=>sum+x.values[1],0));
      const hasCost=items.every(x=>x.price!==null),cost=hasCost?clean(items.reduce((sum,x)=>sum+x.price,0)):null;
      const deviation=Math.abs(kcal-targetKcal)/targetKcal+(targetProtein===0?0:Math.max(0,targetProtein-protein)/targetProtein*1.2);
      const withinBudget=budget===null||(hasCost&&cost<=budget);
      const feasible=kcal>=targetKcal*.75&&kcal<=targetKcal*1.25&&(targetProtein===0||protein>=targetProtein*.8)&&withinBudget;
      options.push({items,kcal,protein,cost,hasCost,deviation,feasible});
    }
    const pool=options.filter(x=>x.feasible);
    const selectedPool=pool.length?pool:options.sort((a,b)=>a.deviation-b.deviation).slice(0,Math.min(12,options.length));
    best=selectedPool[Math.floor(Math.random()*selectedPool.length)];
  } else {
    // 価格が登録された食品から候補を抽選し、栄養条件を満たす中で最安値を探す。
    let bestFeasible=null,bestFallback=null;
    for(let trial=0;trial<14000;trial++) {
      const shuffled=[...candidates];
      for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
      const count=2+Math.floor(Math.random()*Math.min(4,shuffled.length-1));
      const chosen=shuffled.slice(0,count);
      const items=chosen.map(food=>{const servings=1+Math.floor(Math.random()*4),values=food.values.map(v=>clean((Number(v)||0)*servings));return {food,servings,values,price:clean(Number(food.price)*servings)};});
      const kcal=clean(items.reduce((sum,x)=>sum+x.values[0]*4+x.values[1]*4+x.values[2]*9,0));
      const protein=clean(items.reduce((sum,x)=>sum+x.values[1],0));
      const cost=clean(items.reduce((sum,x)=>sum+x.price,0));
      const calorieRatio=kcal/targetKcal;
      const proteinRatio=targetProtein===0?1:protein/targetProtein;
      const feasible=calorieRatio>=0.85&&calorieRatio<=1.15&&proteinRatio>=0.9&&(budget===null||cost<=budget);
      const deviation=Math.abs(kcal-targetKcal)/targetKcal + (targetProtein===0?0:Math.max(0,targetProtein-protein)/targetProtein*1.2);
      const candidate={items,kcal,protein,cost,hasCost:true,deviation,feasible};
      if(feasible&&(!bestFeasible||cost<bestFeasible.cost))bestFeasible=candidate;
      if(!bestFallback||deviation+(budget!==null&&cost>budget?(cost-budget)/Math.max(budget,100)*.7:0)<bestFallback.score)bestFallback={...candidate,score:deviation+(budget!==null&&cost>budget?(cost-budget)/Math.max(budget,100)*.7:0)};
    }
    best=bestFeasible||bestFallback;
  }
  const host=$("recommendResult");host.replaceChildren();
  if(!best){const p=document.createElement("p");p.className="empty";p.textContent="条件に合う組み合わせを作れませんでした";host.append(p);return;}
  const heading=document.createElement("p");heading.className="recommend-mode-label";heading.textContent=mode==="cheapest"?(best.feasible?"探索した候補内で最安値":"目標からのずれが小さい候補") : (best.feasible?"ランダムな組み合わせ（目標範囲内）":"条件に近いランダム案");host.append(heading);
  const title=document.createElement("p");title.className="recommend-summary";title.textContent=`${clean(best.kcal)} kcal ／ タンパク質 ${clean(best.protein)} g ／ ${best.hasCost?Math.round(best.cost).toLocaleString("ja-JP")+"円":"価格未登録を含む"}`;host.append(title);
  best.items.forEach(item=>{const row=document.createElement("div");row.className="recommend-item";const n=document.createElement("strong");n.textContent=item.food.name;const detail=document.createElement("span");detail.textContent=`${item.servings} × ${item.food.amount}${item.food.unit} ・ C ${item.values[0]}g / P ${item.values[1]}g / F ${item.values[2]}g`;row.append(n,detail);host.append(row);});
  host.append(makeButton("この組み合わせを今回の食事に追加","add-recommend",()=>{
    best.items.forEach(item=>{const f=item.food,ratio=item.servings;meals.push({id:uid(),foodId:f.id,name:f.name,amount:clean(f.amount*ratio),unit:f.unit,price:f.price===null||f.price===undefined?null:clean(Number(f.price)*ratio),values:item.values});});
    persist();render();showPage("calculatorPage");
  }));
  const note=document.createElement("p");note.className="food-meta";note.textContent=mode==="cheapest"?"価格が登録された食品だけを対象に候補を探索します。目標エネルギーの±15%、タンパク質目標の90%以上を満たす候補のうち、探索できた範囲で最も安い案を表示します。条件を満たす候補が見つからない場合は、目標からのずれが小さい案を表示します。":"登録済み食品からランダムに組み合わせた案です。可能な場合は目標エネルギーの±25%、タンパク質目標の80%以上、予算上限を満たす候補から抽選します。該当候補がない場合は目標に近い案を表示します。ビタミン・ミネラルなど未登録の栄養素は判定できません。";host.append(note);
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
function pickerFilteredFoods() {
  const q=$("pickerSearch").value.trim().toLocaleLowerCase();
  const unit=$("pickerUnit").value;
  const maxText=$("pickerMaxPrice").value.trim(), maxPrice=maxText===""?null:Number(maxText);
  const minText=$("pickerMinProtein").value.trim(), minProtein=minText===""?null:Number(minText);
  const sort=$("pickerSort").value;
  const list=foods.filter(f=>{
    if(q&&!f.name.toLocaleLowerCase().includes(q)) return false;
    if(unit&&(f.unit||"g")!==unit) return false;
    if(maxPrice!==null&&Number(f.price)>maxPrice) return false;
    if(minProtein!==null&&Number(f.values?.[1]||0)<minProtein) return false;
    return true;
  });
  list.sort((a,b)=>{
    if(sort==="price") return Number(a.price)-Number(b.price);
    if(sort==="protein") return Number(b.values?.[1]||0)-Number(a.values?.[1]||0);
    if(sort==="kcal") return ((b.values?.[0]||0)*4+(b.values?.[1]||0)*4+(b.values?.[2]||0)*9)-((a.values?.[0]||0)*4+(a.values?.[1]||0)*4+(a.values?.[2]||0)*9);
    return a.name.localeCompare(b.name,"ja");
  });
  return list;
}
function renderFoodPicker() {
  const unitSelect=$("pickerUnit"), currentUnit=unitSelect.value;
  const units=[...new Set(foods.map(f=>f.unit||"g"))].sort((a,b)=>a.localeCompare(b,"ja"));
  unitSelect.replaceChildren(new Option("すべて",""));
  units.forEach(unit=>unitSelect.add(new Option(unit,unit)));
  if(units.includes(currentUnit)) unitSelect.value=currentUnit;
  const list=$("pickerList");list.replaceChildren();
  const found=pickerFilteredFoods();
  $("pickerSelectedCount").textContent=selectedFoodIds.size+"件選択中";
  if(!found.length){const p=document.createElement("p");p.className="empty";p.textContent=foods.length?"条件に一致する食品がありません":"食品データベースに食品を登録してください";list.append(p);return;}
  found.forEach(f=>{
    const card=document.createElement("article");card.className="food picker-food";
    const top=document.createElement("div");top.className="picker-food-top";
    const label=document.createElement("label");label.className="picker-check";
    const check=document.createElement("input");check.type="checkbox";check.checked=selectedFoodIds.has(f.id);check.addEventListener("change",()=>{if(check.checked)selectedFoodIds.add(f.id);else selectedFoodIds.delete(f.id);$("pickerSelectedCount").textContent=selectedFoodIds.size+"件選択中";});
    const name=document.createElement("strong");name.textContent=f.name;label.append(check,name);
    const kcal=clean((f.values[0]*4)+(f.values[1]*4)+(f.values[2]*9));
    const meta=document.createElement("span");meta.className="food-meta";meta.textContent=`${f.amount}${f.unit||"g"} ・ ${Math.round(Number(f.price)||0)}円 ・ ${kcal} kcal`;
    top.append(label,meta);
    const amountLabel=document.createElement("label");amountLabel.className="picker-amount";amountLabel.textContent=`追加量 (${f.unit||"g"})`;
    const amount=document.createElement("input");amount.type="number";amount.min="0.001";amount.step="any";amount.inputMode="decimal";amount.value=f.amount;amount.id="picker-amount-"+f.id;amountLabel.append(amount);
    const values=document.createElement("p");values.className="food-meta";values.textContent=`炭水化物 ${f.values[0]}g ／ タンパク質 ${f.values[1]}g ／ 脂質 ${f.values[2]}g（基準量あたり）`;
    card.append(top,amountLabel,values);list.append(card);
  });
}
function addSelectedFoods() {
  const selected=foods.filter(f=>selectedFoodIds.has(f.id));
  if(!selected.length) return alert("追加する食品を選択してください。");
  for(const f of selected){
    const field=$("picker-amount-"+f.id);
    const amount=field?Number(field.value):Number(f.amount);
    if(!Number.isFinite(amount)||amount<=0) return alert(`${f.name}の追加量を確認してください。`);
  }
  selected.forEach(f=>{
    const amount=Number($("picker-amount-"+f.id)?.value||f.amount),ratio=amount/f.amount;
    meals.push({id:uid(),foodId:f.id,name:f.name,amount,unit:f.unit||"g",price:clean(Number(f.price)*ratio),values:f.values.map(v=>clean(v*ratio))});
  });
  selectedFoodIds.clear();persist();render();showPage("calculatorPage");
}
function resetPickerFilters(){
  $("pickerSearch").value="";$("pickerUnit").value="";$("pickerMaxPrice").value="";$("pickerMinProtein").value="";$("pickerSort").value="name";renderFoodPicker();
}
function renderMeals() {
  $("mealCount").textContent=meals.length+"件"; const list=$("mealList"); list.replaceChildren();
  if(!meals.length) { const p=document.createElement("p"); p.className="empty"; p.textContent="食品データベースから追加してください"; list.append(p); }
  meals.forEach(m=>{
    const card=document.createElement("article"); card.className="food"; const top=document.createElement("div"); top.className="food-top";
    const name=document.createElement("span"); name.className="food-name"; name.textContent=m.name; top.append(name,makeButton("削除","delete",()=>removeMeal(m.id)));
    const meta=document.createElement("p"); meta.className="food-meta"; const amountLabel=m.amountText || (m.amount===null?"量未登録":m.amount+(m.unit||"g")); meta.textContent=`${amountLabel} ・ ${m.price===null?"価格未登録":clean(m.price)+"円"}`;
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
function renderResult() {
  const totals=[0,0,0]; let price=0; let hasPrice=false;
  const rows=meals.map(m=>{
    const c=Number(m.values[0])||0, p=Number(m.values[1])||0, f=Number(m.values[2])||0;
    const kcal=c*4+p*4+f*9;
    totals[0]+=c; totals[1]+=p; totals[2]+=f;
    if(m.price!==null && Number.isFinite(Number(m.price))) { price+=Number(m.price); hasPrice=true; }
    return {name:m.name,kcal};
  });
  const energy=[totals[0]*4,totals[1]*4,totals[2]*9];
  const kcal=energy.reduce((a,b)=>a+b,0);
  const pct=energy.map(v=>kcal>0?Math.round(v/kcal*100):0);
  // Make the displayed percentages add to exactly 100 when there is energy.
  if(kcal>0) pct[2]=100-pct[0]-pct[1];
  $("resultKcal").textContent=clean(kcal).toLocaleString("ja-JP");
  $("resultCount").textContent=`食品 ${meals.length}件`;
  $("resultFoodCount").textContent=meals.length+"件";
  $("pfcTotal").textContent=kcal>0?"100%":"0%";
  ["pfcCarb","pfcProtein","pfcFat"].forEach((id,i)=>$(id).textContent=pct[i]+"%");
  const a=pct[0]*3.6, b=(pct[0]+pct[1])*3.6;
  $("pfcDonut").style.background=kcal>0?`conic-gradient(#e5a34d 0deg ${a}deg,#4c9bd6 ${a}deg ${b}deg,#65b88a ${b}deg 360deg)`:"conic-gradient(#e8ece7 0deg 360deg)";
  const macroHost=$("macroBars"); macroHost.replaceChildren();
  const macroNames=["炭水化物","タンパク質","脂質"], macroColors=["#e5a34d","#4c9bd6","#65b88a"], maxMacro=Math.max(...totals,1);
  totals.forEach((v,i)=>{
    const row=document.createElement("div"); row.className="macro-row";
    const label=document.createElement("span"); label.textContent=macroNames[i];
    const track=document.createElement("div"); track.className="macro-track";
    const fill=document.createElement("div"); fill.className="macro-fill"; fill.style.width=(v/maxMacro*100)+"%"; fill.style.background=macroColors[i]; track.append(fill);
    const value=document.createElement("strong"); value.textContent=clean(v).toFixed(1)+"g";
    row.append(label,track,value); macroHost.append(row);
  });
  const foodHost=$("foodCalories"); foodHost.replaceChildren();
  if(!rows.length) { const p=document.createElement("p"); p.className="empty"; p.textContent="食品を追加するとグラフが表示されます"; foodHost.append(p); }
  const maxFood=Math.max(...rows.map(x=>x.kcal),1);
  rows.sort((x,y)=>y.kcal-x.kcal).forEach(item=>{
    const row=document.createElement("div"); row.className="calorie-row";
    const name=document.createElement("span"); name.className="calorie-name"; name.textContent=item.name;
    const track=document.createElement("div"); track.className="calorie-track";
    const fill=document.createElement("div"); fill.className="calorie-fill"; fill.style.width=(item.kcal/maxFood*100)+"%"; track.append(fill);
    const value=document.createElement("strong"); value.textContent=clean(item.kcal)+" kcal";
    row.append(name,track,value); foodHost.append(row);
  });
  $("resultPrice").textContent=hasPrice?Math.round(price).toLocaleString("ja-JP")+"円":"—";
  $("resultAverage").textContent=meals.length?clean(kcal/meals.length).toLocaleString("ja-JP")+" kcal":"—";
}
function showPage(id) {
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===id));
  if(id==="foodPickerPage") renderFoodPicker();
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.page===id));
  window.scrollTo({top:0,behavior:"instant"});
}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
function render(){renderDatabase();renderMeals();renderSummary();renderResult();}
$("saveFoodButton").addEventListener("click",saveFood); $("directAddButton").addEventListener("click",addDirectMeal); $("clearButton").addEventListener("click",clearMeal); $("searchFood").addEventListener("input",renderDatabase);
$("recommendCheapestButton").addEventListener("click",()=>recommendMeal("cheapest")); $("recommendRandomButton").addEventListener("click",()=>recommendMeal("random")); $("saveDayButton").addEventListener("click",saveDailyRecord); $("historyMetric").addEventListener("change",renderHistoryChart);
$("openFoodPicker").addEventListener("click",()=>showPage("foodPickerPage"));
$("closeFoodPicker").addEventListener("click",()=>showPage("calculatorPage"));
$("addSelectedFoods").addEventListener("click",addSelectedFoods);
["pickerSearch","pickerUnit","pickerMaxPrice","pickerMinProtein","pickerSort"].forEach(id=>$(id).addEventListener(id==="pickerSearch"||id.includes("Price")||id.includes("Protein")?"input":"change",renderFoodPicker));
$("pickerSelectVisible").addEventListener("click",()=>{pickerFilteredFoods().forEach(f=>selectedFoodIds.add(f.id));renderFoodPicker();});
$("pickerClearFilters").addEventListener("click",resetPickerFilters);
$("exportFoodsButton").addEventListener("click",exportFoodDatabase);
$("importFoodsButton").addEventListener("click",()=>$("foodImportFile").click());
$("foodImportFile").addEventListener("change",()=>{const file=$("foodImportFile").files?.[0];if(file)importFoodDatabase(file);$("foodImportFile").value="";});
$("recordDate").value=todayLocal();
render(); renderHistory(); setupBackupControls();
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js?v=9",{updateViaCache:"none"}).catch(console.error));
