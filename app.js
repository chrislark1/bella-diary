'use strict';

// One store, one filter, one editor. Datetimes are local wall-clock ISO strings.
const WINDOW_KEY = 'bellaDiary.aggregateWindow';
const TYPES = ['wee', 'poo', 'meal'];
const EVENT_TYPES = [...TYPES,'weight','care'];
const CARE_DEFAULTS = Object.freeze({worming:1,flea:3,vaccination:null,vet:null,medication:null,other:null});
function validCareDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y,m,d]=value.split('-').map(Number);
  return y>=1900 && y<=9999 && m>=1 && m<=12 && d>=1 && d<=new Date(y,m,0).getDate();
}
// Calendar months, clamped to the destination month's last day; no elapsed-day approximation.
function addCareMonths(date,months) {
  const [y,m,d]=date.split('-').map(Number),target=new Date(y,m-1+months,1,12);
  target.setDate(Math.min(d,new Date(target.getFullYear(),target.getMonth()+1,0).getDate()));
  return localDate(target);
}
function careProjections(events,now=new Date()) {
  return Object.entries(CARE_DEFAULTS).flatMap(([category,months])=>{
    const latest=events.filter(e=>e.type==='care'&&e.careCategory===category&&isActiveEvent(e)&&e.demo!==true&&Date.parse(e.datetime)<=now.getTime()).sort((a,b)=>b.datetime.localeCompare(a.datetime)||a.id.localeCompare(b.id))[0];
    if (!latest) return [];
    const due=latest.nextDue || (months ? addCareMonths(dateOf(latest),months) : null);
    return due ? [{category,due,sourceId:latest.id}] : [];
  }).sort((a,b)=>a.due.localeCompare(b.due));
}
const CARE_SOON_DAYS = 14;
let selectedCareSource = null;
function careDueState(due,now=new Date()) {
  const days=Math.round((Date.parse(due+'T00:00Z')-Date.parse(localDate(now)+'T00:00Z'))/86400000);
  return {state:days<0?'overdue':days<=CARE_SOON_DAYS?'due-soon':'future',label:days<0?`Overdue by ${-days} day${days===-1?'':'s'}`:days===0?'Due today':`Due in ${days} day${days===1?'':'s'}`};
}
function careDayPosition(date) {
  const [y,m,d]=date.split('-').map(Number);
  return (d-.5)/new Date(y,m,0).getDate()*100;
}
function careMonthLabel(month) {return new Date(month+'-01T12:00').toLocaleDateString('en-GB',{month:'short',year:'numeric'});}
function careFullDate(date) {return new Date(date+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});}
function renderCare(events,now=new Date()) {
  const projected=careProjections(events,now),history=events.filter(e=>e.type==='care').sort((a,b)=>b.datetime.localeCompare(a.datetime));
  const dueButton=item=>{const state=careDueState(item.due,now);return `<button class="care-due-item ${state.state}" data-care-source="${escapeHTML(item.sourceId)}">${titleCase(item.category)} · ${escapeHTML(careFullDate(item.due))} · ${state.label}</button>`;};
  $('care-due').innerHTML=projected.map(dueButton).join('')||'<p class="muted">No next care dates yet.</p>';
  const upcoming=projected.filter(i=>careDueState(i.due,now).state!=='overdue').slice(0,3);
  $('home-care-items').innerHTML=[...projected.filter(i=>careDueState(i.due,now).state==='overdue'),...upcoming].map(dueButton).join('')||'<p class="muted">No upcoming care recorded.</p>';
  // Six contiguous months only; older history and outlying due dates stay accessible below.
  const first=new Date(now.getFullYear(),now.getMonth()-2,1,12);
  const months=Array.from({length:6},(_,i)=>localDate(new Date(first.getFullYear(),first.getMonth()+i,1,12)).slice(0,7));
  const items=[...history.map(e=>({date:dateOf(e),category:e.careCategory,id:e.id,projected:false})),...projected.map(i=>({date:i.due,category:i.category,id:i.sourceId,projected:true}))];
  const symbols={worming:'W',flea:'F',vaccination:'V',vet:'+',medication:'M',other:'O'};
  $('care-timeline').innerHTML=months.slice().reverse().map(month=>{
    const gapPercent=40/Math.max(100,$('care-timeline').clientWidth-134)*100;
    const occupied=[],marks=items.filter(i=>i.date.startsWith(month)).sort((a,b)=>a.date.localeCompare(b.date)||a.category.localeCompare(b.category)||a.id.localeCompare(b.id)||Number(a.projected)-Number(b.projected)).map(item=>{
      const x=careDayPosition(item.date);let lane=0;while(occupied[lane]!==undefined&&x-occupied[lane]<gapPercent)lane++;occupied[lane]=x;
      const state=item.projected?careDueState(item.date,now):null;
      const label=`${titleCase(item.category)} ${item.projected?'projected due':'completed'} ${careFullDate(item.date)}.${state?' '+state.label+'.':''}`;
      return `<button class="care-mark ${item.projected?'projected '+state.state:'actual'}" ${item.projected?'data-care-source':'data-id'}="${escapeHTML(item.id)}" style="left:${x}%;top:${lane*36}px" aria-label="${escapeHTML(label)}" title="${escapeHTML(label)}"><span>${symbols[item.category]}</span></button>`;
    });
    const current=month===localDate(now).slice(0,7),last=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
    return `<div class="care-month${current?' current-month':''}"><strong>${careMonthLabel(month)}</strong><div class="care-month-body"><div class="care-days"><span>1</span><span>${current?'':'Day of month'}</span><span>${last}</span></div><div class="care-month-plot" style="height:${Math.max(1,occupied.length)*36}px">${current?`<span class="care-today" style="left:${careDayPosition(localDate(now))}%" aria-label="Today ${careFullDate(localDate(now))}"><span class="care-today-label" style="transform:translateX(${careDayPosition(localDate(now))>80?'-100%':careDayPosition(localDate(now))<20?'0':'-50%'})" aria-hidden="true">Today</span></span>`:''}${marks.join('')}</div></div></div>`;
  }).join('');
  $('care-history').innerHTML=history.map(e=>`<p><button data-id="${escapeHTML(e.id)}">${escapeHTML(careFullDate(dateOf(e)))} ${e.datetime.slice(11,16)} · ${escapeHTML(details(e))}</button> ${escapeHTML(e.note)}</p>`).join('') || '<p class="muted">No care recorded yet.</p>';
  renderCareDetail(projected);
}
function renderCareDetail(projected=careProjections(activeEvents())) {
  const item=projected.find(i=>i.sourceId===selectedCareSource),source=item&&activeEvents().find(e=>e.id===item.sourceId);
  $('care-detail').hidden=!source;
  if(!source)return;
  $('care-detail-text').textContent=`${titleCase(item.category)} projected due ${careFullDate(item.due)}. Based on ${source.careCategory} on ${careFullDate(dateOf(source))}. ${source.nextDue?'Explicit next-due override.':`Default interval: ${CARE_DEFAULTS[source.careCategory]} months.`}`;
}
function showCareProjection(id) {
  selectedCareSource=id;selectPage('care');$('care-detail').focus();openCareSourceEditor(id);
}
function openCareSourceEditor(id) {
  openEditor(id);$('event-form').elements.nextDue.focus();
  $('event-form').elements.nextDue.scrollIntoView({block:'center',behavior:'smooth'});
}
const isToiletingEvent = event => TYPES.includes(event.type);
const CONSISTENCIES = ['Firm', 'Normal', 'Soft', 'Diarrhoea'];
const MIN_SAMPLES = 3;
const DAY_START = 6 * 60, DAY_END = 22 * 60;
const $ = id => document.getElementById(id);
const pad = value => String(value).padStart(2, '0');
const localDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const localTime = date => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const localDatetime = date => `${localDate(date)}T${localTime(date)}`;
const dateOf = event => event.datetime.slice(0, 10);
const minutesOf = event => Number(event.datetime.slice(11, 13)) * 60 + Number(event.datetime.slice(14, 16));
// Daily marks and Timing Summary buckets share the same 00–24 plotting geometry.
const position = event => minutesOf(event) / 1440 * 100;
const accident = event => (event.type === 'wee' || event.type === 'poo') && event.location === 'inside';
function diaryHistoryStart(events,now) {
  const end=now.getTime();
  const times=events.filter(event=>isActiveEvent(event)&&event.demo!==true&&isToiletingEvent(event))
    .map(event=>Date.parse(event.datetime)).filter(time=>Number.isFinite(time)&&time<=end);
  return times.length?Math.min(...times):null;
}
function accidentRateWindowAvailable(events,now,windowHours) {
  const start=diaryHistoryStart(events,now),end=now.getTime();
  return start!==null&&Number.isFinite(end)&&Number.isFinite(windowHours)&&windowHours>0&&end-start>=windowHours*3600000;
}
function accidentRate(events,now,windowHours) {
  const end=now.getTime(),start=end-windowHours*3600000;
  if (!accidentRateWindowAvailable(events,now,windowHours)) return null;
  return accidentCountInWindow(events,start,end)/(windowHours/24);
}
function accidentCountInWindow(events,start,end) {
  return events.filter(event=>{
    const time=Date.parse(event.datetime);
    return isActiveEvent(event)&&event.demo!==true&&accident(event)&&Number.isFinite(time)&&time>=start&&time<=end;
  }).length;
}
const formatWeight = value => `${Number(value).toLocaleString('en-GB',{maximumFractionDigits:2})} kg`;
const formatWeightRate = value => `${value >= 0 ? '+' : '-'}${Math.abs(value).toFixed(2)} kg/week`;
const titleCase = text => text[0].toUpperCase() + text.slice(1);
const escapeHTML = text => String(text ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const shortDate = date => new Date(`${date}T12:00`).toLocaleDateString('en-GB', {weekday:'short', day:'numeric', month:'short'});
const previousDate = date => {const d = new Date(`${date}T12:00`); d.setDate(d.getDate() - 1); return localDate(d);};
const uniqueId = () => {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes,byte => byte.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
const eventMetadata = (now = new Date().toISOString()) => ({createdAt:now, updatedAt:now, deletedAt:null, mutationId:uniqueId(), serverVersion:null, syncBaseMutationId:null});
const isActiveEvent = event => event.deletedAt === null;
const activeEvents = () => store.events.filter(isActiveEvent);
const median = values => {if (values.length < MIN_SAMPLES) return null; const a = [...values].sort((a,b) => a-b); const mid = Math.floor(a.length/2); return a.length%2 ? a[mid] : (a[mid-1]+a[mid])/2;};
const duration = value => value == null ? '—' : value < 60 ? `${Math.round(value)} min` : `${Math.floor(Math.round(value)/60)} h ${Math.round(value)%60} min`;
const compactDuration = value => {
  if (value == null) return '—';
  const minutes = Math.max(0,Math.round(value));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes/60)}h ${pad(minutes%60)}m`;
  return `${Math.floor(minutes/1440)}d ${Math.floor(minutes%1440/60)}h`;
};
const spokenDuration = value => {
  if (value == null) return 'not available';
  const minutes = Math.max(0,Math.round(value)), days = Math.floor(minutes/1440), hours = Math.floor(minutes%1440/60), rest = minutes%60;
  if (days) return `${days} day${days===1?'':'s'}${hours ? ` ${hours} hour${hours===1?'':'s'}` : ''}`;
  if (hours) return `${hours} hour${hours===1?'':'s'}${rest ? ` ${rest} minute${rest===1?'':'s'}` : ''}`;
  return `${rest} minute${rest===1?'':'s'}`;
};
const clockTime = value => value == null ? '—' : `${pad(Math.floor(Math.round(value)/60)%24)}:${pad(Math.round(value)%60)}`;

// Reject invalid dates, duplicate IDs and irrelevant/unrecognised fields.
function validateEvents(input) {
  if (!Array.isArray(input)) throw new Error('The file must contain an events array.');
  const seen = new Set();
  return input.map(raw => {
    if (!raw || typeof raw !== 'object' || !EVENT_TYPES.includes(raw.type) || typeof raw.id !== 'string' || !raw.id || raw.id.length > 200 || seen.has(raw.id)) throw new Error('An event has an invalid type or a missing/duplicate ID.');
    seen.add(raw.id);
    if (typeof raw.datetime !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(raw.datetime)) throw new Error('An event has an invalid date/time.');
    // Check calendar fields before Date can silently roll an invalid date forward.
    const [year, month, day, hour, minute] = raw.datetime.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})/).slice(1).map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || (raw.datetime.slice(16,19).startsWith(':') && Number(raw.datetime.slice(17,19)) > 59)) throw new Error('An event has an invalid calendar date/time.');
    const parsed = new Date(raw.datetime);
    if (!Number.isFinite(parsed.getTime())) throw new Error('An event has an invalid date/time.');
    const datetime = /(?:Z|[+-]\d{2}:\d{2})$/.test(raw.datetime) ? localDatetime(parsed) : raw.datetime.slice(0,16);
    const event = {id:raw.id, type:raw.type, datetime, note:''};
    const text = (key, limit) => {if (raw[key] == null) return ''; if (typeof raw[key] !== 'string' || raw[key].length > limit) throw new Error(`Invalid ${key} field.`); return raw[key];};
    event.note = text('note', 2000);
    if (raw.type === 'care') {
      if (typeof raw.careCategory !== 'string' || !Object.prototype.hasOwnProperty.call(CARE_DEFAULTS,raw.careCategory)) throw new Error('Invalid care category.');
      event.careCategory=raw.careCategory;
      event.careProduct=text('careProduct',200);
      event.nextDue=raw.nextDue || null;
      if (raw.nextDue != null && raw.nextDue !== '' && !validCareDate(raw.nextDue)) throw new Error('Invalid next due date.');
    }
    else if (raw.type === 'weight') {
      if (typeof raw.weightKg !== 'number' || !Number.isFinite(raw.weightKg) || raw.weightKg <= 0 || raw.weightKg > 100) throw new Error('Weight must be a number greater than 0 and no more than 100 kg.');
      event.weightKg = raw.weightKg;
    }
    else if (raw.type === 'meal') {event.mealFood = text('mealFood',200); event.mealAmount = text('mealAmount',100);}
    else {
      if (!['inside','outside'].includes(raw.location)) throw new Error('An event has an invalid location.');
      event.location = raw.location;
      if (raw.type === 'poo') {if (!CONSISTENCIES.includes(raw.pooConsistency)) throw new Error('A poo event has an invalid consistency.'); event.pooConsistency = raw.pooConsistency;}
    }
    const instant = key => {
      const value = raw[key];
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new Error(`Invalid ${key} UTC timestamp.`);
      return value;
    };
    event.createdAt = instant('createdAt'); event.updatedAt = instant('updatedAt');
    event.deletedAt = raw.deletedAt === null ? null : instant('deletedAt');
    if (event.updatedAt < event.createdAt || (event.deletedAt !== null && event.deletedAt > event.updatedAt)) throw new Error('Invalid event modification order.');
    if (typeof raw.mutationId !== 'string' || !/^[a-z0-9-]{1,200}$/.test(raw.mutationId)) throw new Error('Invalid mutation ID.');
    event.mutationId = raw.mutationId;
    if (raw.serverVersion !== null && (!Number.isSafeInteger(raw.serverVersion) || raw.serverVersion < 1)) throw new Error('Invalid serverVersion.');
    event.serverVersion = raw.serverVersion;
    if (raw.syncBaseMutationId !== null && (typeof raw.syncBaseMutationId !== 'string' || !/^[a-z0-9-]{1,200}$/.test(raw.syncBaseMutationId))) throw new Error('Invalid sync baseline.');
    event.syncBaseMutationId = raw.syncBaseMutationId;
    if (event.serverVersion === null && event.syncBaseMutationId !== null) throw new Error('An unsynced event cannot have a sync baseline.');
    if (raw.demo === true) event.demo = true;
    return event;
  });
}

let store = {version:4, householdId:null, demoCleared:true, events:[], syncConflicts:[]};
let discoveredHousehold = null, diaryLoaded = false;
let activeFilter = 'all', activePage = 'toileting', activeWindow = '14', activeBinSize = 60, hasBinSizePreference = false, timingView = 'over-time', editingId = null, messageTimer;
let timingMetrics=new Set(['wee','poo']);
let storageBlocked = false;
let mutationQueue = Promise.resolve();

function notify(text) {
  $('message').textContent = text; $('message').hidden = false;
  clearTimeout(messageTimer); messageTimer = setTimeout(() => {$('message').hidden = true;}, 5500);
}

function validateStore(saved) {
  if (!saved || saved.version !== 4 || typeof saved.demoCleared !== 'boolean' || (saved.householdId !== null && (typeof saved.householdId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(saved.householdId)))) throw new Error('Unrecognised saved diary.');
  const events = validateEvents(saved.events);
  if (!Array.isArray(saved.syncConflicts)) throw new Error('Invalid conflict copies.');
  const seen = new Set();
  const syncConflicts = saved.syncConflicts.map(copy => {
    if (!copy || typeof copy.id !== 'string' || seen.has(copy.id) || !events.some(event => event.id === copy.id)) throw new Error('Invalid conflict copy.');
    seen.add(copy.id);
    const cloud = copy.cloud === null ? null : validateEvents([copy.cloud])[0];
    if (cloud && (cloud.id !== copy.id || cloud.demo || cloud.serverVersion === null)) throw new Error('Invalid cloud conflict copy.');
    return {id:copy.id,cloud};
  });
  return {...saved, events, syncConflicts};
}

// Legacy upgrades are explicit; current-schema validation never supplies missing metadata.
function upgradeStore(saved) {
  if (saved?.version === 4) return validateStore(saved);
  if (saved?.version === 3) return validateStore({...saved,version:4,syncConflicts:[],events:saved.events.map(event => ({...event,syncBaseMutationId:null}))});
  if (saved?.version === 2) return validateStore({...saved, version:4, householdId:null, syncConflicts:[], events:saved.events.map(event => ({...event,serverVersion:null,syncBaseMutationId:null}))});
  if (!saved || saved.version !== 1 || typeof saved.demoCleared !== 'boolean' || !Array.isArray(saved.events)) throw new Error('Unrecognised legacy diary.');
  const now = new Date().toISOString();
  return validateStore({version:4, householdId:null, syncConflicts:[], demoCleared:saved.demoCleared, events:saved.events.map(event => ({...event, ...eventMetadata(now)}))});
}

// Keep the legacy demo field/backup format, but never retain sample diary rows.
function discardDemo(saved) {
  const events = saved.events.filter(event => event.demo !== true);
  const ids = new Set(events.map(event => event.id));
  return {...saved,events,demoCleared:true,syncConflicts:saved.syncConflicts.filter(copy => ids.has(copy.id))};
}

async function loadStore() {
  try {
    const saved = await diaryRepository.load(upgradeStore);
    if (saved !== null) {
      store = validateStore(saved);
      if (saved.events.some(event => event.demo === true)) {
        // Purge the latest committed diary atomically; this is not a mutation
        // or tombstone and must not dispatch a cloud-write trigger.
        const result = await diaryRepository.transact(current => {
          validateStore(current);
          return discardDemo(current);
        });
        store = validateStore(result.store);
      }
    } else {
      const initialStore = {version:4, householdId:null, demoCleared:true, events:[],syncConflicts:[]};
      await diaryRepository.save(initialStore, {initializeOnly:true});
      store = validateStore(await diaryRepository.load(upgradeStore));
    }
    diaryLoaded = true;
  } catch (error) {
    // Never overwrite unreadable saved data or claim it has been saved.
    storageBlocked = true;
    notify('Saved diary could not be opened. Storage may be unavailable; existing data has not been overwritten.');
  }
}

function commit(updateEvents, demoCleared, importedConflicts) {
  // Compute each mutation after the previous save finishes, preserving rapid taps.
  const pending = mutationQueue.then(async () => {
    if (storageBlocked) {notify('Storage is unavailable. Restore browser storage access before making changes.'); return false;}
    let next;
    try {
      ({store:next} = await diaryRepository.transact(saved => {
        const events = typeof updateEvents === 'function' ? updateEvents(saved.events) : updateEvents;
        return validateStore({...saved,demoCleared:demoCleared ?? saved.demoCleared,events,
          syncConflicts:Array.from(new Map([...(importedConflicts || []),...saved.syncConflicts].map(copy => [copy.id,copy])).values()).filter(copy => events.some(event => event.id === copy.id))});
      }));
    }
    catch (error) {notify('Could not save. Browser storage may be full or unavailable. Export a backup.'); return false;}
    store = next; render(); renderHouseholdBinding();
    window.dispatchEvent(new Event('bella-local-save')); return true;
  });
  mutationQueue = pending.catch(() => {});
  return pending;
}

function refreshStore() {
  // Cross-window reads share the queue so they cannot replace a pending local save.
  mutationQueue = mutationQueue.then(async () => {await loadStore(); render(); renderHouseholdBinding();});
}

// Household discovery supplies authorization; sync links an unbound diary.
function renderHouseholdBinding() {
  const userId = window.bellaAuth?.getUser()?.id;
  const discovered = discoveredHousehold?.userId === userId ? discoveredHousehold : null;
  $('household-binding').hidden = !userId;
  const mismatch = discovered && store.householdId !== null && store.householdId !== discovered.id;
  $('binding-status').textContent = mismatch ? 'Household mismatch: this local diary belongs to another household. It will not be rebound; sync is paused.'
    : store.householdId ? 'Local diary linked to this household'
    : 'Local diary will link automatically after household discovery.';
}
if (typeof window !== 'undefined') {
  window.addEventListener('bella-household-discovered',event => {discoveredHousehold = event.detail; renderHouseholdBinding();});
  window.addEventListener('bella-auth-change',() => {
    if (discoveredHousehold?.userId !== window.bellaAuth?.getUser()?.id) discoveredHousehold = null;
    renderHouseholdBinding();
  });
  window.addEventListener('offline',renderHouseholdBinding);
  window.addEventListener('online',renderHouseholdBinding);
}

function filteredEvents(events = activeEvents()) {
  return events.filter(event => activeFilter === 'all' || (activeFilter === 'accidents' ? accident(event) : event.type === activeFilter)).sort((a,b) => b.datetime.localeCompare(a.datetime));
}

function accidentFreeTime(events,now=new Date()) {
  let first=null,lastAccident=null;
  for (const event of events.filter(isToiletingEvent)) {
    const time=Date.parse(event.datetime);
    if (!Number.isFinite(time)||time>now.getTime()) continue;
    first=Math.min(first??time,time);
    if (accident(event)) lastAccident=Math.max(lastAccident??time,time);
  }
  const start=lastAccident??first;
  if (start===null) return {value:'—',aria:'Accident-free time not available'};
  const totalHours=Math.floor((now.getTime()-start)/3600000),days=Math.floor(totalHours/24),hours=totalHours%24;
  return {value:days?`${days}d ${hours}h`:`${hours}h`,aria:`${days?`${days} day${days===1?'':'s'} `:''}${hours} hour${hours===1?'':'s'} accident-free`};
}

function details(event) {
  if (event.type === 'care') return [titleCase(event.careCategory),event.careProduct,event.nextDue?'Next due '+event.nextDue:''].filter(Boolean).join(' · ');
  if (event.type === 'weight') return formatWeight(event.weightKg);
  if (event.type === 'meal') return [event.mealFood, event.mealAmount].filter(Boolean).join(' · ') || 'Meal';
  return [accident(event) ? 'Inside accident' : 'Outside', event.pooConsistency].filter(Boolean).join(' · ');
}

function axisHTML(now = null) {
  const label = now ? (() => {const minute=now.getHours()*60+now.getMinutes(), nearest=Math.round(minute/240)*240;return `<span class="now-axis-label${Math.abs(minute-nearest)<60?' near-tick':''}" data-now-axis-label style="left:${minute/1440*100}%">Now</span>`;})() : '';
  return '<div class="axis-row"><span></span><div class="axis">' + [0,4,8,12,16,20,24].map(hour => `<span style="left:${hour/24*100}%">${pad(hour)}</span>`).join('') + label + '</div></div>';
}

function markHTML(event) {
  const label = `${shortDate(dateOf(event))}, ${event.datetime.slice(11,16)}, ${titleCase(event.type)}, ${details(event)}${event.note ? ', '+event.note : ''}`;
  const inner = `<span class="event-glyph"><span class="symbol ${event.type}"></span>${accident(event) ? '<span class="badge" aria-hidden="true">!</span>' : ''}</span>`;
  return `<button class="event-mark event-mark-${event.type}" data-id="${escapeHTML(event.id)}" style="left:${position(event)}%" aria-label="${escapeHTML(label)}" title="${escapeHTML(label)}">${inner}</button>`;
}

function renderHeader(events, now = new Date(), targetId = 'summary') {
  events=events.filter(isToiletingEvent);
  const stats = statistics(events,now);
  const freeTime=accidentFreeTime(events,now);
  const latestByType=Object.fromEntries(TYPES.map(type=>[type,events.filter(event=>event.type===type).reduce((found,event)=>!found||Date.parse(event.datetime)>Date.parse(found.datetime)?event:found,null)]));
  const elapsedSince = latest => {
    if (!latest) return null;
    const elapsed = (now.getTime()-new Date(latest.datetime).getTime())/60000;
    return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
  };
  const since = type => elapsedSince(latestByType[type]);
  const latestAccident=events.filter(accident).reduce((found,event)=>!found||Date.parse(event.datetime)>Date.parse(found.datetime)?event:found,null);
  const accidentElapsed=elapsedSince(latestAccident);
  const rate7d=stats.accidentRate7d===null?'—':`${stats.accidentRate7d.toFixed(1)} / 24h`;
  const rate7dAria=stats.accidentRate7d===null?'Recent accident rate unavailable; a complete 7-day diary window is not available.':`Recent accident rate: ${stats.accidentRate7d.toFixed(1)} accidents per 24 hours over the last 7 days.`;
  const metrics = [
    {value:new Set(events.map(dateOf)).size,label:'Days tracked',aria:`${new Set(events.map(dateOf)).size} days tracked`},
    {className:'decision-metric',value:compactDuration(since('wee')),accident:since('wee')!==null&&accident(latestByType.wee),description:'Since last wee',median:`Median ${compactDuration(stats.interval)}`,aria:`Time since last wee: ${spokenDuration(since('wee'))}. Median wee interval: ${spokenDuration(stats.interval)}.`},
    {className:'decision-metric desktop-only-metric',value:stats.accidentRate7d===null?'—':stats.accidentRate7d.toFixed(1),description:'Accidents / 24h',median:'Last 7 days',aria:stats.accidentRate7d===null?'Recent accident rate not yet available because fewer than 7 days of diary history have been recorded.':'Recent accident rate: '+stats.accidentRate7d.toFixed(1)+' accidents per 24 hours over the trailing 7 days.'},
    {className:'decision-metric',value:compactDuration(since('poo')),accident:since('poo')!==null&&accident(latestByType.poo),description:'Since last poo',median:`Median ${compactDuration(stats.pooInterval)}`,aria:`Time since last poo: ${spokenDuration(since('poo'))}. Median poo interval: ${spokenDuration(stats.pooInterval)}.`},
    {className:'decision-metric mobile-only-metric',value:compactDuration(accidentElapsed),description:'Since last accident',median:rate7d,aria:`Time since last accident: ${spokenDuration(accidentElapsed)}. ${rate7dAria}`},
    {value:freeTime.value,label:'Accident-free',aria:freeTime.aria}
  ];
  $(targetId).innerHTML = metrics.map(metric => `<div class="metric${metric.className?' '+metric.className:''}" aria-label="${escapeHTML(metric.aria+(metric.accident?' Latest event was an inside accident.':''))}"><strong>${metric.value}${metric.accident?'<i class="accident-example header-accident" aria-hidden="true" title="Latest event was an inside accident">!</i>':''}</strong>${metric.description ? `<span class="metric-description">${escapeHTML(metric.description)}</span><span class="metric-median">${escapeHTML(metric.median)}</span>` : `<span>${escapeHTML(metric.label)}</span>`}</div>`).join('');
}

function bucketDistribution(events, type, trackedDays, binMinutes = activeBinSize, {distinctDays = false} = {}) {
  const bucketCount = Math.ceil(1440/binMinutes);
  const buckets = Array.from({length:bucketCount}, () => ({count:0, dates:new Set()}));
  const matching = events.filter(event => distinctDays ? accident(event) : event.type === type);
  matching.forEach(event => {const bucket = buckets[Math.floor(minutesOf(event)/binMinutes)]; bucket.count++; bucket.dates.add(dateOf(event));});
  const peak = Math.max(0,...buckets.map(bucket => distinctDays ? bucket.dates.size : bucket.count));
  return buckets.map(bucket => ({count:bucket.count, days:bucket.dates.size, percent:matching.length ? Math.round(bucket.count/matching.length*100) : 0, strength:peak ? (distinctDays ? bucket.dates.size : bucket.count)/peak : 0, total:matching.length, diaryDays:trackedDays}));
}

function defaultBinSize(trackedDays) {return trackedDays<=5?120:trackedDays<=8?90:60;}

function bucketTime(minute) {return `${pad(Math.floor(minute/60))}:${pad(minute%60)}`;}

function renderAggregate(events, now = new Date()) {
  events=events.filter(isToiletingEvent);
  const today = localDate(now);
  const cutoff = activeWindow === 'all' ? null : (() => {const day = new Date(`${today}T12:00`); day.setDate(day.getDate() - Number(activeWindow) + 1); return localDate(day);})();
  const windowEvents = activeWindow === 'all' ? events : events.filter(event => dateOf(event) >= cutoff && dateOf(event) <= today);
  const trackedDays = new Set(windowEvents.map(dateOf)).size;
  if (!hasBinSizePreference) activeBinSize = defaultBinSize(trackedDays);
  $('aggregate-bin-size').value = String(activeBinSize);
  const rows = [
    {type:'wee',label:'Wees',className:'wee-buckets'},
    {type:'poo',label:'Poos',className:'poo-buckets'},
    {type:'meal',label:'Meals',className:'meal-buckets'},
    {type:'accidents',label:'Accidents',className:'accident-buckets',distinctDays:true}
  ];
  const windowName = activeWindow === 'all' ? 'all time' : `the last ${activeWindow} days`;
  $('aggregate-count').textContent = `${trackedDays} ${trackedDays === 1 ? 'diary day' : 'diary days'} · ${windowEvents.length} events`;
  const bucketCount = Math.ceil(1440/activeBinSize);
  $('aggregate').innerHTML = axisHTML(now) + rows.map(({type,label,className,distinctDays}) => `<div class="time-row aggregate-row"><div class="date-label">${label}</div><div class="plot bucket-strip ${className}" style="--bucket-count:${bucketCount}">${bucketDistribution(windowEvents,type,trackedDays,activeBinSize,{distinctDays}).map(({count,days,percent,strength,total,diaryDays},index) => {
    const start=index*activeBinSize, end=start+activeBinSize;
    const interval=`${bucketTime(start)}–${bucketTime(end)}`;
    const detail = total ? (distinctDays ? `Seen on ${days} of ${diaryDays} diary days; ${count} recorded accident${count===1?'':'s'}. Shading: ${Math.round(strength*100)}% of this row's busiest time bin` : `${percent}% of recorded ${label.toLowerCase()} (${count} of ${total}); seen on ${days} of ${diaryDays} diary days. Shading: ${Math.round(strength*100)}% of this row's busiest bucket`) : `no recorded ${distinctDays?'accidents':label.toLowerCase()} ${windowName}`;
    const bucketLabel = `${label}, ${interval}, ${windowName}: ${detail}`;
    return `<button class="hour-bucket" style="--strength:${strength}" data-bucket-label="${escapeHTML(bucketLabel)}" aria-label="${escapeHTML(bucketLabel)}" title="${escapeHTML(bucketLabel)}"></button>`;
  }).join('')}<span class="timeline-now aggregate-now" style="left:${currentTimePercent(now)}%" aria-hidden="true"></span></div></div>`).join('');
}

function currentTimePercent(now = new Date()) {return (now.getHours()*60+now.getMinutes())/1440*100;}

function updateNowMarker(now = new Date()) {
  const percent=currentTimePercent(now), minute=now.getHours()*60+now.getMinutes(), nearest=Math.round(minute/240)*240;
  document.querySelectorAll('#aggregate .aggregate-now, #timeline .timeline-now, #today-timeline .timeline-now').forEach(line => {line.style.left=`${percent}%`;});
  document.querySelectorAll('#aggregate [data-now-axis-label], #timeline [data-now-axis-label], #today-timeline [data-now-axis-label]').forEach(label => {label.style.left=`${percent}%`;label.classList.toggle('near-tick',Math.abs(minute-nearest)<60);});
  $('timeline').setAttribute('aria-label',`Toileting history. Current time ${localTime(now)}.`);
  $('today-timeline').setAttribute('aria-label',`Today’s toilet timeline. Current time ${localTime(now)}.`);
}

function renderTimeline(events, allEvents, now = new Date(), targetId = 'timeline', todayOnly = false) {
  events=events.filter(isToiletingEvent);allEvents=allEvents.filter(isToiletingEvent);
  if (todayOnly) {events=events.filter(event=>dateOf(event)===localDate(now)).sort((a,b)=>b.datetime.localeCompare(a.datetime));allEvents=allEvents.filter(event=>dateOf(event)===localDate(now));}
  const target=$(targetId);
  const dates = todayOnly ? [localDate(now)] : [...new Set(allEvents.map(dateOf))].sort().reverse();
  const groups = new Map(dates.map(date => [date,[]]));
  const totals = new Map(dates.map(date => [date,{...Object.fromEntries(TYPES.map(type => [type,0])),accidents:0}]));
  allEvents.forEach(event => {const day=totals.get(dateOf(event));day[event.type]++;if(accident(event))day.accidents++;});
  events.forEach(event => groups.get(dateOf(event)).push(event));
  target.innerHTML = axisHTML(now) + (dates.length ? dates.map(date => {
    const dayEvents = groups.get(date);
    const dayCounts = totals.get(date);
    const summaryLabel = `${dayCounts.wee} ${dayCounts.wee === 1 ? 'wee' : 'wees'}, ${dayCounts.poo} ${dayCounts.poo === 1 ? 'poo' : 'poos'}, ${dayCounts.meal} ${dayCounts.meal === 1 ? 'meal' : 'meals'}, ${dayCounts.accidents} ${dayCounts.accidents === 1 ? 'accident' : 'accidents'}`;
    return `<div class="time-row ${date === localDate(now) ? 'today' : ''}"><div class="date-label"><span class="day-date">${shortDate(date)}</span><span class="day-summary" role="img" aria-label="${summaryLabel}">${TYPES.map(type => `<span class="day-count"><span class="symbol ${type}" aria-hidden="true"></span><span aria-hidden="true">${dayCounts[type]}</span></span>`).join('')}<span class="day-count"><i class="accident-example" aria-hidden="true">!</i><span aria-hidden="true">${dayCounts.accidents}</span></span></span></div><div class="plot"><span class="timeline-now" style="left:${currentTimePercent(now)}%" aria-hidden="true"></span>${dayEvents.slice().reverse().map(event => markHTML(event)).join('')}</div></div>`;
  }).join('') : '<p class="empty">A fresh start for Bella. Tap + Wee, + Poo or + Meal to begin.</p>');
  if (dates.length && !events.length) target.insertAdjacentHTML('beforeend',`<p class="empty">${todayOnly ? 'No toilet or meal entries today yet.' : 'No events match this filter.'}</p>`);
  updateNowMarker(now);
}

function renderTable(events) {
  $('data').innerHTML = events.length ? `<table><thead><tr><th>Date / time</th><th>Type</th><th>Details</th><th class="note-column">Note</th><th><span class="muted">Edit</span></th></tr></thead><tbody>${events.map(event => `<tr data-id="${escapeHTML(event.id)}"><td>${shortDate(dateOf(event))}<br>${event.datetime.slice(11,16)}</td><td>${event.type==='weight'?'<span class="weight-table-symbol" aria-hidden="true">kg</span>':'<span class="symbol '+event.type+'" aria-hidden="true"></span>'}${titleCase(event.type)}</td><td>${escapeHTML(details(event))}${accident(event) ? ' <span class="accident-example" aria-label="Inside accident">!</span>' : ''}<span class="table-note-inline">${escapeHTML(event.note)}</span></td><td class="note-column">${escapeHTML(event.note)}</td><td><button data-id="${escapeHTML(event.id)}" aria-label="Edit ${event.type} on ${escapeHTML(shortDate(dateOf(event)))} at ${event.datetime.slice(11,16)}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No events to show. Try another filter or add an entry.</p>';
}

function intervalObservations(events, type) {
  const series=events.filter(event=>event.type===type);
  const observations=[];
  for (let i=1;i<series.length;i++) {
    const startEvent=series[i-1], endEvent=series[i], minutes=(new Date(endEvent.datetime)-new Date(startEvent.datetime))/60000;
    if (type==='wee' && accident(startEvent)) continue;
    if (minutes>0 && minutes<=24*60) observations.push({metric:type,startEvent,endEvent,completedAt:new Date(endEvent.datetime).getTime(),minutes,accident:accident(endEvent)});
  }
  return observations;
}

function timingObservations(events) {
  const sorted = events.filter(event => isActiveEvent(event) && event.demo !== true).slice().sort((a,b) => a.datetime.localeCompare(b.datetime));
  const observations = {wee:intervalObservations(sorted,'wee'),poo:intervalObservations(sorted,'poo'),'meal-poo':[],'wee-accident':[]};
  const weeAccidents=sorted.filter(event=>event.type==='wee'&&accident(event));
  for (let index=1;index<weeAccidents.length;index++) {
    const startEvent=weeAccidents[index-1],endEvent=weeAccidents[index],completedAt=Date.parse(endEvent.datetime),minutes=(completedAt-Date.parse(startEvent.datetime))/60000;
    if (minutes>0) observations['wee-accident'].push({metric:'wee-accident',startEvent,endEvent,completedAt,minutes,accident:true});
  }
  let mealCandidate=null;
  for (const event of sorted) {
    if (event.type==='meal') {mealCandidate=event;continue;}
    if (event.type!=='poo' || !mealCandidate) continue;
    const minutes=(new Date(event.datetime)-new Date(mealCandidate.datetime))/60000;
    if (minutes>0) {
      if (minutes<=12*60) observations['meal-poo'].push({metric:'meal-poo',startEvent:mealCandidate,endEvent:event,completedAt:new Date(event.datetime).getTime(),minutes,accident:accident(event)});
      mealCandidate=null;
    }
  }
  for (const series of Object.values(observations)) series.sort((a,b)=>a.completedAt-b.completedAt);
  return observations;
}

function trailingMedianObservations(series,calendarDays=null,observationCount=null) {
  let first=0;
  return series.map((item,index)=>{
    let cutoff=item.completedAt-72*3600000;
    if (calendarDays!==null) {
      const day=new Date(item.completedAt);
      day.setHours(0,0,0,0);day.setDate(day.getDate()-calendarDays+1);cutoff=day.getTime();
    }
    if(observationCount!==null){
      const sample=series.slice(Math.max(0,index-observationCount+1),index+1);
      return {item,median:median(sample.map(candidate=>candidate.minutes)),sampleCount:sample.length};
    }
    while(first<index&&series[first].completedAt<cutoff)first++;
    return {item,median:median(series.slice(first,index+1).map(candidate=>candidate.minutes))};
  });
}

function percentileRank(index,count) {return count===1?50:index/(count-1)*100;}

function empiricalPercentilePosition(values,value) {
  return values.length?values.filter(candidate=>candidate<=value).length/values.length*100:null;
}

function isOvernightObservation({startEvent:a,endEvent:b}) {return previousDate(dateOf(b)) === dateOf(a) && minutesOf(a) >= DAY_END && minutesOf(b) <= DAY_START;}
function statistics(events,now=new Date()) {
  events=events.filter(isToiletingEvent);
  const sorted = [...events].sort((a,b) => a.datetime.localeCompare(b.datetime));
  const dates = [...new Set(events.map(dateOf))];
  const observations=timingObservations(events);
  const daytime = observations.wee.filter(({startEvent:a,endEvent:b}) => dateOf(a) === dateOf(b) && minutesOf(a) >= DAY_START && minutesOf(b) <= DAY_END).map(item=>item.minutes);
  const overnight = observations.wee.filter(({startEvent:a,endEvent:b}) => isOvernightObservation({startEvent:a,endEvent:b})).map(item=>item.minutes);
  const firsts = type => dates.map(date => sorted.find(event => event.type === type && dateOf(event) === date)).filter(Boolean).map(minutesOf);
  const meals = sorted.filter(event => event.type === 'meal');
  const mealTimes = [[],[],[]];
  dates.forEach(date => {
    const daily = meals.filter(event => dateOf(event) === date);
    if (daily.length === 3) daily.forEach((meal,index) => mealTimes[index].push(minutesOf(meal)));
  });
  const afterMeal = (type,maxHours) => meals.map(meal => {
    const next = sorted.find(event => event.type === type && new Date(event.datetime) > new Date(meal.datetime));
    return next ? (new Date(next.datetime)-new Date(meal.datetime))/60000 : null;
  }).filter(value => value !== null && value > 0 && value <= maxHours*60);
  const frequency = type => dates.length >= MIN_SAMPLES ? (events.filter(event => type === 'accidents' ? accident(event) : event.type === type).length/dates.length).toFixed(1) : '—';
  const accidentCutoff=now.getTime()-7*24*60*60*1000;
  const accidentPercent = type => {
    const recorded=events.filter(event=>event.type===type&&new Date(event.datetime).getTime()>=accidentCutoff&&new Date(event.datetime).getTime()<=now.getTime());
    return recorded.length ? `${Math.round(recorded.filter(accident).length/recorded.length*100)}%` : '—';
  };
  return {frequency, accidentPercent, accidentRate7d:accidentRate(events,now,168), interval:median(observations.wee.map(item=>item.minutes)), pooInterval:median(observations.poo.map(item=>item.minutes)), weeAccidentGap:median(observations['wee-accident'].map(item=>item.minutes)), daytime:daytime.length >= MIN_SAMPLES ? Math.max(...daytime) : null, overnight:overnight.length >= MIN_SAMPLES ? Math.max(...overnight) : null, firstWee:median(firsts('wee')), firstPoo:median(firsts('poo')), mealTimes:mealTimes.map(median), mealWee:median(afterMeal('wee',6)), mealPoo:median(observations['meal-poo'].map(item=>item.minutes))};
}

function renderStats(events,now=new Date()) {
  const s = statistics(events,now);
  const rate7d=s.accidentRate7d===null?'—':s.accidentRate7d.toFixed(1);
  const groups = [
    ['Frequency', [['Wees / day',s.frequency('wee')],['Poos / day',s.frequency('poo')],['Meals / day',s.frequency('meal')],['Accidents / day',s.frequency('accidents')],['Accidents / 24h (last 7d)',rate7d],['Wee accidents (7 days)',s.accidentPercent('wee')],['Poo accidents (7 days)',s.accidentPercent('poo')],['Accident-free streak',accidentFreeTime(events,now).value]]],
    ['Timing', [['Median wee interval',duration(s.interval)],['Median poo interval',duration(s.pooInterval)],['Median wee accident gap',compactDuration(s.weeAccidentGap)],['Longest daytime gap',duration(s.daytime)],['Longest overnight gap',duration(s.overnight)],['Typical first wee',clockTime(s.firstWee)],['Typical first poo',clockTime(s.firstPoo)],['Typical meals',s.mealTimes.every(v => v !== null) ? s.mealTimes.map(clockTime).join(' · ') : '—']]]
  ];
  $('stats').innerHTML = groups.map(([heading,rows]) => `<div><h3>${heading}</h3>${rows.map(([label,value]) => `<div class="stat-line"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>`).join('');
}

function weightSummary(events) {
  const records=events.filter(event=>event.type==='weight'&&isActiveEvent(event)&&event.demo!==true).slice().sort((a,b)=>a.datetime.localeCompare(b.datetime));
  const latest=records.at(-1)||null,previous=records.at(-2)||null;
  return {records,latest,previous};
}

// Home and Weight share the same latest-record selection and formatting.
function latestWeightHTML(latest) {
  return latest ? `<strong class="latest-weight">${formatWeight(latest.weightKg)}</strong><p class="muted">Recorded <time datetime="${escapeHTML(latest.datetime)}">${shortDate(dateOf(latest))}</time></p>` : '<p class="muted">No weights recorded yet.</p>';
}

function renderWeight(weights) {
  const elapsedDays=weights.previous?(Date.parse(weights.latest.datetime)-Date.parse(weights.previous.datetime))/86400000:0;
  const weightRate=elapsedDays>0?formatWeightRate((weights.latest.weightKg-weights.previous.weightKg)/elapsedDays*7):'—';
  $('home-weight-summary').innerHTML=latestWeightHTML(weights.latest);
  $('weight-summary').innerHTML=latestWeightHTML(weights.latest)+`<div class="stat-line"><span>Average growth rate</span><strong>${weightRate}</strong></div><p class="muted">Change per week between the two latest weighings.</p>`;
  renderWeightChart(weights.records);
}

function renderWeightChart(records) {
  const target=$('weight-chart-plot'), detail=$('weight-point-detail');
  if (!target) return;
  if (!records.length) {target.innerHTML='<p class="empty">No weights recorded yet.</p>';if(detail)detail.textContent='';return;}
  const W=Math.max(320,target.clientWidth||640),H=260,left=58,right=18,top=18,bottom=42,plotW=W-left-right,plotH=H-top-bottom;
  const values=records.map(event=>event.weightKg),min=Math.min(...values),max=Math.max(...values),padding=min===max?Math.max(.25,min*.05):(max-min)*.12;
  let low=Math.max(0,Math.floor(min)),high=Math.ceil(max);
  if(high-low<2){low=Math.max(0,low-1);high=Math.max(high,low+2);}
  const range=high-low||1;
  const firstTime=Date.parse(records[0].datetime),lastTime=Date.parse(records.at(-1).datetime),timeRange=lastTime-firstTime;
  const x=index=>timeRange===0?left+plotW/2:left+(Date.parse(records[index].datetime)-firstTime)/timeRange*plotW;
  const y=value=>top+(high-value)/range*plotH;
  const ticks=[...new Set([low,Math.round((low+high)/2),high])];
  const grid=ticks.map(value=>`<line class="weight-grid" x1="${left}" x2="${W-right}" y1="${y(value)}" y2="${y(value)}"/><text class="weight-axis-label" x="${left-8}" y="${y(value)+4}" text-anchor="end">${value}</text>`).join('');
  const dateLabel=date=>new Date(`${date}T12:00`).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  const dates=[...new Set([0,Math.floor((records.length-1)/2),records.length-1])];
  const xLabels=dates.map(index=>`<text class="weight-axis-label" x="${x(index)}" y="${H-12}" text-anchor="middle">${dateLabel(dateOf(records[index]))}</text>`).join('');
  const points=records.map((event,index)=>{
    const date=chartDate(event.datetime),value=formatWeight(event.weightKg);
    const change=index?event.weightKg-records[index-1].weightKg:null;
    const detail=`Weight · ${value}\n${date}${change===null?'':`\nChange since previous weighing: ${change>0?'+':change<0?'−':''}${formatWeight(Math.abs(change))}`}`;
    return `<g class="weight-point" transform="translate(${x(index)} ${y(event.weightKg)})" ${chartPointAttributes(detail,'#2e503b',`Bella's weight, ${date}: ${value.replace(' kg','')} kilograms. ${detail.replaceAll('\n','. ')}`)}><circle class="weight-hit-area" r="10"/><circle class="weight-point-dot" r="4"/></g>`;
  });
  const line=records.length>1?`<path class="weight-line" d="${records.map((event,index)=>`${index?'L':'M'} ${x(index)} ${y(event.weightKg)}`).join(' ')}"/>`:'';
  target.innerHTML=`<svg class="weight-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Bella's weight trend, kilograms by weighing date"><g>${grid}<line class="weight-axis" x1="${left}" x2="${left}" y1="${top}" y2="${top+plotH}"/><line class="weight-axis" x1="${left}" x2="${W-right}" y1="${top+plotH}" y2="${top+plotH}"/><text class="weight-axis-title" x="14" y="${top+plotH/2}" text-anchor="middle" transform="rotate(-90 14 ${top+plotH/2})">Weight (kg)</text>${xLabels}${line}${points.join('')}</g></svg>`;
  if(detail)detail.textContent='Hover over, tap or focus a point to inspect that weighing.';
}

function chartDate(datetime) {
  return new Date(datetime.slice(0,10)+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
}

function chartTimestamp(datetime) {
  return chartDate(datetime)+' at '+datetime.slice(11,16);
}

function chartPointAttributes(detail,color,label=detail.replaceAll('\n','. ')) {
  return `tabindex="0" role="button" aria-label="${escapeHTML(label)}" data-point-detail="${escapeHTML(detail)}" data-point-color="${color}"`;
}

const CHART_SERIES = {
  wee:{label:'Wee gap',eventType:'wee',symbol:'circle'},
  poo:{label:'Poo gap',eventType:'poo',symbol:'diamond'},
  'meal-poo':{label:'Meal → poo',eventType:'meal',symbol:'triangle'},
  'wee-accident':{label:'Wee accident gap',eventType:'wee',symbol:'accident'},
  'accident-rate':{label:'Accident rate',eventType:'accident-rate',symbol:'rate',filterMetric:'wee-accident'}
};

function chartPointLabel(item) {
  if (item.metric==='accident-rate') {
    const date=new Date(item.completedAt),when=`${date.toLocaleDateString('en-GB',{day:'numeric',month:'short'})} ${localTime(date)}`;
    return `Accident rate\n${when}\n${item.rate.toFixed(1)} accidents / 24h\nTrailing 7 days`;
  }
  const date=shortDate(dateOf(item.endEvent)), time=item.endEvent.datetime.slice(11,16), elapsed=compactDuration(item.minutes);
  if (item.metric==='wee-accident') return `Wee accident gap\n${date} ${time}\n${elapsed}\nPrevious accident ${shortDate(dateOf(item.startEvent))} ${item.startEvent.datetime.slice(11,16)}`;
  const detail=item.metric==='meal-poo'?`Meal → poo\n${date}\nMeal ${item.startEvent.datetime.slice(11,16)}\nPoo ${time}\n${elapsed}`:`${CHART_SERIES[item.metric].label}\n${date} ${time}\n${elapsed}\nPrevious ${item.metric} ${item.startEvent.datetime.slice(11,16)}`;
  return item.accident?detail+'\nEnded in inside accident':detail;
}

function currentWeeAccidentGap(events,now) {
  const nowMs=now.getTime();
  const latest=events.filter(event=>isActiveEvent(event)&&event.demo!==true&&event.type==='wee'&&accident(event))
    .map(event=>({event,time:Date.parse(event.datetime)}))
    .filter(item=>Number.isFinite(item.time)&&item.time<=nowMs)
    .sort((a,b)=>b.time-a.time)[0];
  if(!latest)return null;
  return {metric:'wee-accident-open',event:latest.event,completedAt:nowMs,datetime:localDatetime(now),minutes:(nowMs-latest.time)/60000};
}

function openWeeAccidentLabel(item) {
  const now=new Date(item.completedAt),date=shortDate(localDate(now)),time=localTime(now),lastDate=shortDate(dateOf(item.event)),lastTime=item.event.datetime.slice(11,16);
  return `Current wee accident gap\n${date} ${time}\n${compactDuration(item.minutes)} so far\nLast wee accident: ${lastDate} ${lastTime}\nStill open`;
}

function orderedOpenWeeAccidentLabel(item,completed) {
  const fraction=empiricalPercentilePosition(completed.map(gap=>gap.minutes),item.minutes),longest=Math.max(...completed.map(gap=>gap.minutes));
  const comparison=item.minutes>longest?'Longer than all completed gaps':item.minutes===longest?'At least as long as all completed gaps':fraction===0?'Shorter than all completed gaps':`Longer than ${Math.round(fraction)}% of completed gaps`;
  return `Current wee accident gap\n${compactDuration(item.minutes)} so far\n${comparison}\nStill open; not a completed observation`;
}

function chartMarker(symbol,x,y,size=5) {
  if (symbol==='accident') return `<circle cx="${x}" cy="${y}" r="${size+1}"/><text class="chart-accident-symbol" x="${x}" y="${y+size*.55}" text-anchor="middle" font-size="${size*1.6}">!</text>`;
  if (symbol==='diamond') return `<rect x="${x-size}" y="${y-size}" width="${size*2}" height="${size*2}" transform="rotate(45 ${x} ${y})"/>`;
  if (symbol==='triangle') return `<path d="M ${x} ${y-size-1} L ${x+size+1} ${y+size} L ${x-size-1} ${y+size} Z"/>`;
  return `<circle cx="${x}" cy="${y}" r="${size}"/>`;
}

function resolveMedianLabelPositions(labels,minY,maxY,minGap=20) {
  const sorted=labels.map((label,index)=>({...label,index})).sort((a,b)=>a.y-b.y||a.index-b.index);
  sorted.forEach((label,index)=>{label.labelY=index?Math.max(label.y,sorted[index-1].labelY+minGap):Math.max(minY,Math.min(maxY,label.y));});
  if (sorted.length && sorted[sorted.length-1].labelY>maxY) {
    sorted[sorted.length-1].labelY=maxY;
    for (let index=sorted.length-2;index>=0;index--) sorted[index].labelY=Math.min(sorted[index].labelY,sorted[index+1].labelY-minGap);
  }
  if (sorted.length && sorted[0].labelY<minY) {
    sorted[0].labelY=minY;
    for (let index=1;index<sorted.length;index++) sorted[index].labelY=Math.max(sorted[index].labelY,sorted[index-1].labelY+minGap);
  }
  if (sorted.length) {
    const wanted=sorted.reduce((sum,label)=>sum+label.y,0)/sorted.length, actual=sorted.reduce((sum,label)=>sum+label.labelY,0)/sorted.length;
    const shift=Math.max(minY-sorted[0].labelY,Math.min(maxY-sorted[sorted.length-1].labelY,wanted-actual));
    sorted.forEach(label=>{label.labelY+=shift;});
  }
  return new Map(sorted.map(label=>[label.metric,label]));
}

function placeChartEndpointLabel(point,width,height,geometry,occupied=[]) {
  const minX=geometry.left+2,maxX=geometry.right-width-2,minY=geometry.top+height/2,maxY=geometry.bottom-height/2;
  const xPositions=[maxX,Math.max(minX,maxX-width-6),minX];
  const yPositions=[point.y];
  for(let offset=height+4;offset<=geometry.bottom-geometry.top;offset+=height+4)yPositions.push(point.y-offset,point.y+offset);
  for(const x of [...new Set(xPositions)])for(const rawY of yPositions){
    const y=Math.max(minY,Math.min(maxY,rawY)),candidate={x,y:y-height/2,width,height};
    if(!occupied.some(box=>candidate.x<box.x+box.width&&candidate.x+candidate.width>box.x&&candidate.y<box.y+box.height&&candidate.y+candidate.height>box.y))return {...candidate,centerY:y};
  }
  return {x:maxX,y:Math.max(minY,Math.min(maxY,point.y))-height/2,width,height,centerY:Math.max(minY,Math.min(maxY,point.y))};
}

function chartMedianLabelSVG(metric,value,medianY,labelY,mode,index,geometry,visibleLabel=null,accessibleLabel=null) {
  const text=visibleLabel||compactDuration(value);
  const gutter=mode==='gutter',width=gutter?text.length*7.5+14:Math.max(38,text.length*6+8),height=gutter?24:18;
  let boxX,leader='';
  if (mode==='gutter') {
    boxX=geometry.right+12;
    leader='<line class="chart-median-leader" x1="'+(geometry.right+3)+'" x2="'+boxX+'" y1="'+medianY+'" y2="'+labelY+'"/>';
  } else if (mode==='over-time') {
    boxX=geometry.right-width-2;
    const lineX=boxX-5;
    leader='<line class="chart-median-leader" x1="'+(lineX-4)+'" x2="'+(lineX+2)+'" y1="'+medianY+'" y2="'+medianY+'"/>';
    if (Math.abs(labelY-medianY)>1) leader+='<line class="chart-median-leader" x1="'+lineX+'" x2="'+lineX+'" y1="'+medianY+'" y2="'+labelY+'"/>';
  } else {
    const rightSide=index%2===0;
    boxX=rightSide?geometry.center+10:geometry.center-width-10;
    boxX=Math.max(geometry.left+2,Math.min(geometry.right-width-2,boxX));
    if (Math.abs(labelY-medianY)>1) leader='<line class="chart-median-leader" x1="'+geometry.center+'" x2="'+(rightSide?boxX:boxX+width)+'" y1="'+medianY+'" y2="'+labelY+'"/>';
  }
  const fullLabel=accessibleLabel||CHART_SERIES[metric].label+' median: '+spokenDuration(value), cls=chartSeriesClass(metric);
  const accessible=mode==='over-time'?'role="img" aria-label="'+escapeHTML(fullLabel)+'"':'aria-hidden="true"';
  return '<g class="chart-median-label '+cls+'" data-metric="'+metric+'" data-median-y="'+medianY+'" data-label-y="'+labelY+'" '+accessible+'>'+leader+'<rect x="'+boxX+'" y="'+(labelY-height/2)+'" width="'+width+'" height="'+height+'" rx="4"/><text x="'+(boxX+(gutter?7:4))+'" y="'+(labelY+(gutter?4:3.5))+'">'+escapeHTML(text)+'</text></g>';
}

function chartSeriesClass(metric) {return `chart-series-${metric.replaceAll(' ','-')}`;}

function durationAxisTicks(maxMinutes,limit) {
  const target=maxMinutes/limit;
  const step=[30,60,120,360,720,1440,2880,4320,10080].find(value=>value>=target)||Math.ceil(target/1440)*1440;
  const ticks=Array.from({length:Math.floor(maxMinutes/step)},(_,index)=>(index+1)*step).filter(value=>value<maxMinutes);
  return ticks.length?ticks:[maxMinutes/2];
}

function accidentRateObservations(events,startTime,now=new Date()) {
  const end=now.getTime(),diaryStart=diaryHistoryStart(events,now);
  if(diaryStart===null||!accidentRateWindowAvailable(events,now,168))return [];
  const firstEligible=diaryStart+168*3600000,start=Math.max(Math.min(startTime,end),firstEligible);
  if(start>end)return [];
  const changes=new Set([start,end]);
  events.filter(event=>isActiveEvent(event)&&event.demo!==true&&accident(event)).forEach(event=>{
    const time=Date.parse(event.datetime);
    if(!Number.isFinite(time)||time>end)return;
    if(time>=start)changes.add(time);
    const expiry=time+168*3600000+1;
    if(expiry>start&&expiry<=end)changes.add(expiry);
  });
  return [...changes].sort((a,b)=>a-b).map(completedAt=>({metric:'accident-rate',completedAt,datetime:localDatetime(new Date(completedAt)),rate:accidentRate(events,new Date(completedAt),168)}));
}

function renderTimingChart(events,now=new Date(),carouselOrdered=false) {
  const all=timingObservations(events);
  const durationMetrics=carouselOrdered?['wee','poo']:Object.keys(CHART_SERIES).filter(metric=>metric!=='accident-rate'&&timingMetrics.has(CHART_SERIES[metric].filterMetric||metric));
  const durationSeries=durationMetrics.map(metric=>({metric,items:all[metric]}));
  const durationItems=durationSeries.flatMap(row=>row.items);
  const rateEnabled=timingView==='over-time'&&timingMetrics.has('wee-accident');
  const openGap=!carouselOrdered&&timingMetrics.has('wee-accident')?currentWeeAccidentGap(events,now):null;
  const completedAccidentGaps=all['wee-accident'];
  const showOpenGap=Boolean(openGap)&&(timingView!=='ordered'||completedAccidentGaps.length>0);
  const validEvents=events.filter(event=>isActiveEvent(event)&&event.demo!==true&&isToiletingEvent(event)).map(event=>Date.parse(event.datetime)).filter(time=>Number.isFinite(time)&&time<=now.getTime());
  const startCandidates=[...durationItems.map(item=>item.completedAt),...validEvents];
  const dataStart=startCandidates.length?Math.min(...startCandidates):now.getTime()-72*3600000;
  const rateStart=dataStart>=now.getTime()?now.getTime()-72*3600000:dataStart;
  const rateItems=rateEnabled?accidentRateObservations(events,rateStart,now):[];
  const series=rateEnabled?[...durationSeries,{metric:'accident-rate',items:rateItems}]:durationSeries;
  const items=[...durationItems,...rateItems];
  document.querySelectorAll('[data-chart-filter]').forEach(input=>{input.checked=timingMetrics.has(input.dataset.chartFilter);});
  document.querySelectorAll('[data-chart-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.chartView===timingView)));
  const target=$('timing-chart-plot'), detail=$('timing-point-detail');
  detail.textContent='Hover over, tap or focus a point to inspect its events.';
  if (!durationMetrics.length&&!rateEnabled) {target.innerHTML='<p class="empty">Select a timing series to show.</p>';return;}
  if (!durationItems.length&&!rateItems.length&&!showOpenGap) {target.innerHTML='<p class="empty">Not enough data yet</p>';return;}

  const hasDuration=durationItems.length>0||showOpenGap,hasRate=rateItems.length>0,mixedUnits=hasDuration&&hasRate;
  const width=target.clientWidth||document.querySelector('main').clientWidth;
  const geometry=carouselOrdered?trendGeometry(width):null;
  const W=geometry?.W??Math.max(320,width),H=geometry?.H??430,left=geometry?.L??(W<600?54:76),right=carouselOrdered?80:mixedUnits?(W<600?50:64):(W<600?12:22),top=geometry?.T??24,bottom=geometry?.B??58,plotW=W-left-right,plotH=H-top-bottom;
  const maxMinutes=Math.max(0,...durationItems.map(item=>item.minutes),showOpenGap?openGap.minutes:0),yMax=Math.max(30,maxMinutes*1.1);
  const y=value=>top+plotH*(1-value/yMax);
  const maxRate=Math.max(0,...rateItems.map(item=>item.rate)),rateMax=Math.max(.5,Math.ceil(maxRate));
  // Accident rate uses the usual ascending axis: zero at the bottom, larger
  // rates higher up. Duration metrics keep their own unchanged scale.
  const rateY=value=>top+plotH*(1-value/rateMax);
  const trendData=durationSeries.map(row=>({metric:row.metric,items:row.items,values:timingView==='over-time'?trailingMedianObservations(row.items,null,row.metric==='wee-accident'?5:null):[]}));
  const medianData=trendData.map(row=>({metric:row.metric,value:timingView==='over-time'&&row.metric==='wee-accident'?row.values.at(-1)?.median??null:median(row.items.map(item=>item.minutes))})).filter(row=>row.value!==null).map(row=>({...row,y:y(row.value)}));
  const medianPositions=carouselOrdered
    ?resolveMedianLabelPositions(medianData,top+12,top+plotH-12,28)
    :resolveMedianLabelPositions(medianData,top+10,top+plotH-10);
  const chartRangeItems=showOpenGap?[...items,...validEvents.map(completedAt=>({completedAt})),openGap]:items;
  const minTime=Math.min(...chartRangeItems.map(item=>item.completedAt)), maxTime=Math.max(...chartRangeItems.map(item=>item.completedAt)), sameTime=minTime===maxTime;
  const xMin=timingView==='ordered'?0:(sameTime?minTime-12*3600000:minTime), xMax=timingView==='ordered'?100:(sameTime?maxTime+12*3600000:maxTime);
  const x=value=>left+(value-xMin)/(xMax-xMin)*plotW;
  const yTicks=hasDuration?(maxMinutes<=1440?[30,60,120,240,360,480,720,960,1200,1440].filter(value=>value<maxMinutes):durationAxisTicks(maxMinutes,W<600?3:5)):[];
  if (hasDuration&&maxMinutes>0&&!yTicks.length)yTicks.push(Math.round(maxMinutes/2));
  const rateTicks=hasRate?[0,rateMax/2,rateMax]:[];
  const grid=carouselOrdered?[0,.25,.5,.75,1].map(fraction=>trendGrid(left,W-right,y(yMax*fraction),compactDuration(yMax*fraction))).join(''):hasDuration?yTicks.map(value=>`<line class="chart-grid" x1="${left}" x2="${W-right}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-axis-label y-axis-label" x="${left-10}" y="${y(value)+4}" text-anchor="end">${compactDuration(value).replace(/ 0h$| 00m$/,'')}</text>`).join(''):rateTicks.map(value=>`<line class="chart-grid" x1="${left}" x2="${W-right}" y1="${rateY(value)}" y2="${rateY(value)}"/><text class="chart-axis-label y-axis-label" x="${left-10}" y="${rateY(value)+4}" text-anchor="end">${value.toFixed(1)}</text>`).join('');
  const tickFractions=W<600?[0,.5,1]:[0,.25,.5,.75,1];
  const xTicks=timingView==='ordered'?tickFractions.map(fraction=>({value:fraction*100,label:`${Math.round(fraction*100)}%`})):
    tickFractions.map(fraction=>{const value=xMin+(xMax-xMin)*fraction,date=new Date(value),label=date.toLocaleDateString('en-GB',{day:'numeric',month:'short'}),sameDay=new Date(minTime).toDateString()===new Date(maxTime).toDateString();return {value,label:sameDay?`${localTime(date)}`:label};});
  const xAxis=xTicks.map(tick=>carouselOrdered?trendBottomLabel(x(tick.value),H,tick.label,tick.value===0?'start':tick.value===100?'end':'middle'):`<line class="chart-tick" x1="${x(tick.value)}" x2="${x(tick.value)}" y1="${top+plotH}" y2="${top+plotH+5}"/><text class="chart-axis-label" x="${x(tick.value)}" y="${top+plotH+21}" text-anchor="middle">${escapeHTML(tick.label)}</text>`).join('');
  const axisTitle=timingView==='ordered'?'Position in each metric’s duration distribution':'Completed at';
  const chartParts=[],medianLabelParts=[];
  for (const row of series) {
    if(row.metric==='accident-rate')continue;
    const ordered=timingView==='ordered'?[...row.items].sort((a,b)=>a.minutes-b.minutes||a.completedAt-b.completedAt):row.items;
    const positioned=ordered.map((item,index)=>({item,rank:percentileRank(index,ordered.length),x:timingView==='ordered'?x(percentileRank(index,ordered.length)):x(item.completedAt),y:y(item.minutes)}));
    const seriesClass=chartSeriesClass(row.metric);
    const overallMedian=medianPositions.get(row.metric);
    if (overallMedian) {
      const trendCount=Math.min(row.items.length,5);
      const trendLabel=timingView==='over-time'&&row.metric==='wee-accident'?`Last ${trendCount} median ${compactDuration(overallMedian.value)}`:null;
      const trendAria=trendLabel?`Wee accident gap trend: median of the last ${trendCount} completed gaps, ${spokenDuration(overallMedian.value)}.`:null;
      // Keep the moving-median point clear below its label. Base this on the
      // actual point, not the collision-resolved position of other labels.
      const labelY=trendLabel?Math.max(top+10,overallMedian.y-30):overallMedian.labelY;
      medianLabelParts.push(chartMedianLabelSVG(row.metric,overallMedian.value,overallMedian.y,labelY,carouselOrdered?'gutter':timingView,medianLabelParts.length,{left,right:W-right,center:x(50)},trendLabel,trendAria));
    }
    if (timingView==='over-time') {
      const medians=trendData.find(trend=>trend.metric===row.metric).values.map((trend,index)=>({...positioned[index],median:trend.median}));
      let segment=[];
      const flush=()=>{if(segment.length>1)chartParts.push(`<path class="chart-trend ${seriesClass}" d="${segment.map((point,index)=>`${index?'L':'M'} ${point.x} ${y(point.median)}`).join(' ')}"/>`);segment=[];};
      medians.forEach(point=>{if(point.median===null)flush();else {segment.push(point);chartParts.push(`<circle class="chart-trend-point ${seriesClass}" cx="${point.x}" cy="${y(point.median)}" r="2.5"/>`);}});flush();
    } else if (ordered.length) {
      const med=overallMedian?.value, center=x(50);
      if (positioned.length>1) chartParts.push(`<path class="chart-ordered ${seriesClass}" d="${positioned.map((point,index)=>`${index?'L':'M'} ${point.x} ${point.y}`).join(' ')}"/>`);
      if (ordered.length>=MIN_SAMPLES) chartParts.push(`<g class="chart-reference ${seriesClass}" tabindex="0" role="img" aria-label="${escapeHTML(`${CHART_SERIES[row.metric].label} median: ${spokenDuration(med)}. 50th percentile.`)}"><title>${escapeHTML(`${CHART_SERIES[row.metric].label} median: ${spokenDuration(med)}`)}</title>${chartMarker(CHART_SERIES[row.metric].symbol,center,y(med),6)}</g>`);
    }
    for (const point of positioned) {
      const label=chartPointLabel(point.item), plain=label.replaceAll('\n','. '),symbol=CHART_SERIES[row.metric].symbol;
      const accidentCue=point.item.accident&&row.metric!=='wee-accident'?'<g class="chart-accident-cue" aria-hidden="true"><circle cx="6" cy="-6" r="3.5"/><text x="6" y="-4.2" text-anchor="middle">!</text></g>':'';
      const {item,rank}=point;
      const detail=carouselOrdered?`${CHART_SERIES[row.metric].label} · ${compactDuration(item.minutes)}\nPercentile: ${Number(rank.toFixed(1))}%\nStart: ${chartTimestamp(item.startEvent.datetime)}\nEnd: ${chartTimestamp(item.endEvent.datetime)}\n${item.accident?'Ended in an inside accident':'No accident at end'}`:plain;
      const color=carouselOrdered?(row.metric==='wee'?'#c89925':'#866044'):'';
      chartParts.push(`<g class="chart-point ${seriesClass}" transform="translate(${point.x} ${point.y})" tabindex="0" role="button" aria-label="${escapeHTML(detail.replaceAll('\n','. '))}" data-metric="${row.metric}" data-accident="${item.accident}" data-point-detail="${escapeHTML(detail)}" data-point-color="${color}">${carouselOrdered?'':`<title>${escapeHTML(label)}</title>`}<circle class="chart-hit-area" r="10"/>${chartMarker(symbol,0,0,4)}${accidentCue}</g>`);
    }
  }
  if(rateEnabled&&rateItems.length){
    const positioned=rateItems.map(item=>({item,x:x(item.completedAt),y:rateY(item.rate)}));
    if(positioned.length>1){
      const path=`M ${positioned[0].x} ${positioned[0].y} ${positioned.slice(1).map(point=>`H ${point.x} V ${point.y}`).join(' ')}`;
      chartParts.push(`<path class="chart-trend chart-series-accident-rate chart-accident-rate-line" d="${path}" aria-hidden="true"/>`);
      positioned.slice(1).forEach((point,index)=>{
        const previous=positioned[index],label=chartPointLabel(previous.item),plain=label.replaceAll('\n','. '),accessible=`Accident rate: ${previous.item.rate.toFixed(1)} accidents per 24 hours over the trailing 7 days. Lower rates are better; higher positions indicate higher accident rates.`,hitPath=`M ${previous.x} ${previous.y} H ${point.x} V ${point.y}`;
        chartParts.push(`<path class="chart-accident-rate-hit" d="${hitPath}" tabindex="0" role="button" aria-label="${escapeHTML(accessible)}" data-metric="accident-rate" data-value="${previous.item.rate.toFixed(1)}" data-rate-value="${previous.item.rate}" data-rate-y="${previous.y}" data-point-detail="${escapeHTML(plain)}"><title>${escapeHTML(label)}</title></path>`);
      });
    }
  }
  chartParts.push(...medianLabelParts);
  if(showOpenGap){
    const ordered=timingView==='ordered',completed=completedAccidentGaps,percentile=ordered?empiricalPercentilePosition(completed.map(gap=>gap.minutes),openGap.minutes):null;
    const pointX=x(ordered?percentile:now.getTime()),pointY=y(openGap.minutes),detail=ordered?orderedOpenWeeAccidentLabel(openGap,completed):openWeeAccidentLabel(openGap),accessible=ordered?`Current open wee accident gap: ${spokenDuration(openGap.minutes)} so far. ${detail.split('\n')[2]}. Still open and excluded from the completed distribution.`:`Current wee accident gap: ${spokenDuration(openGap.minutes)} so far. Last wee accident ${shortDate(dateOf(openGap.event))} ${openGap.event.datetime.slice(11,16)}. This interval is still open and is not a completed gap.`;
    const label=ordered?`Current ${compactDuration(openGap.minutes)}`:compactDuration(openGap.minutes),labelWidth=label.length*(W<600?4.8:5.8)+8,labelHeight=15;
    let labelX,labelY,labelAnchor;
    if(!ordered&&mixedUnits){
      // The right margin reserved for the secondary rate axis also provides a
      // compact home for the live gap duration, outside the plotting area.
      labelX=W-right+(W<600?5:10);labelAnchor='start';
      const labelLeft=labelX-3,occupied=rateTicks.map(value=>({x:W-right+4,y:rateY(value)-7,width:22,height:14}));
      const candidates=[pointY,pointY-18,pointY+18,pointY-36,pointY+36];
      labelY=Math.max(top+8,Math.min(top+plotH-8,pointY));
      for(const candidate of candidates){const centerY=Math.max(top+8,Math.min(top+plotH-8,candidate)),box={x:labelLeft,y:centerY-labelHeight/2,width:labelWidth,height:labelHeight};if(!occupied.some(other=>box.x<other.x+other.width&&box.x+box.width>other.x&&box.y<other.y+other.height&&box.y+box.height>other.y)){labelY=centerY;break;}}
    }else{
      labelX=Math.max(left+labelWidth+3,Math.min(W-right-4,pointX-8));labelAnchor='end';
      labelY=Math.max(top+10,Math.min(top+plotH-5,pointY<top+28?pointY+15:pointY-11));
    }
    const boxX=labelAnchor==='start'?labelX-3:labelX-labelWidth, textX=labelAnchor==='start'?labelX+1:labelX-4;
    chartParts.push(`<g class="chart-open-accident" transform="translate(${pointX} ${pointY})" tabindex="0" role="button" aria-label="${escapeHTML(accessible)}" data-metric="wee-accident" data-point-detail="${escapeHTML(detail)}"><title>${escapeHTML(detail)}</title><circle class="chart-open-accident-marker" r="7"/><text class="chart-open-accident-symbol" x="0" y="2.8" text-anchor="middle">!</text></g><g class="chart-open-accident-label" aria-hidden="true"><rect x="${boxX}" y="${labelY-labelHeight/2}" width="${labelWidth}" height="${labelHeight}" rx="4"/><text x="${textX}" y="${labelY+3.5}" text-anchor="${labelAnchor}">${escapeHTML(label)}</text></g>`);
  }
  if(rateEnabled&&rateItems.length){
    const current=rateItems[rateItems.length-1],endpoint={x:x(now.getTime()),y:rateY(current.rate)},label=`${current.rate.toFixed(1)} / 24h`,width=Math.max(54,label.length*6+8),height=18,occupied=[...medianPositions.values()].map(item=>({x:W-right-Math.max(38,compactDuration(item.value).length*6+8)-2,y:item.labelY-9,width:Math.max(38,compactDuration(item.value).length*6+8),height:18}));
    if(showOpenGap&&!(timingView==='over-time'&&mixedUnits)){const pointY=y(openGap.minutes),openLabel=`Current ${compactDuration(openGap.minutes)}`,openWidth=openLabel.length*5.8+8,openX=Math.max(left+openWidth+3,Math.min(W-right-4,endpoint.x-8)),openY=Math.max(top+10,Math.min(top+plotH-5,pointY<top+28?pointY+15:pointY-11));occupied.push({x:openX-openWidth,y:openY-10,width:openWidth,height:15});}
    const placed=placeChartEndpointLabel(endpoint,width,height,{left,right:W-right,top,bottom:top+plotH},occupied),detail=`Current accident rate\n${current.rate.toFixed(1)} accidents / 24h\nTrailing 7 days`,accessible=`Current accident rate: ${current.rate.toFixed(1)} accidents per 24 hours over the trailing 7 days.`;
    chartParts.push(`<g class="chart-rate-current-label" tabindex="0" role="button" aria-label="${escapeHTML(accessible)}" data-metric="accident-rate" data-current-x="${endpoint.x}" data-current-y="${endpoint.y}" data-rate-value="${current.rate}" data-point-detail="${escapeHTML(detail)}"><title>${escapeHTML(detail)}</title><line x1="${endpoint.x}" y1="${endpoint.y}" x2="${placed.x+placed.width}" y2="${placed.centerY}"/><rect x="${placed.x}" y="${placed.y}" width="${placed.width}" height="${placed.height}" rx="4"/><text x="${placed.x+4}" y="${placed.centerY+3.5}">${escapeHTML(label)}</text></g>`);
  }
  const ticksY=`<line class="chart-axis" x1="${left}" x2="${left}" y1="${top}" y2="${top+plotH}"/><line class="chart-axis" x1="${left}" x2="${W-right}" y1="${top+plotH}" y2="${top+plotH}"/>${mixedUnits?`<line class="chart-accident-axis" x1="${W-right}" x2="${W-right}" y1="${top}" y2="${top+plotH}"/>${rateTicks.map(value=>`<line class="chart-accident-tick" x1="${W-right-4}" x2="${W-right}" y1="${rateY(value)}" y2="${rateY(value)}"/><text class="chart-axis-label chart-accident-axis-label" x="${W-right+6}" y="${rateY(value)+4}">${value.toFixed(1)}</text>`).join('')}<text class="chart-axis-title chart-accident-axis-title" x="${W-10}" y="${top+plotH/2}" text-anchor="middle" transform="rotate(90 ${W-10} ${top+plotH/2})">Accidents / 24h · higher worse</text>`:''}${hasRate&&!hasDuration?`<text class="chart-axis-title chart-rate-left-title" x="14" y="${top+plotH/2}" text-anchor="middle" transform="rotate(-90 14 ${top+plotH/2})">Accidents / 24h · higher worse</text>`:''}`;
  const hasQualifiedDistribution=series.some(row=>row.items.length>=MIN_SAMPLES);
  const orderedIqrBand=timingView==='ordered'&&hasQualifiedDistribution?`<rect class="chart-iqr-band" x="${x(25)}" y="${top}" width="${x(75)-x(25)}" height="${plotH}" aria-hidden="true"/>`:'';
  const axes=carouselOrdered?xAxis:`${ticksY}${xAxis}<text class="chart-axis-title" x="${left+plotW/2}" y="${H-8}" text-anchor="middle">${axisTitle}</text>`;
  target.innerHTML=`<svg class="${carouselOrdered?'trend-svg timing-svg':'timing-svg'}" viewBox="0 0 ${W} ${H}" role="group" aria-label="${timingView==='ordered'?'Ordered timing observations and distributions':hasRate?'Timing observations and recent accident rate over time':'Timing observations over time'}" data-left-max="${hasDuration?yMax:rateMax}"${hasRate?` data-rate-max="${rateMax}"`:''}><g>${orderedIqrBand}${grid}${axes}${chartParts.join('')}</g></svg>`;
}

function render(now=new Date()) {
  const allEvents = activeEvents(), events = filteredEvents(allEvents);
  document.querySelectorAll('[data-page]').forEach(button => {
    const selected = button.dataset.page === activePage;
    button.setAttribute('aria-selected',String(selected)); button.tabIndex = selected ? 0 : -1;

  });
  for (const page of ['home','toileting','care','weight','data']) $(`${page}-page`).hidden = activePage !== page;
  renderHeader(allEvents,now); renderHeader(allEvents,now,'toileting-summary'); renderAggregate(allEvents,now);
  renderTimeline(allEvents.slice().sort((a,b)=>b.datetime.localeCompare(a.datetime)),allEvents,now);
  renderTimeline(allEvents,allEvents,now,'today-timeline',true);
  renderCare(allEvents,now); renderTable(events); renderStats(allEvents,now); renderWeight(weightSummary(allEvents));
  if (activePage==='toileting') {renderTimingChart(allEvents,now);renderTrends(allEvents,now);}
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.filter === activeFilter)));
}

function selectPage(page) {
  activePage = page;
  render();
}

async function quickAdd(type, location = 'outside') {
  const event = {id:uniqueId(),type,datetime:localDatetime(new Date()),note:'', ...eventMetadata()};
  if (type === 'meal') {event.mealFood = ''; event.mealAmount = '';}
  else {event.location = location; if (type === 'poo') event.pooConsistency = 'Normal';}
  const visible = activePage !== 'data' || activeFilter === 'all' || activeFilter === type || (activeFilter === 'accidents' && accident(event));
  if (await commit(events => [...events,event])) notify(`${location === 'inside' && type !== 'meal' ? 'Inside '+type : titleCase(type)} saved at ${event.datetime.slice(11,16)}${visible ? '' : ' · hidden by current filter'}`);
}

function editorFields() {
  const type = $('event-form').elements.type.value;
  $('location-field').hidden = type === 'meal' || type === 'weight' || type === 'care'; $('consistency-field').hidden = type !== 'poo'; $('meal-fields').hidden = type !== 'meal';
  $('care-fields').hidden=type !== 'care';
  $('weight-field').hidden = type !== 'weight'; $('event-form').elements.weightKg.required = type === 'weight';
}

function openEditor(id = null) {
  const event = id ? activeEvents().find(event => event.id === id) : null;
  if (id && !event) return;
  editingId = id;
  const form = $('event-form'); form.reset();
  const data = event || {type:'wee',datetime:localDatetime(new Date()), location:'outside',pooConsistency:'Normal'};
  for (const key of ['type','location','pooConsistency','mealFood','mealAmount','weightKg','careCategory','careProduct','nextDue','note']) if (data[key] != null) form.elements[key].value = data[key];
  form.elements.date.value = dateOf(data); form.elements.time.value = data.datetime.slice(11,16);
  $('editor-title').textContent = id ? 'Edit entry' : 'Custom entry'; $('delete-event').hidden = !id;
  editorFields(); $('editor').showModal();
}

async function saveEditor(event) {
  event.preventDefault();
  const form = $('event-form'), value = key => form.elements[key].value;
  const entry = {id:editingId || uniqueId(),type:value('type'),datetime:`${value('date')}T${value('time')}`,note:value('note'), ...eventMetadata()};
  if (entry.type === 'care') {entry.careCategory=value('careCategory');entry.careProduct=value('careProduct');entry.nextDue=value('nextDue')||null;}
  else if (entry.type === 'weight') entry.weightKg = Number(value('weightKg'));
  else if (entry.type === 'meal') {entry.mealFood = value('mealFood'); entry.mealAmount = value('mealAmount');}
  else {entry.location = value('location'); if (entry.type === 'poo') entry.pooConsistency = value('pooConsistency');}
  // Preserve existing creation metadata and accepted sync baseline.
  const existing = editingId ? activeEvents().find(event => event.id === editingId) : null;
  if (editingId && !existing) {notify('This entry is no longer active.'); return;}
  if (existing) {entry.createdAt = existing.createdAt; entry.serverVersion = existing.serverVersion; entry.syncBaseMutationId = existing.syncBaseMutationId; if (existing.demo) entry.demo = true;}
  try {validateEvents([entry]);} catch (error) {notify(error.message); return;}
  const id = editingId;
  if (await commit(events => id ? events.map(event => event.id === id && isActiveEvent(event) ? {...entry, createdAt:event.createdAt, serverVersion:event.serverVersion, syncBaseMutationId:event.syncBaseMutationId} : event) : [...events,entry])) {$('editor').close(); notify('Entry saved');}
}

function download(filename,content,type) {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),10000);
}

