/**
 * ProjectManagement – Google Sheets / Google Drive Bulut Senkronizasyon Web Uygulaması (v1.6)
 * Kule · ATOM · TUTOM: her yerleşkenin verisi ayrı kayıtta ve ayrı görev sekmesinde tutulur.
 *   Info sekmesi:  key | data_json | updated_at | updated_by
 *     state_kule → Kule · state_atom → ATOM · state_tutom → TUTOM · changelog → sürüm notları
 *   Görev sekmeleri: Görev-Kule · Görev-Atom · Görev-Tutom
 *   Sürüm notları:   Changelogs
 * İstemci tüm isteklerde key=state_kule|state_atom|state_tutom gönderir; key gönderilmezse (veya eski istemcilerden “state” gelirse) Kule (state_kule) kullanılır.
 */
const KV_PRIMARY = 'Info';
const KV_LEGACY = 'Untitled';
const TASK_SHEETS = { state_kule: 'Görev-Kule', state_atom: 'Görev-Atom', state_tutom: 'Görev-Tutom' };
const CHANGELOG_SHEET = 'Changelogs';

const STATUS_TR = { todo: 'Yapılacak', doing: 'Devam Ediyor', waiting: 'Beklemede', done: 'Tamamlandı' };
const PRIO_TR = { low: 'Düşük', med: 'Orta', high: 'Yüksek', urgent: 'Acil' };
const DISC_TR = { mimari: 'Mimari', insaat: 'İnşaat', elektrik: 'Elektrik', mekanik: 'Mekanik', bakim: 'Bakım-Onarım', yonetim: 'Yönetim', guvenlik: 'Güvenlik', temizlik: 'Temizlik', bt: 'Bilgi Teknolojileri', diger: 'Diğer' };
const SPACE_TR = { 'A-CARSI': 'Çarşı', 'A-B1': '-1 Kat · Yemekhane', 'A-ODITORYUM': 'Oditoryum', 'A-OTOPARK': 'Açık Otopark · EV Şarj', 'A-B4': '-4 Otopark · EV Şarj', 'A-PEYZAJ': 'Peyzaj · Açık Alan' };
const SITE_TOWERS = { AT: 'ATOM', TA: 'TUTOM A Blok', TB: 'TUTOM B Blok', TC: 'TUTOM C Blok', TD: 'TUTOM D Blok', TE1: 'TUTOM E1 Blok', TE2: 'TUTOM E2 Blok', TE3: 'TUTOM E3 Blok' };

const REV_STATUS = { 'Yapılacak': 'todo', 'Devam Ediyor': 'doing', 'Beklemede': 'waiting', 'Tamamlandı': 'done' };
const REV_PRIO = { 'Düşük': 'low', 'Orta': 'med', 'Yüksek': 'high', 'Acil': 'urgent' };
const REV_DISC = { 'Mimari': 'mimari', 'İnşaat': 'insaat', 'Elektrik': 'elektrik', 'Mekanik': 'mekanik', 'Bakım-Onarım': 'bakim', 'Yönetim': 'yonetim', 'Güvenlik': 'guvenlik', 'Temizlik': 'temizlik', 'Bilgi Teknolojileri': 'bt', 'Diğer': 'diger' };
const REV_SPACE = { 'Çarşı': 'A-CARSI', '-1 Kat · Yemekhane': 'A-B1', 'Oditoryum': 'A-ODITORYUM', 'Açık Otopark · EV Şarj': 'A-OTOPARK', '-4 Otopark · EV Şarj': 'A-B4', 'Peyzaj · Açık Alan': 'A-PEYZAJ' };

function normKey_(k) { k = String(k || 'state_kule'); if (k === 'state') k = 'state_kule'; return TASK_SHEETS.hasOwnProperty(k) ? k : 'state_kule'; }

