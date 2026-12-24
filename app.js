const SUPABASE_URL = 'https://fuppjooytivrzegcyfte.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_bG4xz6tmjNfTShLyts-NUg_NTivZqQb';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const CACHE_KEY = 'planer2027_cache_v4';

const state = {
  user: null,
  profile: null,
  allGroups: [],
  group: null,
  members: [],
  tasks: [],
  habits: [],
  habitLogs: [],
  wellnessLogs: [],
  transactions: [],
  categories: [
    { name: 'Продукты', type: 'expense' },
    { name: 'Жильё и ЖКХ', type: 'expense' },
    { name: 'Транспорт и авто', type: 'expense' },
    { name: 'Кафе и доставка', type: 'expense' },
    { name: 'Здоровье', type: 'expense' },
    { name: 'Одежда и покупки', type: 'expense' },
    { name: 'Зарплата', type: 'income' },
    { name: 'Подработка', type: 'income' }
  ],
  selectedDate: getTodayLocalIso(),
  weekStart: getMondayIso(getTodayLocalIso()),
  taskFilter: 'all',
  newTaskShared: false,
  mentionedUserId: null,
  budgetScope: 'personal',
  theme: localStorage.getItem('planer_theme') || 'ice'
};

const THEMES_LIST = [
  { id: 'ice', label: '❄️ Ледяная' },
  { id: 'polar', label: '🌌 Полярная ночь' },
  { id: 'graphite', label: '🏔️ Графит' },
  { id: 'sand', label: '🏜️ Теплый песок' },
  { id: 'olive', label: '🌿 Оливковая' }
];

function on(id, event, handler) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(event, handler);
}

function withTimeout(promise, ms = 6000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), ms))
  ]);
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById(id);
  if (target) target.classList.add('active');
}

function applyTheme(themeId, saveToCloud = false) {
  const valid = THEMES_LIST.some(t => t.id === themeId) ? themeId : 'ice';
  state.theme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  localStorage.setItem('planer_theme', valid);
  document.querySelectorAll('.theme-pill').forEach(b => b.classList.toggle('active', b.dataset.theme === valid));
  const tBtn = document.getElementById('quick-theme-btn');
  const tObj = THEMES_LIST.find(t => t.id === valid);
  if (tObj && tBtn) tBtn.textContent = tObj.label.split(' ')[0];
  if (saveToCloud && state.user) {
    sb.from('profiles').update({ theme: valid }).eq('id', state.user.id).then(() => {});
  }
}

function cycleTheme() {
  const idx = THEMES_LIST.findIndex(t => t.id === state.theme);
  const next = THEMES_LIST[(idx + 1) % THEMES_LIST.length];
  applyTheme(next.id, true);
  showToast(`Тема: ${next.label}`);
}

function saveCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      user: state.user, profile: state.profile, allGroups: state.allGroups,
      group: state.group, members: state.members, tasks: state.tasks,
      habits: state.habits, habitLogs: state.habitLogs,
      wellnessLogs: state.wellnessLogs, transactions: state.transactions,
      categories: state.categories
    }));
  } catch (e) {}
}

function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !data.user) return false;
    Object.assign(state, data);
    return true;
  } catch (e) { return false; }
}