function exportJSON() {download(`bellas-diary-${localDate(new Date())}.json`,JSON.stringify({version:2,exportedAt:new Date().toISOString(),demoCleared:store.demoCleared,events:store.events,...(store.syncConflicts.length ? {syncConflicts:store.syncConflicts} : {})},null,2),'application/json');}

function exportCSV() {
  const keys = ['id','datetime','date','time','type','location','pooConsistency','mealFood','mealAmount','weightKg','note','careCategory','careProduct','nextDue'];
  // Guard against spreadsheet formula execution while retaining a readable text value.
  const cell = value => {let s = String(value ?? ''); if (/^[\s]*[=+@-]/.test(s)) s = "'"+s; return '"'+s.replace(/"/g,'""')+'"';};
  const lines = [keys.join(','), ...[...activeEvents()].sort((a,b) => b.datetime.localeCompare(a.datetime)).map(event => keys.map(key => cell(key === 'date' ? dateOf(event) : key === 'time' ? event.datetime.slice(11,16) : event[key])).join(','))];
  download(`bellas-diary-${localDate(new Date())}.csv`,'\uFEFF'+lines.join('\r\n'),'text/csv;charset=utf-8');
}

async function importJSON(file) {
  if (!file) return;
  try {
    if (file.size > 10*1024*1024) throw new Error('Please choose a JSON backup smaller than 10 MB.');
    const data = JSON.parse(await file.text());
    if (!data || ![1,2].includes(data.version)) throw new Error('Please choose a version 1 or 2 Bella’s Diary JSON backup.');
    const restored = discardDemo(data.version === 1 ? upgradeStore({...data, demoCleared:true}) : validateStore({...data,version:4,householdId:store.householdId,syncConflicts:data.syncConflicts || [],events:data.events?.map(event => ({...event,serverVersion:event.serverVersion === undefined ? null : event.serverVersion,syncBaseMutationId:event.syncBaseMutationId === undefined ? null : event.syncBaseMutationId}))}));
    const events = restored.events, count = events.filter(isActiveEvent).length;
    if (!confirm(`Import ${count} events? This REPLACES all ${activeEvents().length} current entries. Export a backup first if you want to keep them.`)) return;
    if (await commit(events,restored.demoCleared,restored.syncConflicts)) notify(`Imported ${count} events`);
  } catch (error) {notify(`Import failed: ${error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message}`);}
  finally {$('import-file').value = '';}
}

function connectChartTooltips() {
  const plots=['trend-plot','timing-chart-plot','weight-chart-plot'].map($);
  const pointSelector='[data-point-detail]';
  const tooltip=document.createElement('div'),ring=document.createElement('div');
  tooltip.className='chart-tooltip';
  ring.className='chart-tooltip-ring';
  for(const element of [tooltip,ring]){
    element.hidden=true;
    element.setAttribute('aria-hidden','true');
    document.body.append(element);
  }
  let selected=null,mode=null,pointerType='mouse',svgCache=null;

  function anchor(point,matrix=point.ownerSVGElement.getScreenCTM()){
    const transform=point.transform?.baseVal;
    if(matrix&&transform?.numberOfItems){
      const {e,f}=transform.getItem(0).matrix;
      return new DOMPoint(e,f).matrixTransform(matrix);
    }
    const rect=point.getBoundingClientRect();
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  }

  function hide(){
    selected=null;mode=null;
    tooltip.hidden=ring.hidden=true;
  }

  function position(){
    if(!selected?.isConnected||!selected.getClientRects().length){hide();return;}
    const {x,y}=anchor(selected),viewport=window.visualViewport;
    const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
    const width=viewport?.width??innerWidth,height=viewport?.height??innerHeight;
    if(x<left||x>left+width||y<top||y>top+height){tooltip.hidden=ring.hidden=true;return;}
    tooltip.hidden=ring.hidden=false;
    tooltip.style.maxWidth=Math.min(280,width-16)+'px';
    const box=tooltip.getBoundingClientRect();
    const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
    tooltip.style.left=clamp(x-box.width/2,left+8,left+width-box.width-8)+'px';
    tooltip.style.top=clamp(y-box.height-14>=top+8?y-box.height-14:y+14,top+8,top+height-box.height-8)+'px';
    ring.style.left=x+'px';
    ring.style.top=y+'px';
  }

  function show(point,source){
    if(!point){hide();return;}
    if(point===selected&&source===mode&&!tooltip.hidden)return;
    selected=point;mode=source;
    const [title,...lines]=point.dataset.pointDetail.split('\n');
    const heading=document.createElement('strong');
    heading.textContent=title;
    tooltip.replaceChildren(heading,document.createTextNode(lines.length?'\n'+lines.join('\n'):''));
    const color=point.dataset.pointColor||'var(--green)';
    tooltip.style.setProperty('--point-color',color);
    ring.style.setProperty('--point-color',color);
    position();
  }

  function nearest(event,radius){
    const svg=event.target.closest?.('svg.trend-svg,svg.timing-svg,svg.weight-svg');
    if(!svg)return null;
    if(svgCache?.svg!==svg)svgCache={svg,points:[...svg.querySelectorAll(pointSelector)]};
    const matrix=svg.getScreenCTM();
    let closest=null,limit=radius*radius;
    for(const point of svgCache.points){
      if(!point.transform?.baseVal.numberOfItems)continue;
      const {x,y}=anchor(point,matrix),distance=(x-event.clientX)**2+(y-event.clientY)**2;
      if(distance<limit){closest=point;limit=distance;}
    }
    return closest||event.target.closest(pointSelector);
  }

  document.addEventListener('pointerdown',event=>{pointerType=event.pointerType;},{passive:true});
  document.addEventListener('pointermove',event=>{
    if(event.pointerType!=='mouse'||mode==='tap')return;
    const point=nearest(event,12);
    if(point||mode==='hover')show(point,'hover');
  },{passive:true});
  document.addEventListener('pointerout',event=>{if(mode==='hover'&&!event.relatedTarget)hide();});
  document.addEventListener('click',event=>{
    if(event.detail===0&&event.target.closest(pointSelector)){show(event.target.closest(pointSelector),'focus');return;}
    if((event.pointerType||pointerType)!=='mouse'){show(nearest(event,24),'tap');return;}
    if(mode==='tap')hide();
  });
  document.addEventListener('focusin',event=>{
    const point=event.target.closest(pointSelector);
    if(point?.matches(':focus-visible'))show(point,'focus');
    else if(mode==='focus')hide();
  });
  document.addEventListener('focusout',()=>{if(mode==='focus')hide();});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){hide();return;}
    if((event.key==='Enter'||event.key===' ')&&event.target.matches(pointSelector)){
      event.preventDefault();
      show(event.target,'focus');
    }
  });
  window.addEventListener('scroll',()=>{if(mode==='hover')hide();else if(selected)position();},{capture:true,passive:true});
  window.addEventListener('resize',()=>{if(selected)position();},{passive:true});
  new MutationObserver(()=>{
    if(!selected||selected.isConnected)return;
    const oldSvg=selected.ownerSVGElement,plot=plots.find(element=>element.querySelector('svg[aria-label]')?.getAttribute('aria-label')===oldSvg.getAttribute('aria-label'));
    const replacement=mode==='tap'&&plot&&!plot.closest('[hidden]')&&[...plot.querySelectorAll(pointSelector)].find(point=>
      point.dataset.pointDetail===selected.dataset.pointDetail||
      (point.classList.contains('trend-open-accident')&&selected.classList.contains('trend-open-accident')));
    if(replacement)show(replacement,'tap');
    else hide();
  }).observe($('trend-panel').closest('main'),{childList:true,subtree:true});
}