function getKvSheet_(ss) {
  let sh = ss.getSheetByName(KV_PRIMARY);
  if (!sh) {
    const legacy = ss.getSheetByName(KV_LEGACY) || ss.getSheetByName('Yedek');
    if (legacy) {
      try { legacy.setName(KV_PRIMARY); } catch (err) { }
      sh = legacy;
    } else {
      sh = ss.insertSheet(KV_PRIMARY, 0);
    }
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(['key', 'data_json', 'updated_at', 'updated_by']);
    sh.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#162238').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function upsertKv_(ss, key, dataJson, updatedAt, updatedBy) {
  const sh = getKvSheet_(ss);
  const last = sh.getLastRow();
  if (last >= 2) {
    const keys = sh.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === key) {
        sh.getRange(i + 2, 1, 1, 4).setValues([[key, dataJson, updatedAt, updatedBy]]);
        return;
      }
    }
  }
  sh.appendRow([key, dataJson, updatedAt, updatedBy]);
}

function towerAndFloor_(key) {
  let m = /^K([123])-(-?\d+)$/.exec(key);
  if (m) {
    const no = parseInt(m[2], 10);
    return { tower: 'Kule ' + m[1], floor: (m[1] === '1' && no === 0) || (m[1] !== '1' && no === -1) ? 'Giriş' : (m[1] !== '1' && no === 0 ? 'Ara Kat (Asma Kat)' : no + '. Kat') };
  }
  m = /^(AT|TA|TB|TC|TD|TE1|TE2|TE3)-(-?\d+)$/.exec(key);
  if (m) { const no = parseInt(m[2], 10); return { tower: SITE_TOWERS[m[1]], floor: no === 0 ? 'Zemin' : no + '. Kat' }; }
  return { tower: 'Ortak Alanlar', floor: SPACE_TR[key] || key };
}

function extractFlatTasksFromState_(stateObj) {
  const out = [];
  const floors = (stateObj && stateObj.floors) || {};
  Object.keys(floors).sort().forEach(key => {
    const fd = floors[key];
    if (!fd || !Array.isArray(fd.tasks)) return;
    const tf = towerAndFloor_(key);
    fd.tasks.forEach(t => {
      if (!t || !t.title) return;
      const cl = Array.isArray(t.checklist) ? t.checklist : [];
      out.push({
        tower: tf.tower, floor: tf.floor, floorName: fd.name || '', title: t.title || '', desc: t.desc || '',
        status: STATUS_TR[t.status] || t.status || '', priority: PRIO_TR[t.priority] || t.priority || '', disc: DISC_TR[t.disc] || t.disc || '',
        start: t.start || '', due: t.due || '', assignee: t.assignee || '', tags: Array.isArray(t.tags) ? t.tags.join(', ') : '',
        checklist: cl.length ? cl.filter(c => c && c.done).length + '/' + cl.length : '', updated: t.updated ? new Date(t.updated).toISOString() : ''
      });
    });
  });
  return out;
}

