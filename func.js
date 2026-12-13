/* ===== 1) ใส่ค่าจาก Supabase: Project Settings → API ===== */
const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_KEY = 'YOUR-ANON-PUBLIC-KEY'; // ใช้ anon (public) key เท่านั้น ห้ามใช้ service_role

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const BUCKET = 'memories';
const $ = s => document.querySelector(s);
const esc = s => (s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = d => new Date(d + 'T00:00').toLocaleDateString('th-TH', {day:'numeric', month:'short', year:'numeric'});
const ratio = p => { const m = (p || '').match(/_(\d+)x(\d+)\.jpg$/); return m ? `${m[1]}/${m[2]}` : '4/3'; }; // จองพื้นที่รูป กันหน้าเด้ง
const tagClass = t => 'c' + ([...(t || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 4);

let user = null, items = [], urls = {}, profiles = {}, tagFilter = '';

/* ===== pixel art (แถวเดียวคือครึ่งซ้าย แล้วสะท้อนเป็นครึ่งขวา) ===== */
const ART = {
  heart:   {pal:{o:'#4B3F7C',p:'#FF9DBB'}, rows:['.oo..','opppo','opppp','opppp','.oppp','..opp','...op','....o']},
  sparkle: {pal:{y:'#E8B93A'}, odd:true, rows:['...y','..yy','yyyy','..yy','...y']},
  mochi:   {pal:{o:'#4B3F7C',p:'#FFC9DC',e:'#4B3F7C',c:'#FF8FB1',m:'#4B3F7C',g:'#7FCB8B'},
    rows:['.......g','......gg','.......o','....oooo','...opppp','..oppppp','..oppppp','.oppeppp','.oppeppp','.opcpppm','.opppppp','..oppppp','...ooooo']}
};
function pix(name, s = 4) {
  const a = ART[name];
  const rows = a.rows.map(r => r + [...r.slice(0, a.odd ? -1 : r.length)].reverse().join(''));
  let rects = '';
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (a.pal[c]) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${a.pal[c]}"/>`; }));
  const w = rows[0].length, h = rows.length;
  return `<svg class="pix" viewBox="0 0 ${w} ${h}" width="${w*s}" height="${h*s}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
document.querySelectorAll('[data-pix]').forEach(el => el.innerHTML = pix(el.dataset.pix, +el.dataset.s || 4));

/* ===== toast ===== */
let tt;
function toast(m) {
  const t = $('#toast'); t.textContent = m; t.classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ===== auth ===== */
db.auth.onAuthStateChange((_e, session) => {
  user = session?.user ?? null;
  $('#gate').hidden = !!user;
  $('#app').hidden = !user;
  if (user) { window.scrollTo(0, 0); setTimeout(load, 0); } // ห้าม await supabase ใน callback นี้โดยตรง
});
const DOMAIN = '@memories.app'; // อีเมลสมมติ ไม่มีการส่งอีเมลจริง
let signup = false;
$('#modeBtn').onclick = () => {
  signup = !signup;
  $('#inviteRow').hidden = !signup;
  $('#gateBtn').textContent = signup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ';
  $('#modeBtn').textContent = signup ? 'กลับไปล็อกอิน' : 'สร้างบัญชีใหม่';
  $('#password').autocomplete = signup ? 'new-password' : 'current-password';
  $('#loginError').textContent = '';
};
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const err = $('#loginError'); err.textContent = '';
  const email = $('#username').value.trim().toLowerCase() + DOMAIN, password = $('#password').value;
  if (signup) {
    const {data, error} = await db.auth.signUp({email, password, options: {data: {invite: $('#invite').value.trim()}}});
    if (error) { err.textContent = /already|registered/i.test(error.message) ? 'ชื่อนี้มีคนใช้แล้ว' : 'สร้างบัญชีไม่สำเร็จ ตรวจรหัสเชิญอีกครั้ง'; return; }
    if (data.user?.identities?.length === 0) { err.textContent = 'ชื่อนี้มีคนใช้แล้ว'; return; }
    if (!data.session) { // ถ้า Supabase ไม่ล็อกอินให้ ลองล็อกอินต่อทันที
      const {error: e2} = await db.auth.signInWithPassword({email, password});
      if (e2) err.textContent = /confirm/i.test(e2.message)
        ? 'สร้างบัญชีแล้ว แต่ Supabase ยังเปิด Confirm email อยู่ ให้ปิดก่อนแล้วล็อกอินใหม่'
        : 'สร้างบัญชีแล้ว ลองกดกลับไปล็อกอินอีกครั้ง';
    }
  } else {
    const {error} = await db.auth.signInWithPassword({email, password});
    if (error) err.textContent = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
  }
};
$('#logoutBtn').onclick = () => db.auth.signOut();

/* ===== โหลดความทรงจำ + ลิงก์รูป (signed URL 1 ชม.) ===== */
async function load() {
  const {data, error} = await db.from('memories').select('*')
    .order('memory_date', {ascending: false}).order('created_at', {ascending: false});
  if (error) return toast('โหลดไม่สำเร็จ: ' + error.message);
  const {data: pr} = await db.from('profiles').select('*');
  profiles = Object.fromEntries((pr || []).map(p => [p.id, p]));
  if (pr && !profiles[user.id]) { // สร้างโปรไฟล์ของตัวเองครั้งแรก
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
  return u ? `<img src="${u}" alt="">` : pix(sz === 'sm' ? 'heart' : 'mochi', sz === 'lg' ? 6 : 2);
};
const by = id => profiles[id]
  ? `<div class="by"><span class="avatar sm">${inner(id, 'sm')}</span>${esc(profiles[id].username)}</div>` : '';
$('#meBtn').onclick = () => {
  $('#profForm').reset();
  $('#profPreview').innerHTML = inner(user.id, 'lg');
  $('#profName').textContent = profiles[user.id]?.username || '';
  $('#profile').showModal();
};
$('#profFile').onchange = () => {
  const f = $('#profFile').files[0];
  if (f) $('#profPreview').innerHTML = `<img src="${URL.createObjectURL(f)}" alt="">`;
};
$('#profForm').onsubmit = async e => {
  e.preventDefault();
  const f = $('#profFile').files[0];
  if (!f) return toast('เลือกรูปก่อนนะ');
  const btn = $('#profSave'); btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
  try {
    const p = `${user.id}/avatar-${crypto.randomUUID()}.jpg`;
    const {error} = await db.storage.from(BUCKET).upload(p, await shrink(f, 400, true), {contentType: 'image/jpeg'});
    if (error) throw error;
    const old = profiles[user.id]?.avatar_path;
    const {error: e2} = await db.from('profiles').upsert({id: user.id, username: profiles[user.id]?.username || user.email.split('@')[0], avatar_path: p});
    if (e2) throw e2;
    if (old) await db.storage.from(BUCKET).remove([old]);
    $('#profile').close(); toast('เปลี่ยนรูปแล้ว'); await load();
  } catch (err) {
    toast('บันทึกไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'บันทึกรูป';
  }
};

/* ===== วาดหน้าฟีด ===== */
const card = m => {
  const img = urls[m.image_paths[0]], n = m.image_paths.length;
  return `<article class="card win ${tagClass(m.tag)}" tabindex="0" data-id="${m.id}">
    <div class="bar"><span>${fmt(m.memory_date)}</span><i class="dots"><b></b><b></b><b></b></i></div>
    ${img ? `<div class="ph"><img src="${img}" style="aspect-ratio:${ratio(m.image_paths[0])}" alt="" loading="lazy">${n > 1 ? `<em>+${n-1}</em>` : ''}</div>` : ''}
    <div class="pad"><h2>${m.mood || ''} ${esc(m.title)}</h2>
    ${m.body ? `<p>${esc(m.body)}</p>` : ''}${m.tag ? `<span class="tag">#${esc(m.tag)}</span>` : ''}${by(m.user_id)}</div>
  </article>`;
};
function render() {
  const q = $('#search').value.trim().toLowerCase();
  const tags = [...new Set(items.map(m => m.tag).filter(Boolean))];
  $('#chips').innerHTML = ['', ...tags].map(t =>
    `<button type="button" class="chip ${tagClass(t)}${t === tagFilter ? ' on' : ''}" data-tag="${esc(t)}">${t ? '#' + esc(t) : 'ทั้งหมด'}</button>`).join('');
  const list = items.filter(m => (!tagFilter || m.tag === tagFilter) &&
    (!q || (m.title + ' ' + (m.body || '')).toLowerCase().includes(q)));
  $('#grid').innerHTML = list.map(card).join('');
  $('#empty').hidden = list.length > 0;
}
$('#search').oninput = render;
$('#chips').onclick = e => { const c = e.target.closest('.chip'); if (c) { tagFilter = c.dataset.tag; render(); } };
$('#grid').onclick = e => { const c = e.target.closest('.card'); if (c) openViewer(c.dataset.id); };
$('#grid').onkeydown = e => { if (e.key === 'Enter') { const c = e.target.closest('.card'); if (c) openViewer(c.dataset.id); } };

/* ===== ดูความทรงจำ / ลบ ===== */
function openViewer(id) {
  const m = items.find(x => x.id === id), d = $('#viewer');
  d.className = 'win ' + tagClass(m.tag);
  d.innerHTML = `<div class="bar"><span>${fmt(m.memory_date)}</span><button class="x" data-close aria-label="ปิด">✕</button></div>
    <div class="pad">
      ${m.image_paths.map(p => urls[p] ? `<img class="big" src="${urls[p]}" style="aspect-ratio:${ratio(p)}" alt="">` : '').join('')}
      <h2>${m.mood || ''} ${esc(m.title)}</h2>
      <p class="body">${esc(m.body)}</p>
      ${m.tag ? `<span class="tag">#${esc(m.tag)}</span>` : ''}
      ${by(m.user_id)}
      ${m.user_id === user.id ? `<p><button class="btn ghost" data-del="${m.id}">ลบความทรงจำนี้</button></p>` : ''}
    </div>`;
  d.showModal();
}
async function del(id) {
  const m = items.find(x => x.id === id);
  if (!confirm('ลบความทรงจำนี้ถาวรไหม?')) return;
  if (m.image_paths.length) await db.storage.from(BUCKET).remove(m.image_paths);
  const {error} = await db.from('memories').delete().eq('id', id);
  if (error) return toast('ลบไม่สำเร็จ: ' + error.message);
  $('#viewer').close(); toast('ลบแล้ว'); load();
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close();
  const d = e.target.closest('[data-del]'); if (d) del(d.dataset.del);
  if (e.target.tagName === 'DIALOG') e.target.close(); // คลิกพื้นหลังเพื่อปิด
});

/* ===== เพิ่มความทรงจำใหม่ ===== */
$('#newBtn').onclick = () => {
  $('#memForm').reset();
  $('#memDate').value = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD เวลาท้องถิ่น
  $('#preview').innerHTML = '';
  $('#editor').showModal();
};
$('#files').onchange = () => {
  $('#preview').innerHTML = [...$('#files').files].map(f => `<img src="${URL.createObjectURL(f)}" alt="">`).join('');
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
  const btn = $('#saveBtn'); btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
  try {
    const paths = [];
    for (const f of $('#files').files) {
      const b = await shrink(f);
      const p = `${user.id}/${crypto.randomUUID()}_${b.dim[0]}x${b.dim[1]}.jpg`;
      const {error} = await db.storage.from(BUCKET).upload(p, b, {contentType: 'image/jpeg'});
      if (error) throw error;
      paths.push(p);
    }
    const {error} = await db.from('memories').insert({
      title: $('#title').value.trim(), body: $('#body').value.trim(), mood: $('#mood').value,
      tag: $('#tag').value.trim() || null, memory_date: $('#memDate').value, image_paths: paths
    });
    if (error) throw error;
    $('#editor').close(); toast('บันทึกแล้ว'); await load();
  } catch (err) {
    toast('บันทึกไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'บันทึก';
  }
};