function connectEvents() {
  connectTrends();
  connectChartTooltips();
  try {const savedWindow = localStorage.getItem(WINDOW_KEY); if (['7','14','30','all'].includes(savedWindow)) activeWindow = savedWindow;} catch {}
  // Recalculate the default from the current diary on every load. In-session
  // selector changes still take effect until the next load.
  hasBinSizePreference = false;
  $('aggregate-window').value = activeWindow;
  $('aggregate-bin-size').value = String(activeBinSize);
  $('aggregate-window').addEventListener('change',event => {
    activeWindow = event.target.value;
    try {localStorage.setItem(WINDOW_KEY,activeWindow);} catch {notify('Could not save the pattern window on this device.');}
    renderAggregate(activeEvents());
  });
  $('aggregate-bin-size').addEventListener('change',event => {
    activeBinSize = ['30','60','90','120'].includes(event.target.value) ? Number(event.target.value) : 60;
    hasBinSizePreference = true;
    event.target.value = String(activeBinSize);
    renderAggregate(activeEvents());
  });
  $('timing-chart-controls').addEventListener('click',event=>{
    const view=event.target.closest('[data-chart-view]');
    if (view) {timingView=view.dataset.chartView;renderTimingChart(activeEvents());}
  });
  $('timing-chart-controls').addEventListener('change',event=>{
    const input=event.target.closest('[data-chart-filter]');
    if (!input) return;
    if (input.checked) timingMetrics.add(input.dataset.chartFilter);else timingMetrics.delete(input.dataset.chartFilter);
    renderTimingChart(activeEvents());
  });
  $('more-menu').addEventListener('click',event => {if (event.target.closest('button') && !event.target.closest('#cloud-account')) setTimeout(() => {$('more-menu').open = false;},0);});
  document.querySelectorAll('[data-add]').forEach(button => button.addEventListener('click',() => quickAdd(button.dataset.add,button.dataset.location || 'outside')));
  $('aggregate').addEventListener('click',event => {const bucket = event.target.closest('[data-bucket-label]'); if (bucket) notify(bucket.dataset.bucketLabel);});
  const pageTabs = [...document.querySelectorAll('[data-page]')];
  pageTabs.forEach((button,index) => {
    button.addEventListener('click',() => selectPage(button.dataset.page));
    button.addEventListener('keydown',event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? pageTabs.length-1 : (index+(event.key==='ArrowRight'?1:-1)+pageTabs.length)%pageTabs.length;
      selectPage(pageTabs[next].dataset.page); pageTabs[next].focus();
    });
  });
  $('custom').addEventListener('click',() => openEditor());
  for(const id of ['care-timeline','care-due','home-care-items']) $(id).addEventListener('click',event=>{const target=event.target.closest('[data-care-source]');if(target)showCareProjection(target.dataset.careSource);});
  $('care-timeline').addEventListener('focusin',event=>{const target=event.target.closest('[data-care-source]');if(target){selectedCareSource=target.dataset.careSource;renderCareDetail();}});
  $('adjust-care-due').addEventListener('click',()=>{openEditor(selectedCareSource);$('event-form').elements.nextDue.focus();});
  $('complete-care').addEventListener('click',()=>{const source=activeEvents().find(e=>e.id===selectedCareSource);if(!source)return;openEditor();$('event-form').elements.type.value='care';$('event-form').elements.careCategory.value=source.careCategory;editorFields();});
  $('record-care').addEventListener('click',()=>{openEditor();$('event-form').elements.type.value='care';editorFields();});
  $('record-weight').addEventListener('click',() => {
    openEditor(); $('event-form').elements.type.value = 'weight'; editorFields(); $('event-form').elements.weightKg.focus();
  });
  document.querySelectorAll('[data-event-filters]').forEach(filters => filters.addEventListener('click',event => {const button = event.target.closest('[data-filter]'); if (button) {activeFilter = button.dataset.filter; render();}}));
  for (const id of ['today-timeline','timeline','data','care-history','care-timeline']) $(id).addEventListener('click',event => {const entry = event.target.closest('[data-id]'); if (entry) openEditor(entry.dataset.id);});
  $('event-form').elements.type.addEventListener('change',editorFields);
  $('event-form').addEventListener('submit',saveEditor);
  for (const id of ['close-editor','cancel-editor']) $(id).addEventListener('click',() => $('editor').close());
  $('delete-event').addEventListener('click',async () => {const id = editingId; if (id && confirm('Delete this entry?') && await commit(events => {const now = new Date().toISOString(); return events.map(event => event.id === id && isActiveEvent(event) ? {...event, updatedAt:now, deletedAt:now, mutationId:uniqueId()} : event);})) {$('editor').close(); notify('Entry deleted');}});
  $('export-json').addEventListener('click',exportJSON); $('export-csv').addEventListener('click',exportCSV);
  $('import-json').addEventListener('click',() => $('import-file').click());
  $('import-file').addEventListener('change',event => importJSON(event.target.files[0]));
  diaryRepository.subscribe(refreshStore);
  window.addEventListener('focus',refreshStore);
  document.addEventListener('visibilitychange',() => {if (!document.hidden) refreshStore();});
  // Refresh today's counts when the local calendar date changes while open.
  let lastDate = localDate(new Date());
  setInterval(() => {const now = new Date(), date = localDate(now); if (date !== lastDate) {lastDate = date; render(now);} else {const events=activeEvents();renderHeader(events,now);renderHeader(events,now,'toileting-summary');if(activePage==='toileting'){renderStats(events,now);renderTimingChart(events,now);renderTrends(events,now);}updateNowMarker(now);}},60000);
}