// Yalnızca Kule (state): Info kaydı boşsa görev sekmesinden katları geri kur (eski davranış)
function reconstructFloorsFromTasksSheet_(ss) {
  const sh = ss.getSheetByName(TASK_SHEETS.state_kule) || ss.getSheetByName('Görevler');
  if (!sh || sh.getLastRow() < 2) return {};
  const vals = sh.getDataRange().getValues();
  const floors = {};
  vals.slice(1).forEach((r, idx) => {
    const tw = String(r[0] || '').trim(), fl = String(r[1] || '').trim(), title = String(r[3] || '').trim();
    if (!title) return;
    let key = REV_SPACE[fl] || '';
    const tm = /^Kule\s*([123])$/i.exec(tw);
    if (tm) {
      const tid = tm[1];
      let no = 1;
      if (/giriş/i.test(fl)) no = tid === '1' ? 0 : -1;
      else if (/ara\s*kat|asma/i.test(fl)) no = 0;
      else { const nm = /(-?\d+)/.exec(fl); if (nm) no = parseInt(nm[1], 10); }
      key = 'K' + tid + '-' + no;
    } else if (!key && fl) {
      key = fl.indexOf('-') > 0 ? fl : 'A-CARSI';
    }
    if (!key) return;
    if (!floors[key]) floors[key] = { name: String(r[2] || ''), color: '', owner: '', desc: '', tasks: [], notes: [] };
    floors[key].tasks.push({
      id: 'sh_' + idx + '_' + title.slice(0, 8).replace(/\W/g, ''), title: title, desc: String(r[4] || ''),
      status: REV_STATUS[String(r[5] || '').trim()] || String(r[5] || 'todo').trim() || 'todo',
      priority: REV_PRIO[String(r[6] || '').trim()] || String(r[6] || 'med').trim() || 'med',
      disc: REV_DISC[String(r[7] || '').trim()] || '',
      start: r[8] instanceof Date ? Utilities.formatDate(r[8], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(r[8] || '').slice(0, 10),
      due: r[9] instanceof Date ? Utilities.formatDate(r[9], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(r[9] || '').slice(0, 10),
      assignee: String(r[10] || ''), tags: String(r[11] || '').split(',').map(s => s.trim()).filter(Boolean), checklist: [],
      created: Date.now(), updated: r[13] ? (new Date(r[13]).getTime() || Date.now()) : Date.now()
    });
  });
  return floors;
}

const TASK_HEAD0 = { 'Görev-Kule': 'Kule', 'Görev-Atom': 'Atom', 'Görev-Tutom': 'Tutom' };
function syncTasksTable_(ss, tasks, sheetName) {
  if (!Array.isArray(tasks)) return;
  let sh = ss.getSheetByName(sheetName);
  if (!sh) sh = ss.insertSheet(sheetName);
  sh.clearContents();
  const rows = [[TASK_HEAD0[sheetName] || 'Kule', 'Kat', 'Kat Adı', 'Görev Başlığı', 'Açıklama', 'Durum', 'Öncelik', 'Disiplin', 'Başlangıç', 'Bitiş', 'Atanan', 'Etiketler', 'Alt Görev', 'Güncelleme']];
  tasks.forEach(t => {
    rows.push([t.tower || '', t.floor || '', t.floorName || '', t.title || '', t.desc || '', t.status || '', t.priority || '', t.disc || '',
      t.start || '', t.due || '', t.assignee || '', t.tags || '', t.checklist || '', t.updated || '']);
  });
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sh.getRange(1, 1, 1, rows[0].length).setFontWeight('bold').setBackground('#162238').setFontColor('#ffffff');
  sh.setFrozenRows(1);
}

function ensureChangelogSheet_(ss) {
  let sh = ss.getSheetByName(CHANGELOG_SHEET) || ss.getSheetByName('Changelog');
  if (!sh) {
    sh = ss.insertSheet(CHANGELOG_SHEET);
    sh.appendRow(['Versiyon', 'Tarih', 'Commit', 'Başlık', 'Sürüm Notları']);
    sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#162238').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function fmtCellDate_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz || 'Europe/Istanbul', 'yyyy-MM-dd');
  return String(v || '');
}

function readChangelogs_(ss) {
  const sh = ensureChangelogSheet_(ss);
  const tz = ss.getSpreadsheetTimeZone() || 'Europe/Istanbul';
  const vals = sh.getDataRange().getValues();
  return vals.slice(1).filter(r => r[0] || r[2] || r[3]).map(r => {
    const four = r.length <= 4 || (!r[4] && String(r[3] || '').indexOf('•') >= 0);
    return {
      version: String(r[0] || '').replace(/^﻿/, ''), date: fmtCellDate_(r[1], tz), commit: four ? '' : String(r[2] || ''),
      title: String(four ? r[2] || '' : r[3] || ''),
      notes: String(four ? r[3] || '' : r[4] || '').split(/\n/).map(s => s.replace(/^\s*•\s*/, '').trim()).filter(Boolean)
    };
  });
}

function respond_(obj, e) {
  const json = JSON.stringify(obj);
  const cb = e && e.parameter && e.parameter.callback ? String(e.parameter.callback).replace(/[^a-zA-Z0-9_$.]/g, '') : '';
  if (cb) return ContentService.createTextOutput(cb + '(' + json + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function saveStatePayload_(ss, body, key) {
  key = normKey_(key || body.key);
  const nowIso = body.updated_at || new Date().toISOString();
  const who = body.updated_by || 'Kullanıcı';
  const stateJson = typeof body.data_json === 'string'
    ? body.data_json
    : JSON.stringify(body.state || body.data || { floors: body.floors || {}, activity: body.activity || [], reminders: body.reminders || [], team: body.team || [] });
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    upsertKv_(ss, key, stateJson, nowIso, who);
    let stateObj = null;
    try { stateObj = JSON.parse(stateJson); } catch (err) { }
    const tasks = Array.isArray(body.tasks) ? body.tasks : extractFlatTasksFromState_(stateObj);
    syncTasksTable_(ss, tasks, TASK_SHEETS[key]);
    return { ok: true, key: key, updated_at: nowIso, tasks_count: tasks.length, info_sheet: KV_PRIMARY, tasks_sheet: TASK_SHEETS[key] };
  } finally { lock.releaseLock(); }
}

function decodeB64Utf8_(b64) {
  const std = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
  return Utilities.newBlob(Utilities.base64Decode(std)).getDataAsString('UTF-8');
}

function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const p = (e && e.parameter) || {};
  const action = p.action || '';
  const sh = getKvSheet_(ss);
  if (action === 'ping') return respond_({ ok: true, ts: new Date().toISOString(), sheet: ss.getName(), info_tab: sh.getName(), keys: Object.keys(TASK_SHEETS) }, e);
  if (action === 'save_b64' && p.b64) return respond_(saveStatePayload_(ss, JSON.parse(decodeB64Utf8_(p.b64)), p.key), e);
  if (action === 'save_chunk' && p.id && p.b64 != null) {
    const cache = CacheService.getScriptCache();
    const idx = parseInt(p.idx || '0', 10), total = parseInt(p.total || '1', 10);
    cache.put('kc_' + p.id + '_' + idx, String(p.b64), 300);
    if (idx < total - 1) return respond_({ ok: true, chunk: idx, waiting: true }, e);
    let joined = '';
    for (let i = 0; i < total; i++) {
      const part = cache.get('kc_' + p.id + '_' + i);
      if (part == null) return respond_({ ok: false, error: 'missing_chunk_' + i }, e);
      joined += part;
    }
    return respond_(saveStatePayload_(ss, JSON.parse(decodeB64Utf8_(joined)), p.key), e);
  }
  if (action === 'changelog' || p.key === 'changelog') return respond_({ ok: true, changelog: readChangelogs_(ss) }, e);

  const key = normKey_(p.key);
  const vals = sh.getDataRange().getValues();
  const map = {}, meta = {};
  vals.slice(1).forEach(r => {
    if (r[0]) { map[String(r[0])] = r[1]; meta[String(r[0])] = { updated_at: r[2] ? String(r[2]) : '', updated_by: r[3] ? String(r[3]) : '' }; }
  });
  let stateObj = { floors: {}, activity: [], reminders: [] };
  if (map[key]) { try { stateObj = JSON.parse(map[key]); } catch (err) { } }
  if (key === 'state_kule' && (!stateObj.floors || Object.keys(stateObj.floors).length === 0)) {
    const fromTasks = reconstructFloorsFromTasksSheet_(ss);
    if (Object.keys(fromTasks).length > 0) stateObj.floors = fromTasks;
  }
  return respond_({ ok: true, key: key, state: stateObj, data_json: JSON.stringify(stateObj), updated_at: (meta[key] && meta[key].updated_at) || '', changelog: readChangelogs_(ss) }, e);
}

function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rawBody = (e && e.parameter && e.parameter.payload) || (e && e.postData && e.postData.contents) || '{}';
  const body = JSON.parse(rawBody);
  const nowIso = body.updated_at || new Date().toISOString();
  const who = body.updated_by || 'Kullanıcı';
  if (body.action === 'updateChangelog' || body.key === 'changelog') {
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const sh = ensureChangelogSheet_(ss);
    sh.clearContents();
    const out = [['Versiyon', 'Tarih', 'Commit', 'Başlık', 'Sürüm Notları']];
    rows.forEach(r => {
      const notes = Array.isArray(r.notes) ? r.notes.map(n => '• ' + n).join('\n') : String(r.notes || '');
      out.push([r.version || '', r.date || '', r.commit || '', r.title || '', notes]);
    });
    sh.getRange(1, 1, out.length, 5).setValues(out);
    sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#162238').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    upsertKv_(ss, 'changelog', JSON.stringify(rows), nowIso, who);
    return respond_({ ok: true, count: rows.length }, e);
  }
  return respond_(saveStatePayload_(ss, body, (e && e.parameter && e.parameter.key) || body.key), e);
}
