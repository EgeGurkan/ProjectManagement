/**
 * ProjectManagement – Google Sheets / Apps Script arka ucu (Kule · ATOM · TUTOM)
 *
 * Kurulum: ProjectManagement tablosunda Uzantılar → Apps Script → bu dosyanın içeriğini Code.gs yerine yapıştırın →
 * Dağıt → Dağıtımları yönet → mevcut dağıtımı düzenle → “Yeni sürüm” → Dağıt.
 * (Mevcut dağıtım düzenlenirse Web App adresi değişmez; uygulama aynı adresle çalışmaya devam eder.)
 * Yürütme: “Ben” · Erişimi olanlar: “Herkes”.
 *
 * Her yerleşke ayrı kayıt ve ayrı görev sekmesi kullanır:
 *   Info sekmesi:  key | data_json | updated_at | updated_by
 *     state        → Kule   (eski sürümle uyumlu)
 *     state_atom   → ATOM
 *     state_tutom  → TUTOM
 *   Görev sekmeleri: “Görev-Kule”, “Görev-Atom”, “Görev-Tutom”
 *   Sürüm notları:   Info sekmesindeki “changelog” satırı (yoksa “Changelogs” sekmesi)
 *
 * Uç noktalar (GET, JSONP için callback=…):
 *   ?action=load&key=state_atom          → {ok,key,state,data_json,updated_at,changelog}
 *   ?action=changelog                    → {ok,changelog:[…]}
 *   ?action=save_b64&key=…&b64=…         → küçük kayıt (base64url JSON: {data_json,updated_at,updated_by})
 *   ?action=save_chunk&key=…&id&idx&total&b64 → büyük kayıt parça parça
 * POST ?action=save&key=… gövde: {data_json, updated_at, updated_by, tasks:[…]}
 */
var KEYS = { state: 'Görev-Kule', state_atom: 'Görev-Atom', state_tutom: 'Görev-Tutom' };
var CELL_MAX = 45000; // bir hücreye sığan güvenli karakter sayısı; daha büyük kayıtlar komşu sütunlara bölünür

function doGet(e) { return respond_(e, handle_(e && e.parameter || {}, null)); }
function doPost(e) {
  var p = (e && e.parameter) || {}, body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  return respond_(e, handle_(p, body));
}

function handle_(p, body) {
  var action = String(p.action || (body && body.action) || 'load');
  var key = normKey_(p.key || (body && body.key));
  try {
    if (action === 'changelog') return { ok: true, changelog: readChangelog_() };
    if (action === 'save' && body) {
      var dj = body.data_json || body.value || (body.state ? JSON.stringify(body.state) : '');
      if (!dj) return { ok: false, error: 'empty' };
      var at = saveState_(key, dj, body.updated_at, body.updated_by);
      if (Array.isArray(body.tasks)) writeTasks_(key, body.tasks);
      return { ok: true, key: key, updated_at: at };
    }
    if (action === 'save_b64') {
      var o = JSON.parse(b64dec_(p.b64));
      var at2 = saveState_(key, o.data_json, o.updated_at, o.updated_by);
      writeTasksFromState_(key, o.data_json);
      return { ok: true, key: key, updated_at: at2 };
    }
    if (action === 'save_chunk') {
      var cache = CacheService.getScriptCache(), id = 'pm_' + p.id, total = +p.total, idx = +p.idx;
      cache.put(id + '_' + idx, String(p.b64 || ''), 600);
      if (idx < total - 1) return { ok: true, part: idx };
      var all = '';
      for (var i = 0; i < total; i++) { var part = cache.get(id + '_' + i); if (part == null) return { ok: false, error: 'missing_part_' + i }; all += part; }
      var o2 = JSON.parse(b64dec_(all));
      var at3 = saveState_(key, o2.data_json, o2.updated_at, o2.updated_by);
      writeTasksFromState_(key, o2.data_json);
      return { ok: true, key: key, updated_at: at3 };
    }
    // load
    var rec = readState_(key);
    var st = {}; try { st = JSON.parse(rec.data_json || '{}'); } catch (err2) {}
    return { ok: true, key: key, state: st, data_json: rec.data_json || '', updated_at: rec.updated_at || '', changelog: readChangelog_() };
  } catch (err3) {
    return { ok: false, key: key, error: String(err3 && err3.message || err3) };
  }
}