const RULES = '<p>Statistics use the entire diary, independently of the view filter, except accident percentages: these use the rolling last 7 days. Each percentage divides inside accidents by all recorded wees or poos in that period. Frequencies divide totals by the number of dates with entries and need at least three tracked dates. A dash means there is not enough data.</p><p>The primary accident rate uses the trailing 7 days, normalized to accidents per 24 hours. It appears only after the diary has a full 7-day history window and updates as events age out. The median wee accident gap in Toileting statistics and Ordered view is the overall historical median; the Over-time trend is the median of the last 5 completed gaps.</p><p>Accident-free time shows completed days and hours since the latest recorded inside wee or poo, or since the first diary entry if no accident is recorded. It measures time since recorded events, not proof that unrecorded time was accident-free. Future entries are excluded.</p><p>Intervals use actual elapsed minutes between consecutive wees and poos; zero-length gaps and gaps over 24 hours are excluded. Wee intervals start only at an outdoor wee; an inside accident can end the interval but never starts another. Daytime gaps have both endpoints on the same day between 06:00 and 22:00. Overnight gaps run from 22:00 or later to 06:00 or earlier on the next date. Other gaps count only towards the overall median. Interval medians and longest gaps need three qualifying examples.</p><p>Wee accident gap measures elapsed time between consecutive indoor wee accidents. It has no 24-hour upper cutoff because longer accident-free periods are meaningful. Its Over-time trend uses the median of up to the last 5 completed gaps, requiring at least three observations. Ordinary trends retain their preceding 72-hour median. All selected series share one duration axis. Use the checkboxes to compare any combination of series.</p><p>First-event times use a median of at least three days. Typical meals are the medians of the first, second and third meals on days with exactly three meals; each needs three days. Meal-to-toilet medians use the next wee within 6 hours or the first poo after the most recent unpaired meal within 12 hours; each poo is used at most once. At least three qualifying examples are required. These are diary heuristics.</p>';

async function setupOffline() {
  if (!('serviceWorker' in navigator)) {$('offline-status').textContent = 'Offline caching is unavailable in this browser.'; return;}
  try {
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    const update = () => {$('offline-status').textContent = navigator.onLine ? 'Ready for offline use · saved on this device' : 'Offline · entries still save on this device';};
    update(); window.addEventListener('online',update); window.addEventListener('offline',update);
  } catch (error) {$('offline-status').textContent = 'Offline caching unavailable. Serve over HTTPS or localhost.';}
}

async function initialiseApp() { $('rules').innerHTML = RULES; await loadStore(); connectEvents(); render(); renderHouseholdBinding(); setupOffline(); window.dispatchEvent(new Event('bella-diary-ready')); }
if (typeof document !== 'undefined') initialiseApp();
