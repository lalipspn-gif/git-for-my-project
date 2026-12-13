/* ===== 1) ใส่ค่าจาก Supabase: Project Settings → API ===== */
const SUPABASE_URL = 'https://weahywzmabrsdktmuofl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_z61c5wbT7KFW-ohJPcyPpw_wC8hP4wN'; // ใช้ anon (public) key เท่านั้น ห้ามใช้ service_role

// persistSession = จำการล็อกอินไว้ในเครื่อง เปิดเว็บใหม่ก็ยังเข้าได้เลย
let db = null;
try {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY,
    {auth: {persistSession: true, autoRefreshToken: true, storage: window.localStorage}});
} catch (err) { console.error('Supabase init failed:', err); }
if (!db) { // โหลดไลบรารีไม่ได้ → ใช้ตัวแทน เพื่อให้หน้าเว็บยังสลับหน้าได้ และแจ้งผู้ใช้
  const bad = async () => ({data: null, error: {message: 'offline'}});
  db = {auth: {onAuthStateChange: cb => setTimeout(() => cb('INITIAL_SESSION', null), 0), signInWithPassword: bad, signUp: bad, signOut: bad},
    rpc: bad, from: () => ({select: bad}), storage: {from: () => ({})}};
  window.addEventListener('load', () => setTimeout(() => toast('เชื่อมต่อ Supabase ไม่ได้ ลองกด Ctrl+Shift+R หรือตรวจอินเทอร์เน็ต'), 300));
}
const BUCKET = 'memories';
const DOMAIN = '@memories.app'; // อีเมลสมมติ (ผู้ใช้ใช้แค่ชื่อกับรหัสผ่าน) ไม่มีการส่งอีเมลจริง
const $ = s => document.querySelector(s);
const esc = s => (s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const asEmail = u => u.trim().toLowerCase() + DOMAIN;
const fmtD = d => new Date(d + 'T00:00').toLocaleDateString('th-TH', {day:'numeric', month:'short', year:'numeric'});
const fmtT = m => new Date(m.created_at).toLocaleString('th-TH', {day:'numeric', month:'short', year:'2-digit', hour:'2-digit', minute:'2-digit'})
  + (new Date(m.updated_at) - new Date(m.created_at) > 60000 ? ' · แก้ไขแล้ว' : '');
const ratio = p => { const m = (p || '').match(/_(\d+)x(\d+)\.jpg$/); return m ? `${m[1]}/${m[2]}` : '4/3'; };
const tagClass = t => 'c' + ([...(t || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 4);

let user = null, items = [], urls = {}, profiles = {}, tagFilter = '', space = {};
let started = false, lastUid = null, authView = 'intro', editing = null, poll = null;

/* ===== pixel art (แถวคือครึ่งซ้าย แล้วสะท้อนเป็นครึ่งขวา) ===== */
const I = '#4B3F7C', SK = '#FFE3D3', CH = '#FFB0C8';
const ART = {
  camera: {full:true, pal:{o:I,p:'#FFA8C5',l:'#9CC4F5'}, rows:['...oooo...','oooooooooo','oppppppppo','oppooooppo','oppolloppo','oppolloppo','oppooooppo','oppppppppo','oooooooooo']},
  lock:   {full:true, pal:{o:I,l:'#C9B8F5'}, rows:['..oooo..','.o....o.','.o....o.','oooooooo','ollllllo','olloollo','ollllllo','oooooooo']},
  letter: {full:true, pal:{o:I,y:'#FFF0B5',p:'#FF9DBB'}, rows:['oooooooooo','ooyyyyyyoo','oyooyyooyo','oyyyooyyyo','oyyyppyyyo','oyyyyyyyyo','oooooooooo']},
  heart:   {pal:{o:I,p:'#FF9DBB'}, rows:['.oo..','opppo','opppp','opppp','.oppp','..opp','...op','....o']},
  sparkle: {pal:{y:'#E8B93A'}, odd:true, rows:['...y','..yy','yyyy','..yy','...y']},
  boy: {pal:{o:I,k:'#2E2A4F',s:SK,e:I,c:CH,m:I,n:'#4C5FA8',w:'#fff',l:'#B8A6F2'}, rows:[
    '...ooooo','..okkkkk','.okkkkkk','.okkkkkk','.okkssss','.oksssss','.osessss','.osessss','.oscsssm','.ossssss','..osssss',
    '...ooooo','..onwwll','.onnnwwl','.onnnnnw','.onnnnnw','.onnnnnn','.onnnnnn','..onnnnn','..onnno.','..onnno.','..ooooo.']},
  girl: {pal:{o:I,h:'#8A5A44',p:'#FFA8C5',y:'#FFD66B',s:SK,e:I,c:CH,m:I,w:'#fff',g:'#7FCB8B'}, rows:[
    '...ooooo','..ohhhhh','.ohhhhhh','.ohpyphh','.ohhssss','.ohsssss','.osessss','.osessss','.oscsssm','.ossssss','..osssss',
    '...ooooo','..owwwww','.owwwwww','.owwwppp','.owwwwgg','.owwwwww','owwwwwww','owwwwwww','owwwwwww','owwwwwww','oooooooo']}
};
function pix(name, s = 4) {
  const a = ART[name], w = Math.max(...a.rows.map(r => r.length));
  const rows = a.rows.map(r => { if (a.full) return r.padEnd(w, '.'); const h = r.padEnd(w, r.slice(-1)); return h + [...(a.odd ? h.slice(0, -1) : h)].reverse().join(''); });
  let rects = '';
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (a.pal[c]) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${a.pal[c]}"/>`; }));
  const W = rows[0].length, H = rows.length;
  return `<svg class="pix" viewBox="0 0 ${W} ${H}" width="${W*s}" height="${H*s}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
const couple = s => pix('girl', s) + pix('heart', Math.max(2, s - 3)) + pix('boy', s);
document.querySelectorAll('[data-pix]').forEach(el => {
  const s = +el.dataset.s || 4;
  el.innerHTML = el.dataset.pix === 'couple' ? couple(s) : pix(el.dataset.pix, s);
});

/* ===== toast + error ใต้ช่อง (ไม่ใช้ popup ของเบราว์เซอร์) ===== */
let tt;
function toast(m) {
  const t = $('#toast'); t.textContent = m; t.classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2800);
}
const need = (id, ok, msg) => { $('#' + id).closest('label').querySelector('.ferr').textContent = ok ? '' : msg; return !!ok; };
document.addEventListener('input', e => { const f = e.target.closest('label')?.querySelector('.ferr'); if (f) f.textContent = ''; });
function armed(btn) { // ปุ่มอันตราย: กดครั้งแรกเปลี่ยนเป็น "กดอีกครั้งเพื่อยืนยัน"
  if (btn.dataset.on) return true;
  const t = btn.textContent; btn.dataset.on = 1; btn.textContent = 'กดอีกครั้งเพื่อยืนยัน'; btn.classList.add('danger');
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.on; btn.textContent = t; btn.classList.remove('danger'); } }, 4000);
  return false;
}

/* ===== หน้าจอ + การล็อกอิน ===== */
const show = id => {
  ['intro', 'gate', 'signup', 'pair', 'greet', 'app'].forEach(v => $('#' + v).hidden = v !== id);
  document.body.classList.toggle('in-app', id === 'app'); window.scrollTo(0, 0);
};
const swap = v => { authView = v; show(v); document.querySelectorAll('.err,.ferr').forEach(x => x.textContent = ''); };
$('#goLogin').onclick = () => swap('gate');
$('#goSignup').onclick = $('#toSignup').onclick = async () => {
  swap('signup');
  const {data} = await db.rpc('signup_open');
  $('#suBtn').disabled = data === false;
  if (data === false) $('#signupError').textContent = 'ห้องเต็มแล้ว ตอนนี้สร้างบัญชีใหม่ไม่ได้';
};
$('#toLogin').onclick = () => swap('gate');

db.auth.onAuthStateChange((_e, session) => {
  const uid = session?.user?.id ?? null;
  user = session?.user ?? null;
  if (started && uid === lastUid) return; // ไม่ทำซ้ำตอนรีเฟรชโทเคน/กลับมาที่แท็บ
  started = true; lastUid = uid;
  setTimeout(route, 0); // ห้าม await supabase ใน callback นี้โดยตรง
});
async function route() {
  if (!user) { clearInterval(poll); items = []; urls = {}; profiles = {}; $('#grid').innerHTML = ''; return show(authView); }
  const {data} = await db.rpc('space_status');
  space = data || {};
  if (space.state === 'owner' || space.state === 'partner') {
    show('app'); renderKey(); load();
    clearInterval(poll); poll = setInterval(pollSpace, 20000);
  } else { renderPair(); show('pair'); }
}

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  $('#loginError').textContent = '';
  const u = $('#username').value.trim(), p = $('#password').value;
  const a = need('username', /^[A-Za-z0-9_]{3,20}$/.test(u), 'กรอกชื่อผู้ใช้ (อังกฤษ ตัวเลข _ 3-20 ตัว)');
  const b = need('password', p.length >= 6, 'กรอกรหัสผ่านอย่างน้อย 6 ตัว');
  if (!(a && b)) return;
  const {error} = await db.auth.signInWithPassword({email: asEmail(u), password: p});
  if (error) { $('#loginError').textContent = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'; return; }
  toast('เข้าสู่ระบบสำเร็จ');
};
$('#signupForm').onsubmit = async e => {
  e.preventDefault();
  const err = $('#signupError'), btn = $('#suBtn'); err.textContent = '';
  const u = $('#suUser').value.trim(), p = $('#suPass').value;
  const a = need('suUser', /^[A-Za-z0-9_]{3,20}$/.test(u), 'ใช้อังกฤษ ตัวเลข _ ความยาว 3-20 ตัว');
  const b = need('suPass', p.length >= 6, 'รหัสผ่านต้องมีอย่างน้อย 6 ตัว');
  const c = need('suPass2', p === $('#suPass2').value, 'รหัสผ่านสองช่องไม่ตรงกัน');
  if (!(a && b && c)) return;
  btn.disabled = true;
  const {data, error} = await db.auth.signUp({email: asEmail(u), password: p});
  btn.disabled = false;
  if (error) { err.textContent = /already|registered/i.test(error.message) ? 'ชื่อนี้มีคนใช้แล้ว' : 'สร้างบัญชีไม่ได้ในตอนนี้ (ห้องอาจเต็มแล้ว)'; return; }
  if (data.user?.identities?.length === 0) { err.textContent = 'ชื่อนี้มีคนใช้แล้ว'; return; }
  if (!data.session) {
    const {error: e2} = await db.auth.signInWithPassword({email: asEmail(u), password: p});
    if (e2) { err.textContent = /confirm/i.test(e2.message) ? 'สร้างบัญชีแล้ว แต่ Supabase ยังเปิด Confirm email อยู่ ให้ปิดก่อนแล้วล็อกอินใหม่' : 'สร้างบัญชีแล้ว ลองกลับไปล็อกอินอีกครั้ง'; return; }
  }
  toast('สร้างบัญชีสำเร็จ'); // จากนั้นระบบพาไปหน้าตั้ง/ใส่รหัสลับอัตโนมัติ
};
$('#logoutBtn').onclick = $('#pairOut').onclick = async () => { authView = 'gate'; await db.auth.signOut(); toast('ออกจากระบบแล้ว'); };

/* ===== หน้าตั้ง/ใส่รหัสลับของห้อง ===== */
function renderPair() {
  const s = space.state;
  const T = {
    create: ['ตั้งรหัสลับของห้อง', 'ตั้งรหัสลับ (6 ตัวขึ้นไป) แล้วบอกให้อีกคนรู้ เขาต้องกรอกรหัสนี้ถึงจะเข้ามาดูความทรงจำได้ คนนอกจะมองไม่เห็นอะไรเลย', 'สร้างห้อง'],
    join: ['ใส่รหัสลับของห้อง', 'ขอรหัสลับจากคนที่สร้างห้อง กรอกถูกแล้วจะเห็นข้อความที่เขาฝากไว้ ก่อนเข้าหน้าความทรงจำ', 'เข้าห้อง'],
    full: ['ห้องนี้เต็มแล้ว', 'มีสมาชิกครบสองคนแล้ว จะเข้าได้อีกเมื่อเจ้าของห้องยกเลิกรหัสเดิมและตั้งรหัสใหม่', 'ตรวจอีกครั้ง'],
    closed: ['ห้องปิดรับอยู่', 'เจ้าของห้องยกเลิกรหัสไว้ ยังไม่ได้ตั้งรหัสใหม่ รอเขาตั้งรหัสแล้วค่อยกลับมากรอ', 'ตรวจอีกครั้ง']
  }[s] || ['โหลดสถานะห้องไม่สำเร็จ', 'ลองรีเฟรชหน้านี้อีกครั้ง', 'ตรวจอีกครั้ง'];
  $('#pairTitle').textContent = T[0]; $('#pairText').textContent = T[1]; $('#pairBtn').textContent = T[2];
  $('#pairCodeRow').hidden = !(s === 'create' || s === 'join');
  $('#pairGreetRow').hidden = s !== 'create';
  $('#pairCode').value = ''; $('#pairGreet').value = '';
  document.querySelectorAll('#pairForm .err,#pairForm .ferr').forEach(x => x.textContent = '');
}
$('#pairForm').onsubmit = async e => {
  e.preventDefault();
  const s = space.state, btn = $('#pairBtn'), err = $('#pairError'); err.textContent = '';
  if (s !== 'create' && s !== 'join') return route();
  const code = $('#pairCode').value.trim();
  if (!need('pairCode', code.length >= 6, 'รหัสต้องมีอย่างน้อย 6 ตัว')) return;
  btn.disabled = true;
  if (s === 'create') {
    const {error} = await db.rpc('create_space', {p_code: code, p_greeting: $('#pairGreet').value.trim()});
    btn.disabled = false;
    if (error) { err.textContent = 'สร้างห้องไม่สำเร็จ อาจมีคนสร้างไปแล้ว ลองรีเฟรชหน้า'; return; }
    toast('สร้างห้องสำเร็จ ส่งรหัสให้อีกคนได้เลย'); return route();
  }
  const {data, error} = await db.rpc('join_space', {p_code: code});
  btn.disabled = false;
  const st = data?.status;
  if (error || !st) { err.textContent = 'เข้าห้องไม่สำเร็จ ลองใหม่อีกครั้ง'; return; }
  if (st !== 'ok') { err.textContent = {wrong: 'รหัสไม่ถูกต้อง', locked: 'กรอกผิดหลายครั้งเกินไป ถูกล็อกไว้ ให้เจ้าของห้องยกเลิกรหัสแล้วตั้งใหม่', unavailable: 'ตอนนี้ห้องไม่รับสมาชิก'}[st]; return; }
  toast('เข้าห้องสำเร็จ');
  playGreeting(data.greeting, route); // ดูข้อความของอีกคน แล้วเข้าหน้าฟีดทันที
};

/* ===== แอนิเมชันข้อความพิกเซล (พิมพ์ทีละตัว + หัวใจลอย) ===== */
function playGreeting(text, then) {
  if (!text) return then();
  show('greet');
  const box = $('#greetText'), fx = $('#greetFx'), chars = Array.from(text);
  let i = 0, tm, sp, go; box.textContent = ''; fx.innerHTML = '';
  const end = () => { clearInterval(tm); clearInterval(sp); clearTimeout(go); then(); };
  $('#greetSkip').onclick = end;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { box.textContent = text; go = setTimeout(end, 3000); return; }
  sp = setInterval(() => {
    const f = document.createElement('span'); f.className = 'f'; f.style.left = Math.random() * 90 + '%';
    f.innerHTML = pix(Math.random() < .5 ? 'heart' : 'sparkle', 3); fx.appendChild(f); setTimeout(() => f.remove(), 3000);
  }, 350);
  tm = setInterval(() => { box.textContent += chars[i++]; if (i >= chars.length) { clearInterval(tm); go = setTimeout(end, 2500); } }, 70);
}

/* ===== จัดการรหัสห้อง ===== */
const renderKey = () => { $('#keyBtn').textContent = 'รหัสห้อง' + (space.state === 'owner' && space.pending ? ' ●' : ''); };
function renderSpace() {
  const s = space, b = $('#spaceBody');
  if (s.state === 'owner' && s.pending) b.innerHTML = `<p><b>อีกคนขอยกเลิกรหัส</b> ถ้ายอมรับ เขาจะออกจากห้อง และรหัสเดิมใช้ไม่ได้อีก</p>
    <button class="btn" data-resp="1">ยอมรับ</button><button class="btn ghost" data-resp="0">ปฏิเสธ</button>`;
  else if (s.state === 'owner' && s.code) b.innerHTML = `<p>รหัสลับของห้อง</p><p class="code">${esc(s.code)}</p>
    <p class="soft">${s.has_partner ? 'ครบสองคนแล้ว ตอนนี้ไม่มีใครเข้าห้องหรือสร้างบัญชีเพิ่มได้' : 'รออีกคนกรอกรหัสนี้'}</p>
    <button class="btn ghost" data-cancel>ยกเลิกรหัส</button>`;
  else if (s.state === 'owner') b.innerHTML = `<p>ยังไม่มีรหัสลับ ตั้งรหัสใหม่เพื่อให้อีกคนเข้าห้องได้</p>
    <label>รหัสลับใหม่ (6 ตัวขึ้นไป)<input id="newCode" maxlength="40" autocomplete="off"><small class="ferr"></small></label>
    <label>ข้อความถึงอีกคน<textarea id="newGreet" rows="2" maxlength="120"></textarea><small class="ferr"></small></label>
    <button class="btn" data-set>ตั้งรหัส</button>`;
  else if (s.pending) b.innerHTML = '<p>ส่งคำขอยกเลิกรหัสแล้ว รอเจ้าของห้องกดยอมรับหรือปฏิเสธ</p>';
  else b.innerHTML = `<p>ห้องนี้มีสมาชิก 2 คน การยกเลิกรหัสต้องส่งคำขอให้เจ้าของห้องยอมรับก่อน</p>
    <button class="btn ghost" data-req>ส่งคำขอยกเลิกรหัส</button>`;
}
async function refreshSpace() {
  const {data} = await db.rpc('space_status'); if (data) space = data;
  renderKey(); renderSpace();
}
$('#keyBtn').onclick = () => { renderSpace(); $('#spaceDlg').showModal(); refreshSpace(); };
$('#spaceBody').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  let r, msg;
  if (b.dataset.cancel !== undefined) { if (!armed(b)) return; r = await db.rpc('cancel_code'); msg = 'ยกเลิกรหัสเรียบร้อย'; }
  else if (b.dataset.req !== undefined) { if (!armed(b)) return; r = await db.rpc('request_cancel'); msg = 'ส่งคำขอเรียบร้อย'; }
  else if (b.dataset.resp !== undefined) { const ok = b.dataset.resp === '1'; r = await db.rpc('respond_cancel', {p_accept: ok}); msg = ok ? 'ยอมรับแล้ว รหัสถูกยกเลิก' : 'ปฏิเสธคำขอเรียบร้อย'; }
  else if (b.dataset.set !== undefined) {
    const c = $('#newCode').value.trim();
    if (!need('newCode', c.length >= 6, 'รหัสต้องมีอย่างน้อย 6 ตัว')) return;
    r = await db.rpc('set_code', {p_code: c, p_greeting: $('#newGreet').value.trim()}); msg = 'ตั้งรหัสใหม่เรียบร้อย';
  } else return;
  if (r.error) return toast('ทำรายการไม่สำเร็จ: ' + r.error.message);
  toast(msg); refreshSpace();
};
async function pollSpace() { // เช็กสถานะห้องทุก 20 วินาที (คำขอยกเลิก / ถูกตัดออกจากห้อง)
  if (document.hidden || !user) return;
  const {data} = await db.rpc('space_status'); if (!data) return;
  const was = space; space = data;
  if (data.state !== was.state) return route();
  if (data.pending !== was.pending) {
    if (data.state === 'owner' && data.pending) toast('อีกคนขอยกเลิกรหัส เปิด “รหัสห้อง” เพื่อตอบ');
    if (data.state === 'partner' && !data.pending) toast('เจ้าของห้องปฏิเสธคำขอยกเลิกรหัส');
  }
  if (data.has_partner && !was.has_partner) toast('อีกคนเข้าห้องแล้ว ♥');
  renderKey(); if ($('#spaceDlg').open) renderSpace();
}

/* ===== โหลดความทรงจำ + ลิงก์รูป (signed URL 1 ชม.) ===== */
async function load() {
  const {data, error} = await db.from('memories').select('*')
    .order('memory_date', {ascending: false}).order('created_at', {ascending: false});
  if (error) return toast('โหลดไม่สำเร็จ: ' + error.message);
  const {data: pr} = await db.from('profiles').select('*');
  profiles = Object.fromEntries((pr || []).map(p => [p.id, p]));
  if (pr && !profiles[user.id]) {
    const me = {id: user.id, username: user.email.split('@')[0]};
    await db.from('profiles').upsert(me); profiles[user.id] = me;
  }
  const paths = [...data.flatMap(m => m.image_paths), ...(pr || []).map(p => p.avatar_path).filter(Boolean)];
  urls = {};
  if (paths.length) {
    const {data: s} = await db.storage.from(BUCKET).createSignedUrls(paths, 3600);
    (s || []).forEach(x => { if (x.signedUrl) urls[x.path] = x.signedUrl; });
  }
  items = data;
  $('#meBtn').innerHTML = inner(user.id);
  render();
}

/* ===== รูปโปรไฟล์ ===== */
const inner = (id, sz = 'md') => {
  const u = urls[profiles[id]?.avatar_path];
  return u ? `<img src="${u}" alt="">` : pix('heart', sz === 'lg' ? 6 : 2);
};
const by = id => profiles[id] ? `<span class="by"><span class="avatar sm">${inner(id, 'sm')}</span>${esc(profiles[id].username)}</span>` : '';
$('#meBtn').onclick = () => {
  $('#profForm').reset(); $('#profPreview').innerHTML = inner(user.id, 'lg');
  $('#profName').textContent = profiles[user.id]?.username || ''; $('#profile').showModal();
};
$('#profFile').onchange = () => {
  const f = $('#profFile').files[0];
  if (f) $('#profPreview').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="">`;
};
$('#profForm').onsubmit = async e => {
  e.preventDefault();
  const f = $('#profFile').files[0];
  if (!need('profFile', f, 'เลือกรูปก่อนนะ')) return;
  const btn = $('#profSave'); btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
  try {
    const p = `${user.id}/avatar-${crypto.randomUUID()}.jpg`;
    const {error} = await db.storage.from(BUCKET).upload(p, await shrink(f, 400, true), {contentType: 'image/jpeg'});
    if (error) throw error;
    const old = profiles[user.id]?.avatar_path;
    const {error: e2} = await db.from('profiles').upsert({id: user.id, username: profiles[user.id]?.username || user.email.split('@')[0], avatar_path: p});
    if (e2) throw e2;
    if (old) await db.storage.from(BUCKET).remove([old]);
    $('#profile').close(); toast('เปลี่ยนรูปโปรไฟล์เรียบร้อย'); await load();
  } catch (err) { toast('บันทึกไม่สำเร็จ: ' + err.message); }
  finally { btn.disabled = false; btn.textContent = 'บันทึกรูป'; }
};

/* ===== ฟีด ===== */
const card = m => {
  const img = urls[m.image_paths[0]], n = m.image_paths.length;
  return `<article class="card win ${tagClass(m.tag)}" tabindex="0" data-id="${m.id}">
    <div class="bar"><span>${fmtD(m.memory_date)}</span><i class="dots"><b></b><b></b><b></b></i></div>
    ${img ? `<div class="ph"><img src="${img}" style="aspect-ratio:${ratio(m.image_paths[0])}" alt="" loading="lazy">${n > 1 ? `<em>+${n-1}</em>` : ''}</div>` : ''}
    <div class="pad"><h2>${m.mood || ''} ${esc(m.title)}</h2>
    ${m.body ? `<p>${esc(m.body)}</p>` : ''}${m.tag ? `<span class="tag">#${esc(m.tag)}</span>` : ''}
    <div class="foot">${by(m.user_id)}<time class="ts" datetime="${m.created_at}">${fmtT(m)}</time></div></div>
  </article>`;
};
function render() {
  const q = $('#search').value.trim().toLowerCase();
  const tags = [...new Set(items.map(m => m.tag).filter(Boolean))];
  $('#chips').innerHTML = ['', ...tags].map(t =>
    `<button type="button" class="chip ${tagClass(t)}${t === tagFilter ? ' on' : ''}" data-tag="${esc(t)}">${t ? '#' + esc(t) : 'ทั้งหมด'}</button>`).join('');
  const list = items.filter(m => (!tagFilter || m.tag === tagFilter) && (!q || (m.title + ' ' + (m.body || '')).toLowerCase().includes(q)));
  $('#grid').innerHTML = list.map(card).join('');
  $('#empty').hidden = list.length > 0;
}
$('#search').oninput = render;
$('#chips').onclick = e => { const c = e.target.closest('.chip'); if (c) { tagFilter = c.dataset.tag; render(); } };
$('#grid').onclick = e => { const c = e.target.closest('.card'); if (c) openViewer(c.dataset.id); };
$('#grid').onkeydown = e => { if (e.key === 'Enter') { const c = e.target.closest('.card'); if (c) openViewer(c.dataset.id); } };

/* ===== ดู / ลบ ===== */
function openViewer(id) {
  const m = items.find(x => x.id === id), d = $('#viewer');
  d.className = 'win ' + tagClass(m.tag);
  d.innerHTML = `<div class="bar"><span>${fmtD(m.memory_date)}</span><button class="x" data-close aria-label="ปิด">✕</button></div>
    <div class="pad">
      ${m.image_paths.map(p => urls[p] ? `<img class="big" src="${urls[p]}" style="aspect-ratio:${ratio(p)}" alt="">` : '').join('')}
      <h2>${m.mood || ''} ${esc(m.title)}</h2>
      <p class="body">${esc(m.body)}</p>
      ${m.tag ? `<span class="tag">#${esc(m.tag)}</span>` : ''}
      <div class="foot">${by(m.user_id)}<time class="ts">${fmtT(m)}</time></div>
      ${m.user_id === user.id ? `<p><button class="btn" data-edit="${m.id}">แก้ไข</button><button class="btn ghost" data-del="${m.id}">ลบ</button></p>` : ''}
    </div>`;
  d.showModal();
}
async function del(id) {
  const m = items.find(x => x.id === id);
  if (m.image_paths.length) await db.storage.from(BUCKET).remove(m.image_paths);
  const {error} = await db.from('memories').delete().eq('id', id);
  if (error) return toast('ลบไม่สำเร็จ: ' + error.message);
  $('#viewer').close(); toast('ลบเรียบร้อย'); load();
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close();
  const d = e.target.closest('[data-del]'); if (d && armed(d)) del(d.dataset.del);
  const ed = e.target.closest('[data-edit]'); if (ed) openEditor(ed.dataset.edit);
  if (e.target.tagName === 'DIALOG') e.target.close(); // คลิกพื้นหลังเพื่อปิด
});

/* ===== เพิ่ม / แก้ไขความทรงจำ ===== */
$('#newBtn').onclick = () => openEditor();
function openEditor(id) {
  const m = id ? items.find(x => x.id === id) : null;
  editing = {id: m?.id || null, keep: m ? [...m.image_paths] : [], gone: []};
  $('#memForm').reset();
  $('#editTitle').textContent = m ? 'edit_memory.exe' : 'new_memory.exe';
  $('#saveBtn').textContent = m ? 'บันทึกการแก้ไข' : 'บันทึก';
  $('#title').value = m?.title || ''; $('#body').value = m?.body || ''; $('#tag').value = m?.tag || '';
  $('#mood').value = m?.mood || '🥰';
  $('#memDate').value = m?.memory_date || new Date().toLocaleDateString('sv-SE');
  document.querySelectorAll('#memForm .ferr').forEach(x => x.textContent = '');
  drawPreview();
  if ($('#viewer').open) $('#viewer').close();
  $('#editor').showModal();
}
function drawPreview() {
  const kept = editing.keep.map(p => `<span class="th"><img src="${urls[p] || ''}" alt=""><button type="button" data-rm="${esc(p)}" aria-label="เอารูปออก">✕</button></span>`).join('');
  const fresh = [...$('#files').files].map(f => `<span class="th"><img src="${URL.createObjectURL(f)}" alt=""></span>`).join('');
  $('#preview').innerHTML = kept + fresh;
}
$('#files').onchange = drawPreview;
$('#preview').onclick = e => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  editing.keep = editing.keep.filter(x => x !== b.dataset.rm); editing.gone.push(b.dataset.rm); drawPreview();
};
async function shrink(file, max = 1600, square = false) { // ย่อรูปก่อนอัปโหลด (square = ตัดเป็นจัตุรัสสำหรับโปรไฟล์)
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  if (square) {
    const s = Math.min(bmp.width, bmp.height);
    c.width = c.height = Math.min(max, s);
    ctx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, c.width, c.height);
  } else {
    const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
  }
  return new Promise((ok, no) => c.toBlob(b => b ? ok(Object.assign(b, {dim: [c.width, c.height]})) : no(new Error('แปลงรูปไม่ได้ (ใช้ JPG/PNG/WebP)')), 'image/jpeg', 0.82));
}
$('#memForm').onsubmit = async e => {
  e.preventDefault();
  const title = $('#title').value.trim(), date = $('#memDate').value;
  const a = need('title', title, 'พิมพ์ชื่อความทรงจำก่อน'), b = need('memDate', date, 'เลือกวันที่');
  if (!(a && b)) return;
  const btn = $('#saveBtn'), label = btn.textContent, isEdit = !!editing.id;
  btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
  try {
    const paths = [...editing.keep];
    for (const f of $('#files').files) {
      const blob = await shrink(f);
      const p = `${user.id}/${crypto.randomUUID()}_${blob.dim[0]}x${blob.dim[1]}.jpg`;
      const {error} = await db.storage.from(BUCKET).upload(p, blob, {contentType: 'image/jpeg'});
      if (error) throw error;
      paths.push(p);
    }
    const row = {title, body: $('#body').value.trim(), mood: $('#mood').value, tag: $('#tag').value.trim() || null, memory_date: date, image_paths: paths};
    const {error} = isEdit ? await db.from('memories').update(row).eq('id', editing.id) : await db.from('memories').insert(row);
    if (error) throw error;
    if (editing.gone.length) await db.storage.from(BUCKET).remove(editing.gone);
    $('#editor').close(); toast(isEdit ? 'แก้ไขเรียบร้อย' : 'โพสต์เรียบร้อย'); await load();
  } catch (err) { toast('บันทึกไม่สำเร็จ: ' + err.message); }
  finally { btn.disabled = false; btn.textContent = label; }
};