function normKey_(k) { k = String(k || 'state'); return KEYS.hasOwnProperty(k) ? k : 'state'; }
function respond_(e, obj) {
  var cb = e && e.parameter && e.parameter.callback, txt = JSON.stringify(obj);
  if (cb && /^[\w$.]+$/.test(cb)) return ContentService.createTextOutput(cb + '(' + txt + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(txt).setMimeType(ContentService.MimeType.JSON);
}
function b64dec_(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  return Utilities.newBlob(Utilities.base64Decode(s)).getDataAsString('UTF-8');
}
function sheet_(name, header) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) sh.appendRow(header); }
  return sh;
}
function infoSheet_() { return sheet_('Info', ['key', 'data_json', 'updated_at', 'updated_by']); }
function findRow_(sh, key) {
  var last = sh.getLastRow(); if (last < 1) return 0;
  var keys = sh.getRange(1, 1, last, 1).getValues();
  for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === key) return i + 1;
  return 0;
}
function readState_(key) {
  var sh = infoSheet_(), r = findRow_(sh, key); if (!r) return {};
  var row = sh.getRange(r, 1, 1, Math.max(4, sh.getLastColumn())).getValues()[0];
  var dj = String(row[1] || '');
  var m = /^__parts:(\d+)$/.exec(dj);
  if (m) { dj = ''; for (var i = 0; i < +m[1]; i++) dj += String(row[4 + i] || ''); }
  return { data_json: dj, updated_at: row[2] ? String(row[2]) : '', updated_by: row[3] };
}
function saveState_(key, dj, at, by) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = infoSheet_(), r = findRow_(sh, key) || (sh.getLastRow() + 1);
    at = at || new Date().toISOString();
    var parts = [];
    if (dj.length > CELL_MAX) { for (var i = 0; i < dj.length; i += CELL_MAX) parts.push(dj.slice(i, i + CELL_MAX)); }
    var old = sh.getLastColumn(); if (old > 4) sh.getRange(r, 5, 1, old - 4).clearContent();
    sh.getRange(r, 1, 1, 4).setValues([[key, parts.length ? '__parts:' + parts.length : dj, at, by || '']]);
    if (parts.length) sh.getRange(r, 5, 1, parts.length).setValues([parts]);
    return at;
  } finally { lock.releaseLock(); }
}
function writeTasksFromState_(key, dj) {
  try {
    var st = JSON.parse(dj || '{}'), rows = [];
    var floors = st.floors || {};
    Object.keys(floors).forEach(function (k) {
      (floors[k].tasks || []).forEach(function (t) {
        rows.push({ key: k, floor: k, floorName: floors[k].name || '', id: t.id, title: t.title, desc: t.desc || '', status: t.status, priority: t.priority,
          disc: t.disc || '', start: t.start || '', due: t.due || '', assignee: t.assignee || '', tags: (t.tags || []).join(', '),
          checklist: (t.checklist || []).length ? (t.checklist.filter(function (c) { return c.done; }).length + '/' + t.checklist.length) : '',
          updated: t.updated ? new Date(t.updated).toISOString() : '' });
      });
    });
    writeTasks_(key, rows);
  } catch (e) {}
}
function writeTasks_(key, tasks) {
  var head = ['Kule', 'Kat', 'Kat Adı', 'Görev Başlığı', 'Açıklama', 'Durum', 'Öncelik', 'Disiplin', 'Başlangıç', 'Bitiş', 'Atanan', 'Etiketler', 'Alt Görev', 'Güncelleme'];
  var sh = sheet_(KEYS[key], head);
  sh.clearContents(); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  if (!tasks.length) return;
  var vals = tasks.map(function (t) { return [t.tower || t.key, t.floor || '', t.floorName || '', t.title, t.desc, t.status, t.priority, t.disc, t.start, t.due, t.assignee, t.tags, t.checklist, t.updated]; });
  sh.getRange(2, 1, vals.length, head.length).setValues(vals);
}
function readChangelog_() {
  var rec = readState_('changelog'); if (rec.data_json) { try { return JSON.parse(rec.data_json); } catch (e) {} }
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Changelogs'); if (!sh || sh.getLastRow() < 2) return [];
  var all = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  var h = all[0].map(function (x) { return String(x).toLowerCase().trim(); });
  var col = function (names, def) { for (var i = 0; i < h.length; i++) if (names.indexOf(h[i]) >= 0) return i; return def; };
  var four = h.length <= 4;
  var cV = col(['version', 'versiyon', 'sürüm', 'surum'], 0), cD = col(['date', 'tarih'], 1), cC = col(['commit'], four ? -1 : 2),
      cT = col(['title', 'başlık', 'baslik'], four ? 2 : 3), cN = col(['notes', 'notlar', 'açıklama', 'aciklama'], four ? 3 : 4);
  return all.slice(1).filter(function (r) { return r[cV] || r[cT]; }).map(function (r) {
    var d = r[cD] instanceof Date ? Utilities.formatDate(r[cD], 'Europe/Istanbul', 'yyyy-MM-dd') : String(r[cD] || '');
    return { version: String(r[cV]), date: d, commit: cC >= 0 ? String(r[cC] || '') : '', title: String(r[cT] || ''),
      notes: String(r[cN] || '').split(/\n/).map(function (s) { return s.replace(/^\s*•\s*/, '').trim(); }).filter(String) };
  });
}