function formatDateRu(iso) {
  const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${months[m - 1]}`;
}

function getMonthNameRu(iso) {
  const months = ['ЯНВАРЬ', 'ФЕВРАЛЬ', 'МАРТ', 'АПРЕЛЬ', 'МАЙ', 'ИЮНЬ', 'ИЮЛЬ', 'АВГУСТ', 'СЕНТЯБРЬ', 'ОКТЯБРЬ', 'НОЯБРЬ', 'ДЕКАБРЬ'];
  const [y, m] = iso.split('-').map(Number);
  return `${months[m - 1]} ${y}`;
}

function addDays(iso, days) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getMondayIso(iso) {
  const d = new Date(iso + 'T12:00:00Z');
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function getTodayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekNumber2027(weekStartIso) {
  const start = new Date('2027-01-04T12:00:00Z');
  const cur = new Date(weekStartIso + 'T12:00:00Z');
  return Math.max(1, Math.min(52, Math.round((cur - start) / (7 * 86400000)) + 1));
}

function captureInviteParam() {
  const params = new URLSearchParams(window.location.search);
  const inv = params.get('invite');
  if (inv) {
    localStorage.setItem('planer_pending_invite', inv.trim());
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

async function processPendingInvite() {
  const code = localStorage.getItem('planer_pending_invite');
  if (!code || !state.user) return;
  try {
    const { data: grp } = await sb.from('groups').select('*').eq('invite_code', code).maybeSingle();
    if (!grp) {
      localStorage.removeItem('planer_pending_invite');
      showToast('Ссылка-приглашение недействительна');
      return;
    }
    const { data: existing } = await sb.from('group_members').select('group_id').eq('group_id', grp.id).eq('user_id', state.user.id).maybeSingle();
    if (!existing) {
      const { error } = await sb.from('group_members').insert({ group_id: grp.id, user_id: state.user.id, role: 'editor' });
      if (!error) {
        localStorage.setItem('planer_active_group_id', grp.id);
        showToast(`Вы вступили в группу «${grp.name}»!`);
      }
    }
    localStorage.removeItem('planer_pending_invite');
  } catch (e) {}
}

async function initApp() {
  captureInviteParam();
  applyTheme(state.theme, false);
  bindEvents();

  const hasCache = loadCache();
  if (hasCache && state.profile?.onboarding_completed) {
    if (state.profile.theme) applyTheme(state.profile.theme, false);
    showScreen('app-screen');
    renderAll();
    syncFromCloud(true);
    return;
  }

  try {
    const { data, error } = await withTimeout(sb.auth.getSession(), 6000);
    if (error || !data?.session) { showScreen('auth-screen'); return; }
    state.user = data.session.user;
    await loadUserData();
  } catch (err) {
    if (hasCache) { showScreen('app-screen'); renderAll(); }
    else showScreen('auth-screen');
  }
}

async function syncFromCloud(silent = false) {
  try {
    const { data } = await withTimeout(sb.auth.getSession(), 6000);
    if (!data?.session) return;
    state.user = data.session.user;
    await loadUserData(silent);
  } catch (e) {}
}

async function loadUserData() {
  if (!state.user) return;
  try {
    const { data: profile } = await withTimeout(sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle(), 6000);
    if (!profile) {
      const { data: created } = await sb.from('profiles').insert({
        id: state.user.id, email: state.user.email,
        full_name: state.user.email.split('@')[0], theme: state.theme
      }).select().single();
      state.profile = created;
    } else {
      state.profile = profile;
    }

    if (state.profile?.theme) applyTheme(state.profile.theme, false);
    if (Array.isArray(state.profile?.budget_categories) && state.profile.budget_categories.length) {
      state.categories = state.profile.budget_categories;
    }

    await processPendingInvite();

    if (!state.profile?.onboarding_completed) {
      showScreen('onboarding-screen');
      return;
    }

    const [tRes, hRes, hlRes, wRes, txRes] = await Promise.all([
      sb.from('tasks').select('*'),
      sb.from('habits').select('*'),
      sb.from('habit_logs').select('*'),
      sb.from('wellness_logs').select('*'),
      sb.from('transactions').select('*')
    ]);

    if (tRes.data) state.tasks = tRes.data;
    if (hRes.data) state.habits = hRes.data;
    if (hlRes.data) state.habitLogs = hlRes.data;
    if (wRes.data) state.wellnessLogs = wRes.data;
    if (txRes.data) state.transactions = txRes.data;

    await loadFocusGoals();
    await loadFoodLogs();
    const { data: cfData } = await sb.from('custom_foods').select('*').order('created_at', { ascending: false });
    if (cfData) {
      state.customFoods = cfData.map(x => ({ n: x.name, k: Number(x.kcal), p: Number(x.protein), f: Number(x.fat), c: Number(x.carbs) }));
      localStorage.setItem('planer_custom_foods', JSON.stringify(state.customFoods));
    }
    showScreen('app-screen');
    await renderGroup();
    saveCache();
    renderAll();
  } catch (err) {
    if (loadCache()) { showScreen('app-screen'); renderAll(); }
    else showScreen('auth-screen');
  }
}
function bindEvents() {
  let authMode = 'login';
  document.querySelectorAll('#auth-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#auth-tabs .tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      authMode = btn.dataset.mode;
      const subBtn = document.getElementById('auth-submit-btn');
      if (subBtn) subBtn.textContent = authMode === 'login' ? 'Войти' : 'Создать аккаунт';
    });
  });

  on('auth-form', 'submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const errEl = document.getElementById('auth-error');
    const btn = document.getElementById('auth-submit-btn');
    if (errEl) errEl.classList.add('hidden');
    if (btn) { btn.disabled = true; btn.textContent = 'Подключение...'; }

    try {
      const res = authMode === 'login'
        ? await withTimeout(sb.auth.signInWithPassword({ email, password }), 8000)
        : await withTimeout(sb.auth.signUp({ email, password }), 8000);
      if (res.error) throw res.error;
      state.user = res.data.user;
      await loadUserData();
    } catch (err) {
      if (errEl) { errEl.textContent = err.message || 'Ошибка входа'; errEl.classList.remove('hidden'); }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = authMode === 'login' ? 'Войти' : 'Создать аккаунт'; }
    }
  });

  on('quick-theme-btn', 'click', cycleTheme);
  const obScreen = document.getElementById('onboarding-screen');
  if (obScreen) {
    obScreen.querySelectorAll('button').forEach(btn => {
      const txt = btn.textContent || '';
      if (txt.includes('Далее') || txt.includes('Начать') || txt.includes('Завершить')) {
        btn.addEventListener('click', async () => {
          if (!state.user) return;
          btn.disabled = true;
          btn.textContent = 'Сохранение...';
          try {
            const inputs = obScreen.querySelectorAll('input[type="text"]');
            const fullName = (inputs[0]?.value || '').trim() || state.profile?.full_name || 'Пользователь';
            const groupName = (inputs[1]?.value || '').trim() || 'Семья';
            const createGrpRadio = obScreen.querySelector('input[type="radio"]');
            const wantGroup = !createGrpRadio || createGrpRadio.checked;

            await sb.from('profiles').update({
              full_name: fullName,
              onboarding_completed: true
            }).eq('id', state.user.id);

            if (wantGroup && groupName) {
              const inviteCode = Math.random().toString(36).substring(2, 10);
              const { data: grp } = await sb.from('groups').insert({
                name: groupName,
                owner_id: state.user.id,
                invite_code: inviteCode
              }).select().single();
              if (grp) {
                await sb.from('group_members').insert({
                  group_id: grp.id,
                  user_id: state.user.id,
                  role: 'admin'
                });
                localStorage.setItem('planer_active_group_id', grp.id);
              }
            }

            await loadUserData();
          } catch (e) {
            showToast('Ошибка: ' + e.message);
            btn.disabled = false;
            btn.textContent = 'Далее →';
          }
        });
      }
    });
  }

  const authForm = document.getElementById('auth-form');
  if (authForm && !document.getElementById('auth-privacy-note')) {
    const pNote = document.createElement('div');
    pNote.id = 'auth-privacy-note';
    pNote.className = 'muted';
    pNote.style.cssText = 'font-size:11px;text-align:center;margin-top:12px;line-height:1.4;';
    pNote.innerHTML = 'Продолжая, вы соглашаетесь с <a href="privacy.html" target="_blank" style="color:var(--accent);text-decoration:underline;">Политикой конфиденциальности</a>';
    authForm.appendChild(pNote);
  }
  on('tx-type', 'change', renderBudget);


  const taskInput = document.getElementById('new-task-input');
  if (taskInput) {
    taskInput.addEventListener('input', () => {
      const match = taskInput.value.match(/@([^\s@]*)$/);
      if (match && state.group) showMentionDropdown(match[1].toLowerCase());
      else document.getElementById('mention-dropdown')?.classList.add('hidden');
    });
    taskInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') createTask(); });
  }
}

function switchNavTab(tabId) {
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.bottom-nav .nav-item').forEach(b => b.classList.remove('active'));
  const view = document.getElementById(`tab-${tabId}`);
  if (view) view.classList.add('active');
  const nav = document.querySelector(`.bottom-nav .nav-item[data-tab="${tabId}"]`);
  if (nav) nav.classList.add('active');
  if (tabId === 'group') renderGroup();
}

function changeWeek(delta) {
  state.weekStart = addDays(state.weekStart, delta * 7);
  state.selectedDate = state.weekStart;
  renderPlanner();
}

function setTaskFilter(filter) {
  state.taskFilter = filter || 'all';
  document.querySelectorAll('.filter-pill').forEach(b => b.classList.toggle('active', b.dataset.filter === state.taskFilter));
  renderTasksList();
}

function toggleNewTaskVisibility() {
  if (!state.group) return showToast('Сначала создайте группу во вкладке «Группа»');
  state.newTaskShared = !state.newTaskShared;
  const btn = document.getElementById('task-visibility-toggle');
  if (btn) {
    btn.textContent = state.newTaskShared ? '👥 Группе' : '🔒 Лично';
    btn.classList.toggle('shared', state.newTaskShared);
  }
}

function triggerMentionList() {
  if (!state.group || state.members.length === 0) return showToast('В группе пока нет других участников');
  const inp = document.getElementById('new-task-input');
  if (inp) {
    inp.value += (inp.value && !inp.value.endsWith(' ') ? ' @' : '@');
    inp.focus();
    showMentionDropdown('');
  }
}

function showMentionDropdown(query) {
  const dd = document.getElementById('mention-dropdown');
  if (!dd) return;
  const filtered = state.members.filter(m => (m.profile?.full_name || '').toLowerCase().includes(query));
  if (!filtered.length) { dd.classList.add('hidden'); return; }
  dd.innerHTML = filtered.map(m => `
    <div class="mention-item" data-uid="${m.user_id}" data-name="${m.profile.full_name}">
      <strong>@${m.profile.full_name}</strong> <span class="muted">${m.profile.email || ''}</span>
    </div>
  `).join('');
  dd.classList.remove('hidden');
  dd.querySelectorAll('.mention-item').forEach(item => {
    item.addEventListener('click', () => {
      const inp = document.getElementById('new-task-input');
      if (inp) { inp.value = inp.value.replace(/@([^\s@]*)$/, `@${item.dataset.name} `); inp.focus(); }
      state.mentionedUserId = item.dataset.uid;
      state.newTaskShared = true;
      const btn = document.getElementById('task-visibility-toggle');
      if (btn) btn.textContent = '👥 Группе';
      dd.classList.add('hidden');
    });
  });
}

async function createTask() {
  const inp = document.getElementById('new-task-input');
  const title = inp ? inp.value.trim() : '';
  if (!title) return showToast('Введите текст задачи');
  if (!state.user) return;

  const timeEl = document.getElementById('new-task-time');
  const tagEl = document.getElementById('new-task-tag');
  const taskObj = {
    id: crypto.randomUUID(),
    user_id: state.user.id,
    group_id: state.newTaskShared && state.group ? state.group.id : null,
    due_date: state.selectedDate,
    due_time: timeEl?.value || null,
    title,
    tag_color: tagEl?.value || 'none',
    mentioned_user_id: state.mentionedUserId,
    is_done: false,
    is_weekly_goal: false
  };

  state.tasks.push(taskObj);
  if (inp) inp.value = '';
  if (timeEl) timeEl.value = '';
  state.mentionedUserId = null;
  saveCache();
  renderPlanner();

  const { error } = await sb.from('tasks').insert(taskObj);
  if (error) showToast('Ошибка сохранения: ' + error.message);
}

async function addWeeklyGoal() {
  const title = prompt('Введите цель недели:');
  if (!title || !title.trim()) return;
  const newGoal = { id: crypto.randomUUID(), user_id: state.user.id, due_date: state.weekStart, title: title.trim(), is_done: false, is_weekly_goal: true };
  state.tasks.push(newGoal);
  saveCache();
  renderPlanner();
  await sb.from('tasks').insert(newGoal);
}

function updateWellnessPreview() {
  const s = document.getElementById('sleep-slider')?.value || 7;
  const m = document.getElementById('mood-slider')?.value || 8;
  if (document.getElementById('sleep-val-display')) document.getElementById('sleep-val-display').textContent = s;
  if (document.getElementById('mood-val-display')) document.getElementById('mood-val-display').textContent = m;
}

async function saveWellnessLog() {
  const sleep_score = Number(document.getElementById('sleep-slider')?.value || 7);
  const mood_score = Number(document.getElementById('mood-slider')?.value || 8);
  const reflection = (document.getElementById('wellness-note')?.value || '').trim();
  const row = { user_id: state.user.id, log_date: state.selectedDate, sleep_score, mood_score, reflection, note: reflection };
  const idx = state.wellnessLogs.findIndex(w => w.log_date === state.selectedDate);
  if (idx >= 0) state.wellnessLogs[idx] = row; else state.wellnessLogs.push(row);
  saveCache();
  showToast('Состояние сохранено');
  await sb.from('wellness_logs').upsert(row, { onConflict: 'user_id,log_date' });
}

function setBudgetScope(scope) {
  if (scope === 'group' && !state.group) return showToast('Сначала создайте группу во вкладке «Группа»');
  state.budgetScope = scope;
  document.querySelectorAll('#budget-scope-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.scope === scope));
  renderBudget();
}

async function addTransaction() {
  const tx_type = document.getElementById('tx-type')?.value || 'expense';
  const amount = Number(document.getElementById('tx-amount')?.value || 0);
  const category = document.getElementById('tx-category')?.value || 'Продукты';
  const note = (document.getElementById('tx-note')?.value || '').trim();
  if (!amount || amount <= 0) return showToast('Введите сумму в рублях');

  const tx = {
    id: crypto.randomUUID(), user_id: state.user.id,
    group_id: state.budgetScope === 'group' && state.group ? state.group.id : null,
    tx_type, amount, category, note, tx_date: state.selectedDate
  };
  state.transactions.unshift(tx);
  if (document.getElementById('tx-amount')) document.getElementById('tx-amount').value = '';
  if (document.getElementById('tx-note')) document.getElementById('tx-note').value = '';
  saveCache();
  renderBudget();
  await sb.from('transactions').insert(tx);
}

async function createNewGroup() {
  const inp = document.getElementById('create-group-input');
  const name = (inp ? inp.value.trim() : '') || 'Семейный планер';
  const inviteCode = Math.random().toString(36).substring(2, 10);
  const { data: grp, error } = await sb.from('groups').insert({ name, owner_id: state.user.id, invite_code: inviteCode }).select().single();
  if (error) return showToast('Ошибка: ' + error.message);
  await sb.from('group_members').insert({ group_id: grp.id, user_id: state.user.id, role: 'admin' });
  localStorage.setItem('planer_active_group_id', grp.id);
  showToast('Группа создана!');
  await renderGroup();
}

async function addMemberByEmail() {
  const inp = document.getElementById('invite-member-email');
  const email = (inp ? inp.value.trim().toLowerCase() : '');
  const role = document.getElementById('invite-member-role')?.value || 'editor';
  if (!email) return showToast('Введите Email участника');
  const { data: found } = await sb.from('profiles').select('id, full_name').ilike('email', email).maybeSingle();
  if (!found) return showToast('Пользователь с таким Email еще не зарегистрировался');
  const { error } = await sb.from('group_members').insert({ group_id: state.group.id, user_id: found.id, role });
  if (error) return showToast('Ошибка: ' + error.message);
  if (inp) inp.value = '';
  showToast(`${found.full_name} добавлен в группу!`);
  await renderGroup();
}

async function selectActiveGroup(gid) {
  localStorage.setItem('planer_active_group_id', gid);
  await renderGroup();
}

async function renderGroup() {
  const noGroup = document.getElementById('no-group-box');
  const adminBox = document.getElementById('group-admin-box');
  if (!noGroup || !adminBox || !state.user) return;
  try {
    const { data: gm } = await sb.from('group_members').select('group_id, role').eq('user_id', state.user.id);
    if (!gm || gm.length === 0) {
      state.allGroups = [];
      state.group = null;
      noGroup.classList.remove('hidden');
      adminBox.classList.add('hidden');
      return;
    }
    const { data: grps } = await sb.from('groups').select('*').in('id', gm.map(x => x.group_id));
    state.allGroups = (grps || []).map(g => ({ ...g, my_role: gm.find(x => x.group_id === g.id)?.role || 'editor' }));
    const savedId = localStorage.getItem('planer_active_group_id');
    state.group = state.allGroups.find(g => g.id === savedId) || state.allGroups[0] || null;
    if (!state.group) return;

    noGroup.classList.add('hidden');
    adminBox.classList.remove('hidden');

    const { data: allMem } = await sb.from('group_members').select('group_id, user_id, role').eq('group_id', state.group.id);
    const userIds = (allMem || []).map(m => m.user_id);
    const { data: profs } = userIds.length ? await sb.from('profiles').select('id, full_name, email').in('id', userIds) : { data: [] };
    state.members = (allMem || []).map(m => ({ ...m, profile: (profs || []).find(p => p.id === m.user_id) || { full_name: 'Участник', email: '' } }));

    let switcher = document.getElementById('my-groups-switcher');
    if (!switcher) {
      switcher = document.createElement('div');
      switcher.id = 'my-groups-switcher';
      switcher.style.cssText = 'margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--border);';
      adminBox.insertBefore(switcher, adminBox.firstChild);
    }
    switcher.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong style="font-size:13px;">Мои группы (${state.allGroups.length})</strong>
        <button type="button" id="btn-create-extra-group" class="btn-secondary btn-xs">+ Новая группа</button>
      </div>
      <div class="chips-grid" style="margin-bottom:0;">
        ${state.allGroups.map(g => {
          const adm = g.owner_id === state.user.id || g.my_role === 'admin';
          return `<button type="button" class="chip ${g.id === state.group.id ? 'active' : ''}" data-gid="${g.id}">${adm ? '👑' : '👤'} ${g.name}</button>`;
        }).join('')}
      </div>
    `;
    switcher.querySelectorAll('button[data-gid]').forEach(btn => btn.addEventListener('click', () => selectActiveGroup(btn.dataset.gid)));
    document.getElementById('btn-create-extra-group').addEventListener('click', async () => {
      const name = prompt('Название новой группы:');
      if (!name || !name.trim()) return;
      const inviteCode = Math.random().toString(36).substring(2, 10);
      const { data: grp, error } = await sb.from('groups').insert({ name: name.trim(), owner_id: state.user.id, invite_code: inviteCode }).select().single();
      if (!error && grp) {
        await sb.from('group_members').insert({ group_id: grp.id, user_id: state.user.id, role: 'admin' });
        localStorage.setItem('planer_active_group_id', grp.id);
        showToast('Новая группа создана!');
        await renderGroup();
      }
    });

    const isAdmin = state.group.owner_id === state.user.id || state.group.my_role === 'admin';
    if (document.getElementById('group-title-display')) document.getElementById('group-title-display').textContent = state.group.name;
    if (document.getElementById('group-role-badge')) document.getElementById('group-role-badge').textContent = isAdmin ? '👑 Администратор' : '👤 Участник';
    const rBadgeEl = document.getElementById('group-role-badge');
    let delGrpBtn = document.getElementById('btn-delete-active-group');
    if (isAdmin && !delGrpBtn && rBadgeEl && rBadgeEl.parentElement) {
      delGrpBtn = document.createElement('button');
      delGrpBtn.id = 'btn-delete-active-group';
      delGrpBtn.type = 'button';
      delGrpBtn.className = 'btn-danger btn-xs';
      delGrpBtn.style.marginLeft = '8px';
      delGrpBtn.textContent = '🗑️ Удалить группу';
      rBadgeEl.parentElement.appendChild(delGrpBtn);
      delGrpBtn.addEventListener('click', async () => {
        if (!confirm(`Точно удалить группу «${state.group.name}» для всех участников?`)) return;
        const gid = state.group.id;
        await sb.from('group_members').delete().eq('group_id', gid);
        const { error } = await sb.from('groups').delete().eq('id', gid);
        if (error) return showToast('Ошибка удаления: ' + error.message);
        localStorage.removeItem('planer_active_group_id');
        showToast('Группа удалена');
        await renderGroup();
      });
    } else if (delGrpBtn) {
      delGrpBtn.classList.toggle('hidden', !isAdmin);
    }
    const invCtrl = document.getElementById('admin-invite-controls');
    if (invCtrl) {
      invCtrl.classList.toggle('hidden', !isAdmin);
      if (isAdmin && !document.getElementById('invite-link-box')) {
        const linkBox = document.createElement('div');
        linkBox.id = 'invite-link-box';
        linkBox.style.cssText = 'margin-top:12px;padding-top:12px;border-top:1px solid var(--border);';
        linkBox.innerHTML = `
          <div style="font-size:13px;font-weight:600;margin-bottom:6px;">Быстрая ссылка-приглашение</div>
          <div class="btn-row" style="margin-top:0;">
            <button type="button" id="copy-invite-link-btn" class="btn-secondary btn-sm">🔗 Скопировать ссылку</button>
            <button type="button" id="reset-invite-link-btn" class="btn-ghost btn-sm">🔄 Сбросить</button>
          </div>
        `;
        invCtrl.appendChild(linkBox);
        document.getElementById('copy-invite-link-btn').addEventListener('click', async () => {
          let code = state.group.invite_code;
          if (!code) {
            code = Math.random().toString(36).substring(2, 10);
            await sb.from('groups').update({ invite_code: code }).eq('id', state.group.id);
            state.group.invite_code = code;
          }
          await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?invite=${code}`);
          showToast('Ссылка-приглашение скопирована!');
        });
        document.getElementById('reset-invite-link-btn').addEventListener('click', async () => {
          const newCode = Math.random().toString(36).substring(2, 10);
          await sb.from('groups').update({ invite_code: newCode }).eq('id', state.group.id);
          state.group.invite_code = newCode;
          showToast('Старая ссылка отключена, создана новая');
        });
      }
    }

    const list = document.getElementById('group-members-list');
    if (list) {
      list.innerHTML = state.members.map(m => `
        <div class="member-item">
          <div><strong>${m.profile?.full_name || 'Участник'}</strong><div class="muted" style="margin:0;">${m.profile?.email || ''} • ${m.role}</div></div>
          ${isAdmin && m.user_id !== state.user.id ? `<button type="button" class="btn-danger btn-xs" data-uid="${m.user_id}">Удалить</button>` : ''}
          ${!isAdmin && m.user_id === state.user.id ? `<button type="button" class="btn-danger btn-xs" data-leave-uid="${m.user_id}">Выйти</button>` : ''}
        </div>
      `).join('');
      list.querySelectorAll('button[data-uid]').forEach(btn => btn.addEventListener('click', async () => {
        await sb.from('group_members').delete().eq('group_id', state.group.id).eq('user_id', btn.dataset.uid);
        showToast('Участник удален');
        await renderGroup();
      }));
      list.querySelectorAll('button[data-leave-uid]').forEach(btn => btn.addEventListener('click', async () => {
        await sb.from('group_members').delete().eq('group_id', state.group.id).eq('user_id', btn.dataset.leaveUid);
        localStorage.removeItem('planer_active_group_id');
        showToast('Вы вышли из группы');
        await renderGroup();
      }));
    }
  } catch (e) {}
}

function renderAll() {
  const name = state.profile?.full_name || 'Друг';
  if (document.getElementById('header-user-greeting')) document.getElementById('header-user-greeting').textContent = `Привет, ${name}!`;
  renderPlanner();
  renderHabits();
  renderBudget();
  renderSettings();
  renderGroup();
}

function renderPlanner() {
  if (document.getElementById('header-month-label')) document.getElementById('header-month-label').textContent = getMonthNameRu(state.selectedDate);
  const weekEnd = addDays(state.weekStart, 6);
  if (document.getElementById('week-range-title')) document.getElementById('week-range-title').textContent = `${formatDateRu(state.weekStart)} — ${formatDateRu(weekEnd)} ${weekEnd.slice(0, 4)}`;
  if (document.getElementById('week-number-subtitle')) {
    const startOfYear = new Date(state.weekStart.slice(0, 4) + '-01-01T12:00:00Z');
    const cur = new Date(state.weekStart + 'T12:00:00Z');
    const wNum = Math.max(1, Math.min(53, Math.ceil(((cur - startOfYear) / 86400000 + startOfYear.getUTCDay() + 1) / 7)));
    document.getElementById('week-number-subtitle').textContent = `Неделя ${wNum} • ${state.weekStart.slice(0, 4)} год`;
  }

  const dayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const strip = document.getElementById('days-strip');
  if (strip) {
    strip.innerHTML = dayNames.map((dn, idx) => {
      const iso = addDays(state.weekStart, idx);
      return `<button type="button" class="day-pill ${iso === state.selectedDate ? 'active' : ''}" data-date="${iso}"><span>${dn}</span><strong>${Number(iso.slice(8, 10))}</strong></button>`;
    }).join('');
    strip.querySelectorAll('.day-pill').forEach(btn => btn.addEventListener('click', () => { state.selectedDate = btn.dataset.date; renderPlanner(); }));
  }
  renderTasksList();
  const goals = state.tasks.filter(t => t.is_weekly_goal && t.due_date === state.weekStart);
  const gBox = document.getElementById('weekly-goals-list');
  if (gBox) {
    gBox.innerHTML = goals.length ? goals.map(g => `<div class="goal-row ${g.is_done ? 'done' : ''}" data-id="${g.id}"><span style="cursor:pointer;flex:1;">${g.is_done ? '✅' : '⬜'} ${g.title}</span><button type="button" class="mini-icon-btn danger">✕</button></div>`).join('') : '<div class="muted">Добавьте цели на неделю.</div>';
    gBox.querySelectorAll('.goal-row').forEach(el => {
      const goal = state.tasks.find(x => x.id === el.dataset.id);
      el.querySelector('span').addEventListener('click', async () => { goal.is_done = !goal.is_done; saveCache(); renderPlanner(); await sb.from('tasks').update({ is_done: goal.is_done }).eq('id', goal.id); });
      el.querySelector('button').addEventListener('click', async () => { state.tasks = state.tasks.filter(x => x.id !== goal.id); saveCache(); renderPlanner(); await sb.from('tasks').delete().eq('id', goal.id); });
    });
  }
}

function renderTasksList() {
  const dayNamesFull = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const dObj = new Date(state.selectedDate + 'T12:00:00Z');
  if (document.getElementById('selected-day-title')) document.getElementById('selected-day-title').textContent = `${dayNamesFull[dObj.getUTCDay()]}, ${formatDateRu(state.selectedDate)}`;

  const dayTasks = state.tasks.filter(t => !t.is_weekly_goal && t.due_date === state.selectedDate);
  const doneCount = dayTasks.filter(t => t.is_done).length;
  const pct = dayTasks.length ? Math.round((doneCount / dayTasks.length) * 100) : 0;
  if (document.getElementById('day-ring-percent')) document.getElementById('day-ring-percent').textContent = `${pct}%`;
  if (document.getElementById('day-tasks-summary')) document.getElementById('day-tasks-summary').textContent = `Выполнено ${doneCount} из ${dayTasks.length} задач`;
  const ring = document.getElementById('day-ring-circle');
  if (ring) ring.style.strokeDashoffset = 163.36 - (pct / 100) * 163.36;
  const summaryCard = document.getElementById('day-ring-percent')?.closest('.card');
  if (summaryCard) {
    summaryCard.style.display = 'block';
    const topRow = summaryCard.firstElementChild;
    if (topRow && topRow.id !== 'planner-focus-mini-strip') {
      topRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;';
    }

    let miniStrip = document.getElementById('planner-focus-mini-strip');
    if (!miniStrip) {
      miniStrip = document.createElement('div');
      miniStrip.id = 'planner-focus-mini-strip';
      miniStrip.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;width:100%;margin-top:14px;padding-top:14px;border-top:1px solid var(--border);cursor:pointer;';
      miniStrip.title = 'Нажмите, чтобы открыть раздел Фокус';
      miniStrip.addEventListener('click', () => switchNavTab('habits'));
      summaryCard.appendChild(miniStrip);
    }

    const dayFood = (state.foodLogs || []).filter(f => f.log_date === state.selectedDate);
    const eatenKcal = Math.round(dayFood.reduce((s, x) => s + (Number(x.kcal) || 0), 0));
    const normKcal = state.kbjuTarget?.kcal || 2000;
    const kcalPct = Math.min(100, Math.round((eatenKcal / normKcal) * 100));

    const actHabits = (state.habits || []).filter(h => h.is_active !== false);
    const totalSlots = actHabits.length * 7;
    let doneSlots = 0;
    if (totalSlots > 0) {
      for (let i = 0; i < 7; i++) {
        const dIso = addDays(state.weekStart, i);
        doneSlots += (state.habitLogs || []).filter(l => l.log_date === dIso && actHabits.some(h => h.id === l.habit_id)).length;
      }
    }
    const habPct = totalSlots ? Math.round((doneSlots / totalSlots) * 100) : 0;

    const myGoalsList = (state.focusGoals || []).filter(g => g.user_id === state.user?.id);
    const topGoal = myGoalsList.length > 0 ? myGoalsList[0] : ((state.focusGoals || []).length > 0 ? state.focusGoals[0] : null);
    let goalVal = 'Нет цели', goalSub = '+ Добавить', goalPct = 0;
    if (topGoal) {
      if (topGoal.goal_type === 'save') {
        const cur = Number(topGoal.current_amount) || 0;
        const trg = Math.max(1, Number(topGoal.target_amount) || 1);
        goalPct = Math.min(100, Math.round((cur / trg) * 100));
        goalVal = `${goalPct}%`;
        goalSub = `${cur.toLocaleString('ru-RU')} ₽`;
      } else if (topGoal.goal_type === 'weight') {
        const sW = Number(topGoal.daily_qty) || 0, tW = Number(topGoal.target_amount) || 0, cW = Number(topGoal.current_amount) || sW;
        const diff = Math.abs(sW - tW) || 1;
        const done = sW > tW ? Math.max(0, sW - cW) : Math.max(0, cW - sW);
        goalPct = Math.min(100, Math.round((done / diff) * 100));
        goalVal = `${cW} кг`;
        goalSub = `цель ${tW} кг`;
      } else {
        const todayMs = new Date(getTodayLocalIso() + 'T12:00:00Z').getTime();
        const startMs = new Date((topGoal.start_date || getTodayLocalIso()) + 'T12:00:00Z').getTime();
        const days = Math.max(0, Math.floor((todayMs - startMs) / 86400000));
        const ms = new Array(3, 7, 14, 21, 30, 60, 90, 180, 365);
        const nextM = ms.find(m => m > days) || (days + 30);
        goalPct = Math.min(100, Math.round((days / nextM) * 100));
        goalVal = `${days} дн.`;
        goalSub = topGoal.goal_type === 'quit'
          ? `+${Math.round(((days * (Number(topGoal.daily_qty) || 0)) / 20) * (Number(topGoal.pack_price) || 0))} ₽`
          : (topGoal.title || 'Цель');
      }
    }

    const makeMiniRing = (p, color) => {
      const r = 15, circ = 2 * Math.PI * r, off = circ - (p / 100) * circ;
      return `<svg width="36" height="36" viewBox="0 0 36 36" style="transform:rotate(-90deg);flex-shrink:0;">
        <circle cx="18" cy="18" r="${r}" fill="none" stroke="var(--border)" stroke-width="3.5"/>
        <circle cx="18" cy="18" r="${r}" fill="none" stroke="${color}" stroke-width="3.5" stroke-dasharray="${circ}" stroke-dashoffset="${off}" stroke-linecap="round"/>
      </svg>`;
    };

    miniStrip.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;background:var(--bg);padding:8px 10px;border-radius:12px;border:1px solid var(--border);">
        ${makeMiniRing(kcalPct, eatenKcal > normKcal ? '#ef4444' : 'var(--accent)')}
        <div style="min-width:0;">
          <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">🥗 ${eatenKcal}</div>
          <div class="muted" style="font-size:11px;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">из ${normKcal} ккал</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;background:var(--bg);padding:8px 10px;border-radius:12px;border:1px solid var(--border);">
        ${makeMiniRing(habPct, '#10b981')}
        <div style="min-width:0;">
          <div style="font-size:12px;font-weight:700;">✨ ${habPct}%</div>
          <div class="muted" style="font-size:11px;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">привычки</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;background:var(--bg);padding:8px 10px;border-radius:12px;border:1px solid var(--border);">
        ${makeMiniRing(goalPct, '#f59e0b')}
        <div style="min-width:0;">
          <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">🎯 ${goalVal}</div>
          <div class="muted" style="font-size:11px;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${goalSub}</div>
        </div>
      </div>
    `;
  }

  let filtered = dayTasks;
  if (state.taskFilter === 'personal') filtered = dayTasks.filter(t => !t.group_id);
  if (state.taskFilter === 'group') filtered = dayTasks.filter(t => Boolean(t.group_id));
  if (state.taskFilter === 'mentions') filtered = dayTasks.filter(t => t.mentioned_user_id === state.user?.id);

  const listEl = document.getElementById('tasks-list');
  if (!listEl) return;
  listEl.innerHTML = filtered.length ? filtered.map(t => {
    const titleHtml = t.title.replace(/(@[^\s]+)/g, '<span class="mention-badge">$1</span>');
    return `
      <div class="task-item tag-${t.tag_color || 'none'} ${t.is_done ? 'done' : ''}" data-id="${t.id}">
        <button type="button" class="task-check">${t.is_done ? '✓' : ''}</button>
        <div class="task-body">
          <div class="task-title">${titleHtml}</div>
          <div class="task-meta">
            <span>${t.group_id ? '👥 Группа' : '🔒 Лично'}</span>
            ${t.due_time ? `<span>🕒 ${t.due_time}</span>` : ''}
          </div>
        </div>
        <div class="task-actions">
          <button type="button" class="mini-icon-btn task-bell" title="Напомнить в телефоне">🔔</button>
          ${state.group ? `<button type="button" class="mini-icon-btn task-scope" title="Переключить Лично/Группе">${t.group_id ? '👥' : '🔒'}</button>` : ''}
          <button type="button" class="mini-icon-btn danger task-del">✕</button>
        </div>
      </div>
    `;
  }).join('') : '<div class="card muted" style="text-align:center;">Задач пока нет.</div>';

  listEl.querySelectorAll('.task-item').forEach(row => {
    const task = state.tasks.find(x => x.id === row.dataset.id);
    row.querySelector('.task-check').addEventListener('click', async () => {
      task.is_done = !task.is_done;
      saveCache();
      renderTasksList();
      await sb.from('tasks').update({ is_done: task.is_done }).eq('id', task.id);
    });
    row.querySelector('.task-bell').addEventListener('click', () => {
      const dc = task.due_date.replace(/-/g, ''), tc = task.due_time ? task.due_time.replace(':', '') + '00' : '090000';
      const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART:${dc}T${tc}\r\nDTEND:${dc}T${tc}\r\nSUMMARY:${task.title}\r\nBEGIN:VALARM\r\nTRIGGER:-PT${state.profile?.reminder_minutes ?? 15}M\r\nACTION:DISPLAY\r\nDESCRIPTION:${task.title}\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
      a.download = `reminder-${task.due_date}.ics`;
      a.click();
    });
    row.querySelector('.task-scope')?.addEventListener('click', async () => {
      task.group_id = task.group_id ? null : state.group.id;
      saveCache();
      renderTasksList();
      await sb.from('tasks').update({ group_id: task.group_id }).eq('id', task.id);
    });
    row.querySelector('.task-del').addEventListener('click', async () => {
      state.tasks = state.tasks.filter(x => x.id !== task.id);
      saveCache();
      renderTasksList();
      await sb.from('tasks').delete().eq('id', task.id);
    });
  });
}

state.focusGoals = state.focusGoals || [];

async function loadFocusGoals() {
  if (!state.user) return;
  const { data } = await sb.from('focus_goals').select('*').order('created_at', { ascending: true });
  if (data) {
    state.focusGoals = data;
    saveCache();
  }
}

async function createFocusGoalModal() {
  const typeChoice = prompt('Выберите тип цели (введите цифру):\n1 — 🚭 Отказ от привычки / сигарет (счетчик дней и экономии)\n2 — 💰 Накопить сумму (копилка в ₽)\n3 — 🔥 Серия дней подряд (10 000 шагов, без сахара и др.)\n4 — ⚖️ Сбросить или набрать вес (кг)', '1');
  if (!typeChoice) return;
  const c = typeChoice.trim();
  const goal_type = c === '2' ? 'save' : (c === '3' ? 'streak' : (c === '4' ? 'weight' : 'quit'));

  const defaultTitle = goal_type === 'quit' ? 'Бросить курить' : (goal_type === 'save' ? 'Накопить на цель' : (goal_type === 'weight' ? 'Сбросить вес до цели' : '10 000 шагов каждый день'));
  const title = prompt('Название цели:', defaultTitle);
  if (!title || !title.trim()) return;

  const todayIso = new Date().toISOString().slice(0, 10);
  let start_date = todayIso;
  let daily_qty = 0, pack_price = 0, target_amount = 0, current_amount = 0;

  if (goal_type === 'quit') {
    const dIn = prompt('Дата начала отказа (ГГГГ-ММ-ДД):', todayIso);
    if (dIn) start_date = dIn.trim();
    daily_qty = Number(prompt('Сколько сигарет в день вы обычно курили? (например, 15):', '15') || 0);
    pack_price = Number(prompt('Цена одной пачки (20 шт.) в рублях (например, 220):', '220') || 0);
  } else if (goal_type === 'save') {
    target_amount = Number(prompt('Какую сумму нужно накопить (в ₽)?', '50000') || 0);
  } else if (goal_type === 'weight') {
    daily_qty = Number(prompt('Ваш стартовый вес сейчас (в кг, например 88.5):', '85') || 0);
    target_amount = Number(prompt('Желаемый вес (в кг, например 78):', '78') || 0);
    current_amount = daily_qty;
  } else {
    const dIn = prompt('Дата старта серии (ГГГГ-ММ-ДД):', todayIso);
    if (dIn) start_date = dIn.trim();
  }
  let group_id = null;
  if (state.group) {
    const shareChoice = prompt(`Показывать прогресс по этой цели участникам группы «${state.group.name}»?\n1 — 🔒 Только мне (лично)\n2 — 👥 Да, показывать группе`, '2');
    if (shareChoice && shareChoice.trim() === '2') group_id = state.group.id;
  }

  const newGoal = {
    id: crypto.randomUUID(),
    user_id: state.user.id,
    group_id,
    goal_type,
    title: title.trim(),
    start_date,
    daily_qty,
    pack_price,
    target_amount,
    current_amount
  };

  state.focusGoals.push(newGoal);
  saveCache();
  renderHabits();
  const { error } = await sb.from('focus_goals').insert(newGoal);
  if (error) showToast('Ошибка сохранения цели: ' + error.message);
  else showToast('Цель добавлена в Фокус!');
}

function renderFocusSection() {
  const habitsTab = document.getElementById('tab-habits');
  if (!habitsTab) return;

  let box = document.getElementById('focus-goals-container');
  if (!box) {
    box = document.createElement('div');
    box.id = 'focus-goals-container';
    box.className = 'card';
    box.style.marginBottom = '16px';
    habitsTab.insertBefore(box, habitsTab.firstChild);
  }

  const todayMs = new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z').getTime();
  const myGoals = state.focusGoals.filter(g => g.user_id === state.user.id);
  const groupGoals = state.group ? state.focusGoals.filter(g => g.group_id === state.group.id) : [];

  const formatGoalSummary = (g) => {
    if (g.goal_type === 'save') {
      const cur = Number(g.current_amount) || 0;
      const trg = Math.max(1, Number(g.target_amount) || 1);
      return `💰 ${g.title}: <strong>${cur.toLocaleString('ru-RU')} / ${trg.toLocaleString('ru-RU')} ₽</strong> (${Math.min(100, Math.round((cur / trg) * 100))}%)`;
    }
    if (g.goal_type === 'weight') {
      const startW = Number(g.daily_qty) || 0;
      const targetW = Number(g.target_amount) || 0;
      const curW = Number(g.current_amount) || startW;
      const diff = (curW - startW).toFixed(1);
      const sign = Number(diff) > 0 ? '+' : '';
      return `⚖️ ${g.title}: <strong>${curW} кг</strong> (${sign}${diff} кг от старта, цель ${targetW} кг)`;
    }
    const startMs = new Date((g.start_date || new Date().toISOString().slice(0, 10)) + 'T12:00:00Z').getTime();
    const days = Math.max(0, Math.floor((todayMs - startMs) / 86400000));
    if (g.goal_type === 'quit') {
      const notSmoked = Math.round(days * (Number(g.daily_qty) || 0));
      const savedRub = Math.round((notSmoked / 20) * (Number(g.pack_price) || 0));
      return `🚭 ${g.title}: <strong>${days} дн.</strong> без срыва • экономия <strong class="income-text">+${savedRub.toLocaleString('ru-RU')} ₽</strong>`;
    }
    return `🔥 ${g.title}: серия <strong>${days} дн.</strong> подряд`;
  };

  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <div>
        <h3 style="margin:0;">🎯 Мои цели и фокус</h3>
        <div class="muted" style="margin:2px 0 0;">Автоподсчет прогресса, чистых дней и экономии</div>
      </div>
      <button type="button" id="btn-add-focus-goal" class="btn-primary btn-sm">+ Цель</button>
    </div>
    ${myGoals.length === 0 ? '<div class="muted">Нажмите «+ Цель», чтобы запустить счетчик отказа от курения, копилку, вес или серию дней.</div>' : ''}
    <div style="display:flex;flex-direction:column;gap:12px;">
      ${myGoals.map(g => {
        const scopeBadge = g.group_id ? '<span class="badge" style="font-size:11px;">👥 В группе</span>' : '<span class="muted" style="font-size:11px;">🔒 Лично</span>';
        if (g.goal_type === 'save') {
          const cur = Number(g.current_amount) || 0;
          const trg = Math.max(1, Number(g.target_amount) || 1);
          const pct = Math.min(100, Math.round((cur / trg) * 100));
          return `
            <div class="habit-row-card" data-fgid="${g.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <div><strong>💰 ${g.title}</strong> ${scopeBadge}</div>
                <button type="button" class="mini-icon-btn danger fg-del">✕</button>
              </div>
              <div style="font-size:14px;margin-bottom:6px;">Накоплено: <strong>${cur.toLocaleString('ru-RU')} ₽</strong> из ${trg.toLocaleString('ru-RU')} ₽ (${pct}%)</div>
              <div style="height:8px;background:var(--border);border-radius:99px;overflow:hidden;margin-bottom:10px;">
                <div style="height:100%;width:${pct}%;background:var(--accent);"></div>
              </div>
              <div class="btn-row" style="margin-top:0;">
                <button type="button" class="btn-secondary btn-xs fg-deposit">+ Пополнить копилку</button>
                ${state.group ? `<button type="button" class="btn-ghost btn-xs fg-toggle-group">${g.group_id ? '🔒 Скрыть от группы' : '👥 Показать группе'}</button>` : ''}
              </div>
            </div>
          `;
        }
        if (g.goal_type === 'weight') {
          const startW = Number(g.daily_qty) || 0;
          const targetW = Number(g.target_amount) || 0;
          const curW = Number(g.current_amount) || startW;
          const totalDiff = Math.abs(startW - targetW) || 1;
          const doneDiff = startW > targetW ? Math.max(0, startW - curW) : Math.max(0, curW - startW);
          const pct = Math.min(100, Math.round((doneDiff / totalDiff) * 100));
          const leftW = Math.abs(curW - targetW).toFixed(1);
          return `
            <div class="habit-row-card" data-fgid="${g.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <div><strong>⚖️ ${g.title}</strong> ${scopeBadge}</div>
                <button type="button" class="mini-icon-btn danger fg-del">✕</button>
              </div>
              <div style="font-size:14px;margin-bottom:6px;">Сейчас: <strong>${curW} кг</strong> → Цель: <strong>${targetW} кг</strong> (осталось ${leftW} кг • ${pct}%)</div>
              <div style="height:8px;background:var(--border);border-radius:99px;overflow:hidden;margin-bottom:10px;">
                <div style="height:100%;width:${pct}%;background:var(--accent);"></div>
              </div>
              <div class="btn-row" style="margin-top:0;">
                <button type="button" class="btn-secondary btn-xs fg-weigh">⚖️ Записать новый вес</button>
                ${state.group ? `<button type="button" class="btn-ghost btn-xs fg-toggle-group">${g.group_id ? '🔒 Скрыть от группы' : '👥 Показать группе'}</button>` : ''}
              </div>
            </div>
          `;
        }

        const startMs = new Date((g.start_date || new Date().toISOString().slice(0, 10)) + 'T12:00:00Z').getTime();
        const days = Math.max(0, Math.floor((todayMs - startMs) / 86400000));
        const milestones = [3, 7, 14, 21, 30, 60, 90, 180, 365];
        const nextMilestone = milestones.find(m => m > days) || (days + 30);
        const pct = Math.min(100, Math.round((days / nextMilestone) * 100));

        if (g.goal_type === 'quit') {
          const notSmoked = Math.round(days * (Number(g.daily_qty) || 0));
          const savedRub = Math.round((notSmoked / 20) * (Number(g.pack_price) || 0));
          return `
            <div class="habit-row-card" data-fgid="${g.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <div><strong>🚭 ${g.title}</strong> ${scopeBadge}</div>
                <button type="button" class="mini-icon-btn danger fg-del">✕</button>
              </div>
              <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
                <div><span class="muted">Чистых дней:</span> <strong>${days} дн.</strong></div>
                <div><span class="muted">Не выкурено:</span> <strong>${notSmoked} шт.</strong></div>
                <div><span class="muted">Сэкономлено:</span> <strong class="income-text">+${savedRub.toLocaleString('ru-RU')} ₽</strong></div>
              </div>
              <div style="font-size:12px;margin-bottom:4px;" class="muted">До рубежа ${nextMilestone} дн. (${pct}%)</div>
              <div style="height:8px;background:var(--border);border-radius:99px;overflow:hidden;margin-bottom:10px;">
                <div style="height:100%;width:${pct}%;background:var(--accent);"></div>
              </div>
              <div class="btn-row" style="margin-top:0;">
                ${savedRub > 0 ? `<button type="button" class="btn-secondary btn-xs fg-to-budget" data-rub="${savedRub}">💸 В доход (+${savedRub} ₽)</button>` : ''}
                ${state.group ? `<button type="button" class="btn-ghost btn-xs fg-toggle-group">${g.group_id ? '🔒 Скрыть' : '👥 В группу'}</button>` : ''}
                <button type="button" class="btn-ghost btn-xs fg-reset">🔄 Сброс</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="habit-row-card" data-fgid="${g.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <div><strong>🔥 ${g.title}</strong> ${scopeBadge}</div>
              <button type="button" class="mini-icon-btn danger fg-del">✕</button>
            </div>
            <div style="font-size:14px;margin-bottom:6px;">Серия подряд: <strong>${days} дн.</strong> • Цель: ${nextMilestone} дн. (${pct}%)</div>
            <div style="height:8px;background:var(--border);border-radius:99px;overflow:hidden;margin-bottom:10px;">
              <div style="height:100%;width:${pct}%;background:var(--accent);"></div>
            </div>
            <div class="btn-row" style="margin-top:0;">
              ${state.group ? `<button type="button" class="btn-ghost btn-xs fg-toggle-group">${g.group_id ? '🔒 Скрыть от группы' : '👥 Показать группе'}</button>` : ''}
              <button type="button" class="btn-ghost btn-xs fg-reset">🔄 Сбросить серию</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>

    ${groupGoals.length > 0 ? `
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
        <h4 style="margin:0 0 8px;">🏆 Достижения группы «${state.group.name}»</h4>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${groupGoals.map(g => {
            const mem = (state.members || []).find(m => m.user_id === g.user_id);
            const author = g.user_id === state.user.id ? `${state.profile?.full_name || 'Вы'} (Вы)` : (mem?.profile?.full_name || 'Участник группы');
            return `
              <div class="settings-item" style="flex-direction:column;align-items:flex-start;gap:4px;">
                <span class="badge" style="font-size:11px;">👤 ${author}</span>
                <div style="font-size:13px;">${formatGoalSummary(g)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : ''}
  `;


  document.getElementById('btn-add-focus-goal')?.addEventListener('click', createFocusGoalModal);

  box.querySelectorAll('.habit-row-card').forEach(card => {
    const fg = state.focusGoals.find(x => x.id === card.dataset.fgid);
    if (!fg) return;

    card.querySelector('.fg-del')?.addEventListener('click', async () => {
      if (!confirm(`Удалить цель «${fg.title}»?`)) return;
      state.focusGoals = state.focusGoals.filter(x => x.id !== fg.id);
      saveCache();
      renderHabits();
      await sb.from('focus_goals').delete().eq('id', fg.id);
    });

    card.querySelector('.fg-reset')?.addEventListener('click', async () => {
      if (!confirm('Сбросить счетчик дней на сегодняшнюю дату?')) return;
      fg.start_date = new Date().toISOString().slice(0, 10);
      saveCache();
      renderHabits();
      await sb.from('focus_goals').update({ start_date: fg.start_date }).eq('id', fg.id);
    });

    card.querySelector('.fg-deposit')?.addEventListener('click', async () => {
      const add = Number(prompt('Сколько рублей добавить в копилку?', '1000') || 0);
      if (!add) return;
      fg.current_amount = (Number(fg.current_amount) || 0) + add;
      saveCache();
      renderHabits();
      await sb.from('focus_goals').update({ current_amount: fg.current_amount }).eq('id', fg.id);
    });

    card.querySelector('.fg-weigh')?.addEventListener('click', async () => {
      const nw = Number(prompt('Введите текущий вес на весах (в кг):', String(fg.current_amount || fg.daily_qty)) || 0);
      if (!nw) return;
      fg.current_amount = nw;
      saveCache();
      renderHabits();
      showToast(`Вес обновлен: ${nw} кг`);
      await sb.from('focus_goals').update({ current_amount: nw }).eq('id', fg.id);
    });
    
    card.querySelector('.fg-to-budget')?.addEventListener('click', async (e) => {
      const rub = Number(e.target.dataset.rub || 0);
      if (!rub) return;
      const tx = {
        id: crypto.randomUUID(),
        user_id: state.user.id,
        group_id: null,
        tx_type: 'income',
        amount: rub,
        category: 'Подработка',
        note: `Экономия: ${fg.title}`,
        tx_date: new Date().toISOString().slice(0, 10)
      };
      state.transactions.unshift(tx);
      saveCache();
      renderBudget();
      showToast(`+${rub.toLocaleString('ru-RU')} ₽ записано в личный бюджет!`);
      await sb.from('transactions').insert(tx);
    });
  });
}

state.foodLogs = state.foodLogs || [];
state.customFoods = state.customFoods || JSON.parse(localStorage.getItem('planer_custom_foods') || '[]');
state.kbjuTarget = JSON.parse(localStorage.getItem('planer_kbju_target') || '{"kcal":2000,"p":130,"f":65,"c":220}');
let cachedFoodsRu = null;

async function loadFoodLogs() {
  if (!state.user) return;
  const { data } = await sb.from('food_logs').select('*').order('created_at', { ascending: true });
  if (data) {
    state.foodLogs = data;
    saveCache();
  }
}

async function getFoodsRu() {
  if (cachedFoodsRu) return cachedFoodsRu;
  try {
    const resp = await fetch('foods_ru.csv');
    if (!resp.ok) return [];
    const text = await resp.text();
    const lines = text.split(/\r?\n/);
    const list = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      let name = '', rest = '';
      if (line.startsWith('"')) {
        const endQ = line.indexOf('",');
        if (endQ === -1) continue;
        name = line.slice(1, endQ);
        rest = line.slice(endQ + 2);
      } else {
        const firstComma = line.indexOf(',');
        if (firstComma === -1) continue;
        name = line.slice(0, firstComma);
        rest = line.slice(firstComma + 1);
      }
      const cols = rest.split(',');
      list.push({
        n: name.trim(),
        p: parseFloat(cols[0]) || 0,
        f: parseFloat(cols[1]) || 0,
        c: parseFloat(cols[2]) || 0,
        k: Math.round(parseFloat(cols[3]) || 0)
      });
    }
    cachedFoodsRu = list;
    return list;
  } catch (e) {
    return [];
  }
}

function calcKbjuNormModal() {
  const sex = prompt('Ваш пол (м / ж):', 'м');
  if (!sex) return;
  const age = Number(prompt('Возраст (лет):', '32') || 30);
  const height = Number(prompt('Рост (см):', '178') || 175);
  const weight = Number(prompt('Текущий вес (кг):', '82') || 75);
  const goal = prompt('Цель:\n1 — Сбросить вес (-15% ккал)\n2 — Поддерживать вес\n3 — Набрать массу (+15% ккал)', '1');

  let bmr = (10 * weight) + (6.25 * height) - (5 * age) + (sex.trim().toLowerCase().startsWith('ж') ? -161 : 5);
  let tdee = bmr * 1.375;
  if (goal === '1') tdee *= 0.85;
  if (goal === '3') tdee *= 1.15;

  const kcal = Math.round(tdee);
  const p = Math.round(weight * 1.6);
  const f = Math.round(weight * 0.9);
  const c = Math.max(50, Math.round((kcal - (p * 4 + f * 9)) / 4));

  state.kbjuTarget = { kcal, p, f, c };
  localStorage.setItem('planer_kbju_target', JSON.stringify(state.kbjuTarget));
  renderFoodSection();
  showToast(`Норма рассчитана: ${kcal} ккал/день`);
}

function renderFoodSection() {
  const habitsTab = document.getElementById('tab-habits');
  if (!habitsTab) return;

  let box = document.getElementById('food-kbju-container');
  if (!box) {
    box = document.createElement('div');
    box.id = 'food-kbju-container';
    box.className = 'card';
    box.style.marginBottom = '16px';
    const focusBox = document.getElementById('focus-goals-container');
    if (focusBox && focusBox.nextSibling) habitsTab.insertBefore(box, focusBox.nextSibling);
    else habitsTab.insertBefore(box, habitsTab.firstChild);
  }

  const dayFood = state.foodLogs.filter(f => f.log_date === state.selectedDate);
  const sum = dayFood.reduce((acc, item) => ({
    kcal: acc.kcal + (Number(item.kcal) || 0),
    p: acc.p + (Number(item.protein) || 0),
    f: acc.f + (Number(item.fat) || 0),
    c: acc.c + (Number(item.carbs) || 0)
  }), { kcal: 0, p: 0, f: 0, c: 0 });

  const trg = state.kbjuTarget;
  const pct = Math.min(100, Math.round((sum.kcal / (trg.kcal || 2000)) * 100));

  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <div>
        <h3 style="margin:0;">🥗 КБЖУ за день (${formatDateRu(state.selectedDate)})</h3>
        <div class="muted" style="margin:2px 0 0;">База продуктов (1 500+ блюд + добавленные в БД)</div>
      </div>
      <button type="button" id="btn-calc-kbju-norm" class="btn-secondary btn-xs">⚙️ Норма</button>
    </div>

    <div style="font-size:14px;margin-bottom:6px;">
      <strong>${Math.round(sum.kcal)}</strong> / ${trg.kcal} ккал (${pct}%) •
      <span class="muted">Б: ${Math.round(sum.p)}/${trg.p}г • Ж: ${Math.round(sum.f)}/${trg.f}г • У: ${Math.round(sum.c)}/${trg.c}г</span>
    </div>
    <div style="height:8px;background:var(--border);border-radius:99px;overflow:hidden;margin-bottom:12px;">
      <div style="height:100%;width:${pct}%;background:${sum.kcal > trg.kcal ? '#ef4444' : 'var(--accent)'};"></div>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <input type="text" id="off-search-input" placeholder="Поиск продукта (творог, борщ, курица, воппер)..." style="flex:1 1 200px;" />
      <button type="button" id="off-add-custom-btn" class="btn-secondary btn-sm">+ Добавить</button>
    </div>
    <div id="off-search-results" style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;"></div>

    <div style="display:flex;flex-direction:column;gap:6px;">
      ${dayFood.map(item => `
        <div class="settings-item" data-flid="${item.id}">
          <div>
            <strong>${item.title}</strong> (${item.grams} г)
            <div class="muted" style="margin:0;">${Math.round(item.kcal)} ккал • Б ${item.protein}г / Ж ${item.fat}г / У ${item.carbs}г</div>
          </div>
          <button type="button" class="mini-icon-btn danger fl-del">✕</button>
        </div>
      `).join('')}
    </div>
  `;

  document.getElementById('btn-calc-kbju-norm')?.addEventListener('click', calcKbjuNormModal);

  const runSearch = async () => {
    const q = document.getElementById('off-search-input')?.value.trim().toLowerCase();
    const resBox = document.getElementById('off-search-results');
    if (!q || q.length < 2 || !resBox) {
      if (resBox) resBox.innerHTML = '';
      return;
    }

    const csvFoods = await getFoodsRu();
    const found = [
      ...(state.customFoods || []).filter(item => item.n.toLowerCase().includes(q)),
      ...csvFoods.filter(item => item.n.toLowerCase().includes(q))
    ].slice(0, 10);

    if (!found.length) {
      resBox.innerHTML = '<div class="muted">Не найдено. Нажмите «+ Добавить», чтобы сохранить продукт в БД.</div>';
      return;
    }

    resBox.innerHTML = found.map((item, i) => `
      <div class="mention-item" style="display:flex;justify-content:space-between;align-items:center;" data-pidx="${i}">
        <div>
          <strong>${item.n}</strong>
          <div class="muted" style="margin:0;">На 100г: ${item.k} ккал (Б:${item.p} Ж:${item.f} У:${item.c})</div>
        </div>
        <button type="button" class="btn-secondary btn-xs">+ Съел</button>
      </div>
    `).join('');

    resBox.querySelectorAll('.mention-item').forEach(el => {
      el.addEventListener('click', async () => {
        const item = found[Number(el.dataset.pidx)];
        const grams = Number(prompt(`Сколько грамм съели (${item.n})?`, '150') || 0);
        if (!grams) return;
        const mult = grams / 100;
        const entry = {
          id: crypto.randomUUID(),
          user_id: state.user.id,
          log_date: state.selectedDate,
          title: item.n,
          grams,
          kcal: Math.round(item.k * mult),
          protein: Math.round(item.p * mult * 10) / 10,
          fat: Math.round(item.f * mult * 10) / 10,
          carbs: Math.round(item.c * mult * 10) / 10
        };
        state.foodLogs.push(entry);
        resBox.innerHTML = '';
        saveCache();
        renderFoodSection();
        await sb.from('food_logs').insert(entry);
      });
    });
  };

  document.getElementById('off-search-input')?.addEventListener('input', runSearch);

  document.getElementById('off-add-custom-btn')?.addEventListener('click', async () => {
    const title = prompt('Название нового продукта / блюда (на 100 г):', '');
    if (!title || !title.trim()) return;
    const k = Number(prompt('Калорийность на 100 г (ккал):', '150') || 0);
    const p = Number(prompt('Белки на 100 г (г):', '10') || 0);
    const f = Number(prompt('Жиры на 100 г (г):', '5') || 0);
    const c = Number(prompt('Углеводы на 100 г (г):', '15') || 0);

    const newFood = { n: title.trim(), k, p, f, c };
    state.customFoods = [newFood, ...(state.customFoods || [])];
    localStorage.setItem('planer_custom_foods', JSON.stringify(state.customFoods));

    const { error: cfErr } = await sb.from('custom_foods').insert({
      user_id: state.user.id,
      name: newFood.n,
      kcal: k,
      protein: p,
      fat: f,
      carbs: c
    });
    if (cfErr) showToast('Ошибка записи в БД: ' + cfErr.message);
    else showToast(`«${newFood.n}» сохранено в БД!`);

    const grams = Number(prompt(`Записать в дневник сегодня? Укажите граммы (или 0, чтобы только сохранить в БД):`, '150') || 0);
    if (grams > 0) {
      const mult = grams / 100;
      const entry = {
        id: crypto.randomUUID(),
        user_id: state.user.id,
        log_date: state.selectedDate,
        title: newFood.n,
        grams,
        kcal: Math.round(k * mult),
        protein: Math.round(p * mult * 10) / 10,
        fat: Math.round(f * mult * 10) / 10,
        carbs: Math.round(c * mult * 10) / 10
      };
      state.foodLogs.push(entry);
      saveCache();
      renderFoodSection();
      await sb.from('food_logs').insert(entry);
    }
  });

  box.querySelectorAll('.fl-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('[data-flid]').dataset.flid;
      state.foodLogs = state.foodLogs.filter(x => x.id !== id);
      saveCache();
      renderFoodSection();
      await sb.from('food_logs').delete().eq('id', id);
    });
  });
}

function renderHabits() {
  renderFocusSection();
  renderFoodSection();
  const active = state.habits.filter(h => h.is_active !== false);
  const matrix = document.getElementById('habits-matrix');
  if (matrix) {
    const dayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    matrix.innerHTML = active.length ? active.map(h => {
      let cnt = 0;
      const btns = dayLabels.map((lbl, idx) => {
        const iso = addDays(state.weekStart, idx);
        const chk = state.habitLogs.some(l => l.habit_id === h.id && l.log_date === iso);
        if (chk) cnt++;
        return `<button type="button" class="habit-day-btn ${chk ? 'checked' : ''}" data-hid="${h.id}" data-date="${iso}">${lbl}</button>`;
      }).join('');
      return `<div class="habit-row-card"><div class="habit-row-top"><span>${h.icon || '✨'} ${h.title}</span><span class="muted">${cnt}/7</span></div><div class="habit-days-grid">${btns}</div></div>`;
    }).join('') : '<div class="muted">Добавьте привычки в настройках.</div>';

    matrix.querySelectorAll('.habit-day-btn').forEach(btn => btn.addEventListener('click', async () => {
      const { hid, date } = btn.dataset;
      const ex = state.habitLogs.find(l => l.habit_id === hid && l.log_date === date);
      if (ex) {
        state.habitLogs = state.habitLogs.filter(l => l !== ex);
        saveCache();
        renderHabits();
        await sb.from('habit_logs').delete().eq('habit_id', hid).eq('log_date', date);
      } else {
        const row = { user_id: state.user.id, habit_id: hid, log_date: date };
        state.habitLogs.push(row);
        saveCache();
        renderHabits();
        await sb.from('habit_logs').insert(row);
      }
    }));
  }
  const wLog = state.wellnessLogs.find(w => w.log_date === state.selectedDate);
  if (document.getElementById('sleep-slider')) document.getElementById('sleep-slider').value = wLog?.sleep_score || 7;
  if (document.getElementById('mood-slider')) document.getElementById('mood-slider').value = wLog?.mood_score || 8;
  if (document.getElementById('wellness-note')) document.getElementById('wellness-note').value = wLog?.reflection || wLog?.note || '';
  updateWellnessPreview();
}

function renderBudget() {
  const type = document.getElementById('tx-type')?.value || 'expense';
  const sel = document.getElementById('tx-category');
  if (sel) sel.innerHTML = state.categories.filter(c => c.type === type).map(c => `<option value="${c.name}">${c.name}</option>`).join('');
  const scoped = state.transactions.filter(t => (state.budgetScope === 'group' ? (state.group && t.group_id === state.group.id) : !t.group_id) && (t.tx_date || '').startsWith(state.selectedDate.slice(0, 7)));
  let inc = 0, exp = 0;
  scoped.forEach(t => { if (t.tx_type === 'income') inc += Number(t.amount) || 0; else exp += Number(t.amount) || 0; });
  if (document.getElementById('budget-balance-val')) document.getElementById('budget-balance-val').textContent = `${(inc - exp).toLocaleString('ru-RU')} ₽`;
  if (document.getElementById('budget-income-val')) document.getElementById('budget-income-val').textContent = `${inc.toLocaleString('ru-RU')} ₽`;
  if (document.getElementById('budget-expense-val')) document.getElementById('budget-expense-val').textContent = `${exp.toLocaleString('ru-RU')} ₽`;
  const list = document.getElementById('transactions-list');
  if (!list) return;
  list.innerHTML = scoped.length ? scoped.map(t => `
    <div class="tx-item" data-id="${t.id}">
      <div>
        <strong>${t.category}</strong>
        <div class="muted" style="margin:0;">${t.tx_date}${t.note ? ` • ${t.note}` : ''}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <strong class="${t.tx_type === 'income' ? 'income-text' : 'expense-text'}">${t.tx_type === 'income' ? '+' : '-'}${Number(t.amount).toLocaleString('ru-RU')} ₽</strong>
        <button type="button" class="mini-icon-btn danger tx-del" title="Удалить">✕</button>
      </div>
    </div>
  `).join('') : '<div class="muted">Операций нет.</div>';

  list.querySelectorAll('.tx-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('.tx-item').dataset.id;
      state.transactions = state.transactions.filter(x => x.id !== id);
      saveCache();
      renderBudget();
      await sb.from('transactions').delete().eq('id', id);
    });
  });
}


function renderSettings() {
  if (state.profile) {
    if (document.getElementById('settings-display-name')) document.getElementById('settings-display-name').value = state.profile.full_name || '';
    if (document.getElementById('settings-carryover')) document.getElementById('settings-carryover').checked = state.profile.auto_carryover !== false;
    if (document.getElementById('settings-reminder-min')) document.getElementById('settings-reminder-min').value = String(state.profile.reminder_minutes ?? 15);
  }
  const hBox = document.getElementById('settings-habits-list');
  if (hBox) {
    hBox.innerHTML = state.habits.filter(h => h.is_active !== false).map(h => `<div class="settings-item"><span>${h.icon || '✨'} ${h.title}</span><button type="button" class="mini-icon-btn danger" data-hid="${h.id}">✕</button></div>`).join('');
    hBox.querySelectorAll('button[data-hid]').forEach(btn => btn.addEventListener('click', async () => { state.habits = state.habits.filter(h => h.id !== btn.dataset.hid); saveCache(); renderSettings(); renderHabits(); await sb.from('habits').delete().eq('id', btn.dataset.hid); }));
  }
  const cBox = document.getElementById('settings-categories-list');
  if (cBox) {
    cBox.innerHTML = state.categories.map((c, idx) => `<button type="button" class="chip active" data-idx="${idx}">${c.name} ✕</button>`).join('');
    cBox.querySelectorAll('button[data-idx]').forEach(btn => btn.addEventListener('click', async () => { state.categories.splice(Number(btn.dataset.idx), 1); saveCache(); renderSettings(); renderBudget(); await sb.from('profiles').update({ budget_categories: state.categories }).eq('id', state.user.id); }));
  }
  const secBox = document.querySelector('#tab-settings .settings-actions-stack');
  if (secBox && !document.getElementById('btn-export-merged-foods') && state.user?.email === 'apzbm@mail.ru') {
    const btn = document.createElement('button');
    btn.id = 'btn-export-merged-foods';
    btn.type = 'button';
    btn.className = 'btn-secondary full-width';
    btn.textContent = '🥗 Скачать объединённый foods_ru.csv (БД + файл)';
    btn.addEventListener('click', async () => {
      const csvFoods = await getFoodsRu();
      const { data: cfData } = await sb.from('custom_foods').select('*');
      const dbFoods = (cfData || []).map(x => ({ n: x.name, p: Number(x.protein) || 0, f: Number(x.fat) || 0, c: Number(x.carbs) || 0, k: Math.round(Number(x.kcal) || 0) }));
      const seen = new Set();
      const merged = [...dbFoods, ...csvFoods].filter(item => {
        const key = item.n.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const lines = ['Продукт,Белки,Жиры,Углеводы,Калорийность'];
      merged.forEach(item => {
        const safeName = item.n.includes(',') ? `"${item.n}"` : item.n;
        lines.push(`${safeName},${item.p},${item.f},${item.c},${item.k}`);
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }));
      a.download = 'foods_ru.csv';
      a.click();
      showToast(`Скачан объединённый foods_ru.csv (${merged.length} продуктов)!`);
    });
    secBox.insertBefore(btn, secBox.firstChild);
  }
  const settingsTab = document.getElementById('tab-settings');
  if (settingsTab && !document.getElementById('app-author-footer')) {
    const devFooter = document.createElement('div');
    devFooter.id = 'app-author-footer';
    devFooter.className = 'muted';
    devFooter.style.cssText = 'text-align:center;font-size:12px;margin:20px 0 80px;opacity:0.75;';
    devFooter.innerHTML = 'Разработчик: Пермяков А.Н. • <a href="privacy.html" target="_blank" style="color:var(--accent);text-decoration:underline;">Политика конфиденциальности</a>';
    settingsTab.appendChild(devFooter);
  }
}

async function saveProfileSettings() {
  const full_name = document.getElementById('settings-display-name')?.value.trim() || '';
  const auto_carryover = document.getElementById('settings-carryover')?.checked !== false;
  const reminder_minutes = Number(document.getElementById('settings-reminder-min')?.value || 15);
  state.profile = { ...state.profile, full_name, auto_carryover, reminder_minutes, theme: state.theme };
  saveCache();
  renderAll();
  showToast('Настройки сохранены');
  await sb.from('profiles').update({ full_name, auto_carryover, reminder_minutes, theme: state.theme }).eq('id', state.user.id);
}

async function addHabitFromSettings() {
  const inp = document.getElementById('settings-new-habit');
  if (!inp?.value.trim()) return;
  const habit = { id: crypto.randomUUID(), user_id: state.user.id, title: inp.value.trim(), icon: '✨', is_active: true };
  state.habits.push(habit);
  inp.value = '';
  saveCache();
  renderSettings();
  renderHabits();
  await sb.from('habits').insert(habit);
}

async function addBudgetCategoryFromSettings() {
  const inp = document.getElementById('settings-new-cat');
  if (!inp?.value.trim()) return;
  state.categories.push({ name: inp.value.trim(), type: 'expense' });
  inp.value = '';
  saveCache();
  renderSettings();
  renderBudget();
  await sb.from('profiles').update({ budget_categories: state.categories }).eq('id', state.user.id);
}

function exportDataToCSV() {
  const rows = [['Тип', 'Дата', 'Название', 'Сумма/Статус']];
  state.tasks.forEach(t => rows.push(['Задача', t.due_date, t.title, t.is_done ? 'Выполнено' : 'В работе']));
  state.transactions.forEach(tx => rows.push(['Бюджет', tx.tx_date, tx.category, `${tx.tx_type === 'income' ? '+' : '-'}${tx.amount} ₽`]));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.join(';')).join('\n')], { type: 'text/csv;charset=utf-8;' }));
  a.download = 'planer-2027-backup.csv';
  a.click();
}

async function changeUserPassword() {
  const inp = document.getElementById('settings-new-password');
  if (!inp || inp.value.length < 6) return showToast('Минимум 6 символов');
  const { error } = await sb.auth.updateUser({ password: inp.value });
  if (error) showToast(error.message);
  else { inp.value = ''; showToast('Пароль обновлен'); }
}

async function logoutUser() {
  localStorage.removeItem(CACHE_KEY);
  await sb.auth.signOut();
  location.reload();
}

window.switchNavTab = switchNavTab;
window.selectAppTheme = applyTheme;
window.changeWeek = changeWeek;
window.setTaskFilter = setTaskFilter;
window.toggleNewTaskVisibility = toggleNewTaskVisibility;
window.triggerMentionList = triggerMentionList;
window.createTask = createTask;
window.addWeeklyGoal = addWeeklyGoal;
window.updateWellnessPreview = updateWellnessPreview;
window.saveWellnessLog = saveWellnessLog;
window.setBudgetScope = setBudgetScope;
window.addTransaction = addTransaction;
window.createNewGroup = createNewGroup;
window.addMemberByEmail = addMemberByEmail;
window.saveProfileSettings = saveProfileSettings;
window.addHabitFromSettings = addHabitFromSettings;
window.addBudgetCategoryFromSettings = addBudgetCategoryFromSettings;
window.exportDataToCSV = exportDataToCSV;
window.changeUserPassword = changeUserPassword;
window.logoutUser = logoutUser;

document.addEventListener('DOMContentLoaded', initApp);

