const SUPABASE_URL = 'https://fuppjooytivrzegcyfte.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_bG4xz6tmjNfTShLyts-NUg_NTivZqQb';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const CACHE_KEY = 'planer2027_cache_v3';

const state = {
  user: null,
  profile: null,
  group: null,
  members: [],
  tasks: [],
  habits: [],
  habitLogs: [],
  wellnessLogs: [],
  transactions: [],
  categories: [
    { name: 'Продукты', type: 'expense' },
    { name: 'Транспорт', type: 'expense' },
    { name: 'ЖКХ и связь', type: 'expense' },
    { name: 'Кафе', type: 'expense' },
    { name: 'Здоровье', type: 'expense' },
    { name: 'Зарплата', type: 'income' },
    { name: 'Подработка', type: 'income' }
  ],
  selectedDate: '2027-01-04',
  weekStart: '2027-01-04',
  taskFilter: 'all',
  newTaskShared: false,
  mentionedUserId: null,
  budgetScope: 'personal',
  theme: localStorage.getItem('planer_theme') || 'ice'
};

const PRESET_HABITS = [
  { icon: '💧', title: 'Вода 2 литра' },
  { icon: '🏃', title: 'Спорт / Зарядка' },
  { icon: '📚', title: 'Чтение 20 мин' },
  { icon: '🚶', title: '10 000 шагов' },
  { icon: '😴', title: 'Сон до 23:00' },
  { icon: '📵', title: 'Без соцсетей утром' }
];

const THEMES_LIST = [
  { id: 'ice', label: '❄️ Ледяная' },
  { id: 'polar', label: '🌌 Полярная ночь' },
  { id: 'graphite', label: '🏔️ Графит' },
  { id: 'sand', label: '🏜️ Теплый песок' },
  { id: 'olive', label: '🌿 Оливковый' }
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

function applyTheme(themeId) {
  const valid = THEMES_LIST.some(t => t.id === themeId) ? themeId : 'ice';
  state.theme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  localStorage.setItem('planer_theme', valid);
  renderThemePills();
}

function cycleTheme() {
  const idx = THEMES_LIST.findIndex(t => t.id === state.theme);
  const next = THEMES_LIST[(idx + 1) % THEMES_LIST.length];
  applyTheme(next.id);
  showToast(`Тема: ${next.label}`);
  if (state.user && state.profile) {
    sb.from('profiles').update({ theme: next.id }).eq('id', state.user.id).then(() => {});
  }
}

function saveCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      user: state.user,
      profile: state.profile,
      group: state.group,
      members: state.members,
      tasks: state.tasks,
      habits: state.habits,
      habitLogs: state.habitLogs,
      wellnessLogs: state.wellnessLogs,
      transactions: state.transactions,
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
  } catch (e) {
    return false;
  }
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

function getWeekNumber2027(weekStartIso) {
  const start = new Date('2027-01-04T12:00:00Z');
  const cur = new Date(weekStartIso + 'T12:00:00Z');
  const diff = Math.round((cur - start) / (7 * 86400000)) + 1;
  return Math.max(1, Math.min(52, diff));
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
    const { data: existing } = await sb.from('group_members')
      .select('id')
      .eq('group_id', grp.id)
      .eq('user_id', state.user.id)
      .maybeSingle();

    if (!existing) {
      const { error } = await sb.from('group_members').insert({
        group_id: grp.id,
        user_id: state.user.id,
        role: 'editor'
      });
      if (!error) showToast(`Вы вступили в группу «${grp.name}»!`);
    }
    localStorage.removeItem('planer_pending_invite');
  } catch (e) {}
}

async function initApp() {
  captureInviteParam();
  applyTheme(state.theme);
  bindEvents();

  const hasCache = loadCache();
  if (hasCache && state.profile?.onboarding_completed) {
    if (state.profile.theme) applyTheme(state.profile.theme);
    showScreen('app-screen');
    renderAll();
    syncFromCloud(true);
    return;
  }

  try {
    const { data, error } = await withTimeout(sb.auth.getSession(), 6000);
    if (error || !data?.session) {
      showScreen('auth-screen');
      return;
    }
    state.user = data.session.user;
    await loadUserData();
  } catch (err) {
    if (hasCache) {
      showScreen('app-screen');
      renderAll();
    } else {
      showScreen('auth-screen');
    }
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

async function loadUserData(silent = false) {
  if (!state.user) return;
  try {
    const { data: profile } = await withTimeout(
      sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle(),
      6000
    );

    if (!profile) {
      const { data: created } = await sb.from('profiles').insert({
        id: state.user.id,
        email: state.user.email,
        full_name: state.user.email.split('@')[0],
        theme: state.theme
      }).select().single();
      state.profile = created;
    } else {
      state.profile = profile;
    }

    if (state.profile?.theme) applyTheme(state.profile.theme);
    if (Array.isArray(state.profile?.budget_categories) && state.profile.budget_categories.length) {
      state.categories = state.profile.budget_categories;
    }

    await processPendingInvite();

    if (!state.profile?.onboarding_completed) {
      initOnboarding();
      showScreen('onboarding-screen');
      return;
    }

    const { data: memRows } = await sb.from('group_members').select('group_id, role').eq('user_id', state.user.id);

    if (memRows && memRows.length > 0) {
      const gids = memRows.map(m => m.group_id);
      const { data: grps } = await sb.from('groups').select('*').in('id', gids);
      state.allGroups = (grps || []).map(g => ({
        ...g,
        my_role: memRows.find(m => m.group_id === g.id)?.role || 'editor'
      }));
      const savedGid = localStorage.getItem('planer_active_group_id');
      state.group = state.allGroups.find(g => g.id === savedGid) || state.allGroups[0] || null;

      if (state.group) {
        const { data: allMem } = await sb.from('group_members').select('group_id, user_id, role').eq('group_id', state.group.id);
        const userIds = (allMem || []).map(m => m.user_id);
        const { data: profs } = userIds.length
          ? await sb.from('profiles').select('id, full_name, email').in('id', userIds)
          : { data: [] };
        state.members = (allMem || []).map(m => ({
          ...m,
          profile: (profs || []).find(p => p.id === m.user_id) || { full_name: 'Участник', email: '' }
        }));
      }
    } else {
      state.allGroups = [];
      state.group = null;
      state.members = [];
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

    saveCache();
    showScreen('app-screen');
    renderAll();
    setupRealtime();
  } catch (err) {
    if (loadCache()) {
      showScreen('app-screen');
      renderAll();
    } else {
      showScreen('auth-screen');
    }
  }
}

let realtimeSubscribed = false;
function setupRealtime() {
  if (realtimeSubscribed || !state.user) return;
  realtimeSubscribed = true;
  sb.channel('planer-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => syncFromCloud(true))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => syncFromCloud(true))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'habit_logs' }, () => syncFromCloud(true))
    .subscribe();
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
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Подключение...';
    }

    try {
      const res = authMode === 'login'
        ? await withTimeout(sb.auth.signInWithPassword({ email, password }), 8000)
        : await withTimeout(sb.auth.signUp({ email, password }), 8000);

      if (res.error) throw res.error;
      state.user = res.data.user;
      await loadUserData();
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message || 'Ошибка входа';
        errEl.classList.remove('hidden');
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = authMode === 'login' ? 'Войти' : 'Создать аккаунт';
      }
    }
  });

  on('quick-theme-btn', 'click', cycleTheme);
  on('theme-cycle-btn', 'click', cycleTheme);
  on('open-settings-btn', 'click', () => switchTab('settings'));

  document.querySelectorAll('.bottom-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  on('prev-week-btn', 'click', () => changeWeek(-1));
  on('next-week-btn', 'click', () => changeWeek(1));

  document.querySelectorAll('#task-filters .filter-pill').forEach(btn => {
    btn.addEventListener('click', () => setTaskFilter(btn.dataset.filter, btn));
  });

  on('toggle-task-scope', 'click', toggleTaskScope);
  on('mention-trigger-btn', 'click', triggerMentionList);

  const taskInput = getTaskInputEl();
  if (taskInput) {
    taskInput.addEventListener('input', () => {
      const val = taskInput.value;
      const match = val.match(/@([^\s@]*)$/);
      if (match && state.group) {
        showMentionDropdown(match[1].toLowerCase());
      } else {
        const dd = document.getElementById('mention-dropdown');
        if (dd) dd.classList.add('hidden');
      }
    });
    taskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') createTask();
    });
  }

  on('add-task-btn', 'click', createTask);
  on('add-goal-btn', addWeeklyGoal);

  on('sleep-range', 'input', (e) => {
    const el = document.getElementById('sleep-val');
    if (el) el.textContent = e.target.value;
  });
  on('mood-range', 'input', (e) => {
    const el = document.getElementById('mood-val');
    if (el) el.textContent = e.target.value;
  });
  on('save-wellness-btn', 'click', saveWellness);

  document.querySelectorAll('#budget-scope-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchBudgetScope(btn.dataset.scope, btn));
  });

  on('tx-type', 'change', renderBudgetCategoriesSelect);
  on('add-tx-btn', 'click', addTransaction);
  on('create-group-btn', 'click', createNewGroup);
  on('invite-member-btn', 'click', inviteMemberByEmail);

  on('settings-save-profile-btn', 'click', saveProfileSettings);
  on('settings-add-habit-btn', 'click', addHabitFromSettings);
  on('settings-add-cat-btn', 'click', addCategoryFromSettings);
  on('export-csv-btn', 'click', exportBackupCsv);
  on('change-password-btn', 'click', changeUserPassword);
  on('logout-btn', 'click', logoutUser);
}

function getTaskInputEl() {
  return document.getElementById('new-task-input') || document.getElementById('task-title-input');
}

function changeWeek(delta) {
  state.weekStart = addDays(state.weekStart, delta * 7);
  state.selectedDate = state.weekStart;
  renderPlanner();
}

function setTaskFilter(filter, btnEl) {
  state.taskFilter = filter || 'all';
  document.querySelectorAll('#task-filters .filter-pill, .filter-pill').forEach(b => {
    b.classList.toggle('active', b === btnEl || b.dataset.filter === state.taskFilter);
  });
  renderTasksList();
}

function toggleTaskScope() {
  if (!state.group) {
    showToast('Сначала создайте группу во вкладке «Группа»');
    return;
  }
  state.newTaskShared = !state.newTaskShared;
  updateScopeBtnUI();
}

function triggerMentionList() {
  if (!state.group || state.members.length === 0) {
    showToast('В группе пока нет других участников');
    return;
  }
  const taskInput = getTaskInputEl();
  if (taskInput) {
    taskInput.value += (taskInput.value && !taskInput.value.endsWith(' ') ? ' @' : '@');
    taskInput.focus();
    showMentionDropdown('');
  }
}

async function createTask() {
  const inp = getTaskInputEl();
  const title = inp ? inp.value.trim() : '';
  if (!title) {
    showToast('Введите текст задачи');
    return;
  }
  if (!state.user) {
    showToast('Сначала войдите в аккаунт');
    return;
  }

  const timeEl = document.getElementById('new-task-time') || document.getElementById('task-time-input');
  const tagEl = document.getElementById('new-task-tag') || document.getElementById('task-tag-select');
  const due_time = timeEl ? (timeEl.value || null) : null;
  const tag_color = tagEl ? (tagEl.value || 'none') : 'none';
  const isShared = state.newTaskShared && Boolean(state.group);

  const taskObj = {
    id: crypto.randomUUID(),
    user_id: state.user.id,
    group_id: isShared ? state.group.id : null,
    due_date: state.selectedDate,
    due_time,
    title,
    tag_color,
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
  if (error) showToast('Ошибка записи в базу: ' + error.message);
}

async function addWeeklyGoal() {
  const title = prompt('Введите цель недели:');
  if (!title || !title.trim()) return;
  const newGoal = {
    id: crypto.randomUUID(),
    user_id: state.user.id,
    due_date: state.weekStart,
    title: title.trim(),
    is_done: false,
    is_weekly_goal: true
  };
  state.tasks.push(newGoal);
  saveCache();
  renderPlanner();
  const { error } = await sb.from('tasks').insert(newGoal);
  if (error) showToast('Ошибка сохранения цели: ' + error.message);
}

async function saveWellness() {
  const sleep_score = Number(document.getElementById('sleep-range')?.value || 7);
  const mood_score = Number(document.getElementById('mood-range')?.value || 7);
  const reflection = (document.getElementById('reflection-input')?.value || '').trim();

  const idx = state.wellnessLogs.findIndex(w => w.log_date === state.selectedDate);
  const row = {
    user_id: state.user.id,
    log_date: state.selectedDate,
    sleep_score,
    mood_score,
    reflection,
    note: reflection
  };
  if (idx >= 0) state.wellnessLogs[idx] = row;
  else state.wellnessLogs.push(row);

  saveCache();
  showToast('Состояние сохранено');
  await sb.from('wellness_logs').upsert(row, { onConflict: 'user_id,log_date' });
}

function switchBudgetScope(scope, btnEl) {
  if (scope === 'group' && !state.group) {
    showToast('Создайте группу во вкладке «Группа»');
    return;
  }
  state.budgetScope = scope;
  document.querySelectorAll('#budget-scope-tabs .tab-btn').forEach(b => {
    b.classList.toggle('active', b === btnEl || b.dataset.scope === scope);
  });
  renderBudget();
}

async function addTransaction() {
  const tx_type = document.getElementById('tx-type')?.value || 'expense';
  const amount = Number(document.getElementById('tx-amount')?.value || 0);
  const category = document.getElementById('tx-category')?.value || 'Продукты';
  const note = (document.getElementById('tx-note')?.value || '').trim();

  if (!amount || amount <= 0) {
    showToast('Введите сумму в рублях');
    return;
  }

  const tx = {
    id: crypto.randomUUID(),
    user_id: state.user.id,
    group_id: state.budgetScope === 'group' && state.group ? state.group.id : null,
    tx_type,
    amount,
    category,
    note,
    tx_date: state.selectedDate
  };

  state.transactions.unshift(tx);
  if (document.getElementById('tx-amount')) document.getElementById('tx-amount').value = '';
  if (document.getElementById('tx-note')) document.getElementById('tx-note').value = '';
  saveCache();
  renderBudget();

  const { error } = await sb.from('transactions').insert(tx);
  if (error) showToast('Ошибка записи операции: ' + error.message);
}

async function createNewGroup() {
  if (!state.user) {
    showToast('Сначала войдите в аккаунт');
    return;
  }
  const inp = document.getElementById('new-group-name') || document.getElementById('group-name-input');
  const name = (inp ? inp.value.trim() : '') || 'Семейный планер';
  const inviteCode = Math.random().toString(36).substring(2, 10);

  const { data: grp, error } = await sb.from('groups').insert({
    name,
    owner_id: state.user.id,
    invite_code: inviteCode
  }).select().single();

  if (error) {
    showToast('Ошибка создания группы: ' + error.message);
    return;
  }
  await sb.from('group_members').insert({
    group_id: grp.id,
    user_id: state.user.id,
    role: 'admin'
  });
  showToast('Группа создана!');
  await loadUserData();
}

async function saveProfileSettings() {
  const full_name = (document.getElementById('settings-display-name') || document.getElementById('settings-name'))?.value.trim() || '';
  const auto_carryover = document.getElementById('settings-carryover')?.checked !== false;
  const reminder_minutes = Number(document.getElementById('settings-reminder-min')?.value || 15);
  state.profile = { ...state.profile, full_name, auto_carryover, reminder_minutes, theme: state.theme };
  saveCache();
  renderHeader();
  showToast('Настройки сохранены');
  await sb.from('profiles').update({ full_name, auto_carryover, reminder_minutes, theme: state.theme }).eq('id', state.user.id);
}

async function addHabitFromSettings() {
  const inp = document.getElementById('settings-new-habit');
  const title = inp ? inp.value.trim() : '';
  if (!title) return;
  const habit = { id: crypto.randomUUID(), user_id: state.user.id, title, icon: '✨', is_active: true };
  state.habits.push(habit);
  if (inp) inp.value = '';
  saveCache();
  renderSettings();
  renderHabits();
  await sb.from('habits').insert(habit);
}

async function addCategoryFromSettings() {
  const inp = document.getElementById('settings-new-cat');
  const name = inp ? inp.value.trim() : '';
  const type = document.getElementById('settings-new-cat-type')?.value || 'expense';
  if (!name) return;
  state.categories.push({ name, type });
  if (inp) inp.value = '';
  saveCache();
  renderSettings();
  renderBudgetCategoriesSelect();
  await sb.from('profiles').update({ budget_categories: state.categories }).eq('id', state.user.id);
}

async function changeUserPassword() {
  const inp = document.getElementById('settings-new-password');
  const pw = inp ? inp.value : '';
  if (pw.length < 6) return showToast('Пароль должен быть не менее 6 символов');
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) showToast('Ошибка: ' + error.message);
  else {
    if (inp) inp.value = '';
    showToast('Пароль успешно изменен');
  }
}

async function logoutUser() {
  localStorage.removeItem(CACHE_KEY);
  await sb.auth.signOut();
  location.reload();
}

window.saveProfileSettings = saveProfileSettings;
window.addHabitFromSettings = addHabitFromSettings;
window.addBudgetCategoryFromSettings = addCategoryFromSettings;
window.addCategoryFromSettings = addCategoryFromSettings;
window.changeUserPassword = changeUserPassword;
window.logoutUser = logoutUser;


function renderBudgetCategoriesSelect() {
  const typeEl = document.getElementById('tx-type');
  const sel = document.getElementById('tx-category');
  if (!typeEl || !sel) return;
  const type = typeEl.value;
  const filtered = state.categories.filter(c => c.type === type);
  sel.innerHTML = filtered.map(c => `<option value="${c.name}">${c.name}</option>`).join('');
}

function renderBudget() {
  renderBudgetCategoriesSelect();
  const monthPrefix = state.selectedDate.slice(0, 7);
  const scoped = state.transactions.filter(t => {
    const matchScope = state.budgetScope === 'group'
      ? (state.group && t.group_id === state.group.id)
      : !t.group_id;
    return matchScope && (t.tx_date || '').startsWith(monthPrefix);
  });

  let inc = 0;
  let exp = 0;
  scoped.forEach(t => {
    const val = Number(t.amount) || 0;
    if (t.tx_type === 'income') inc += val;
    else exp += val;
  });

  const bBal = document.getElementById('budget-balance-val') || document.getElementById('budget-balance');
  const bInc = document.getElementById('budget-income-val') || document.getElementById('budget-income');
  const bExp = document.getElementById('budget-expense-val') || document.getElementById('budget-expense');
  if (bBal) bBal.textContent = `${(inc - exp).toLocaleString('ru-RU')} ₽`;
  if (bInc) bInc.textContent = `+${inc.toLocaleString('ru-RU')} ₽`;
  if (bExp) bExp.textContent = `-${exp.toLocaleString('ru-RU')} ₽`;

  const listEl = document.getElementById('transactions-list');
  if (!listEl) return;
  if (!scoped.length) {
    listEl.innerHTML = `<div class="muted">Операций за этот месяц пока нет.</div>`;
    return;
  }

  listEl.innerHTML = scoped.map(t => `
    <div class="tx-item" data-id="${t.id}">
      <div>
        <strong>${t.category}</strong>
        <div class="muted" style="margin:0;">${t.tx_date}${t.note ? ` • ${t.note}` : ''}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <strong class="${t.tx_type === 'income' ? 'income-text' : 'expense-text'}">
          ${t.tx_type === 'income' ? '+' : '-'}${Number(t.amount).toLocaleString('ru-RU')} ₽
        </strong>
        <button type="button" class="mini-icon-btn danger">✕</button>
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('.tx-item').forEach(el => {
    const id = el.dataset.id;
    el.querySelector('button').addEventListener('click', async () => {
      state.transactions = state.transactions.filter(x => x.id !== id);
      saveCache();
      renderBudget();
      await sb.from('transactions').delete().eq('id', id);
    });
  });
}
async function inviteMemberByEmail() {
  const inp = document.getElementById('invite-member-email') || document.getElementById('invite-email');
  const email = (inp ? inp.value.trim().toLowerCase() : '');
  const role = (document.getElementById('invite-member-role') || document.getElementById('invite-role'))?.value || 'editor';
  if (!email) return showToast('Введите Email участника');

  const { data: found } = await sb.from('profiles').select('id, full_name').ilike('email', email).maybeSingle();
  if (!found) return showToast('Пользователь с таким Email еще не зарегистрировался');

  const { error } = await sb.from('group_members').insert({
    group_id: state.group.id,
    user_id: found.id,
    role
  });
  if (error) return showToast('Ошибка добавления: ' + error.message);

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
    state.allGroups = (grps || []).map(g => ({
      ...g,
      my_role: gm.find(x => x.group_id === g.id)?.role || 'editor'
    }));

    const savedId = localStorage.getItem('planer_active_group_id');
    state.group = state.allGroups.find(g => g.id === savedId) || state.allGroups[0] || null;
    if (!state.group) return;

    noGroup.classList.add('hidden');
    adminBox.classList.remove('hidden');

    const { data: allMem } = await sb.from('group_members').select('group_id, user_id, role').eq('group_id', state.group.id);
    const userIds = (allMem || []).map(m => m.user_id);
    const { data: profs } = userIds.length
      ? await sb.from('profiles').select('id, full_name, email').in('id', userIds)
      : { data: [] };

    state.members = (allMem || []).map(m => ({
      ...m,
      profile: (profs || []).find(p => p.id === m.user_id) || { full_name: 'Участник', email: '' }
    }));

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
          return `<button type="button" class="chip ${g.id === state.group.id ? 'active' : ''}" data-gid="${g.id}">
            ${adm ? '👑' : '👤'} ${g.name}
          </button>`;
        }).join('')}
      </div>
    `;

    switcher.querySelectorAll('button[data-gid]').forEach(btn => {
      btn.addEventListener('click', () => selectActiveGroup(btn.dataset.gid));
    });

    document.getElementById('btn-create-extra-group').addEventListener('click', async () => {
      const name = prompt('Название новой группы:');
      if (!name || !name.trim()) return;
      const inviteCode = Math.random().toString(36).substring(2, 10);
      const { data: grp, error } = await sb.from('groups').insert({
        name: name.trim(),
        owner_id: state.user.id,
        invite_code: inviteCode
      }).select().single();
      if (!error && grp) {
        await sb.from('group_members').insert({ group_id: grp.id, user_id: state.user.id, role: 'admin' });
        localStorage.setItem('planer_active_group_id', grp.id);
        showToast('Новая группа создана!');
        await renderGroup();
      }
    });

    const isAdmin = state.group.owner_id === state.user.id || state.group.my_role === 'admin';
    const gTitle = document.getElementById('group-title-display');
    const rBadge = document.getElementById('group-role-badge');
    const invCtrl = document.getElementById('admin-invite-controls');
    if (gTitle) gTitle.textContent = state.group.name;
    if (rBadge) rBadge.textContent = isAdmin ? '👑 Администратор' : '👤 Участник';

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
          const url = `${window.location.origin}${window.location.pathname}?invite=${code}`;
          await navigator.clipboard.writeText(url);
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
          <div>
            <strong>${m.profile?.full_name || 'Участник'}</strong>
            <div class="muted" style="margin:0;">${m.profile?.email || ''} • ${m.role}</div>
          </div>
          ${isAdmin && m.user_id !== state.user.id ? `<button type="button" class="btn-danger btn-xs" data-uid="${m.user_id}">Удалить</button>` : ''}
          ${!isAdmin && m.user_id === state.user.id ? `<button type="button" class="btn-danger btn-xs" data-leave-uid="${m.user_id}">Выйти</button>` : ''}
        </div>
      `).join('');

      list.querySelectorAll('button[data-uid]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await sb.from('group_members').delete().eq('group_id', state.group.id).eq('user_id', btn.dataset.uid);
          showToast('Участник удален');
          await renderGroup();
        });
      });

      list.querySelectorAll('button[data-leave-uid]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await sb.from('group_members').delete().eq('group_id', state.group.id).eq('user_id', btn.dataset.leaveUid);
          localStorage.removeItem('planer_active_group_id');
          showToast('Вы вышли из группы');
          await renderGroup();
        });
      });
    }
  } catch (err) {
    console.error('Ошибка загрузки групп:', err);
  }
}
window.addMemberByEmail = inviteMemberByEmail;
window.inviteMemberByEmail = inviteMemberByEmail;

function renderThemePills() {
  const box = document.getElementById('settings-theme-pills');
  if (!box) return;
  box.innerHTML = THEMES_LIST.map(t => `
    <button type="button" class="theme-pill ${state.theme === t.id ? 'active' : ''}" data-theme="${t.id}">
      ${t.label}
    </button>
  `).join('');

  box.querySelectorAll('.theme-pill').forEach(btn => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
  });
}

function renderSettings() {
  if (state.profile) {
    const nInp = document.getElementById('settings-name');
    const cInp = document.getElementById('settings-carryover');
    const rInp = document.getElementById('settings-reminder-min');
    if (nInp) nInp.value = state.profile.full_name || '';
    if (cInp) cInp.checked = state.profile.auto_carryover !== false;
    if (rInp) rInp.value = String(state.profile.reminder_minutes ?? 15);
  }
  renderThemePills();

  const hBox = document.getElementById('settings-habits-list');
  if (hBox) {
    hBox.innerHTML = state.habits.filter(h => h.is_active !== false).map(h => `
      <div class="settings-item">
        <span>${h.icon || '✨'} ${h.title}</span>
        <button type="button" class="mini-icon-btn danger" data-hid="${h.id}">✕</button>
      </div>
    `).join('');

    hBox.querySelectorAll('button[data-hid]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.hid;
        state.habits = state.habits.filter(h => h.id !== id);
        saveCache();
        renderSettings();
        renderHabits();
        await sb.from('habits').delete().eq('id', id);
      });
    });
  }

  const cBox = document.getElementById('settings-categories-list');
  if (cBox) {
    cBox.innerHTML = state.categories.map((c, idx) => `
      <div class="settings-item">
        <span>${c.name} <small class="muted">(${c.type === 'income' ? 'доход' : 'расход'})</small></span>
        <button type="button" class="mini-icon-btn danger" data-idx="${idx}">✕</button>
      </div>
    `).join('');

    cBox.querySelectorAll('button[data-idx]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.categories.splice(Number(btn.dataset.idx), 1);
        saveCache();
        renderSettings();
        renderBudgetCategoriesSelect();
        await sb.from('profiles').update({ budget_categories: state.categories }).eq('id', state.user.id);
      });
    });
  }
}

function exportBackupCsv() {
  const rows = [['Тип', 'Дата', 'Название/Категория', 'Сумма/Статус', 'Заметка']];
  state.tasks.forEach(t => rows.push(['Задача', t.due_date, t.title, t.is_done ? 'Выполнено' : 'В работе', t.due_time || '']));
  state.transactions.forEach(tx => rows.push(['Бюджет', tx.tx_date, tx.category, `${tx.tx_type === 'income' ? '+' : '-'}${tx.amount} ₽`, tx.note || '']));

  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planer-2027-backup-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Резервная копия выгружена');
}
window.selectAppTheme = applyTheme;
window.setBudgetScope = switchBudgetScope;

document.addEventListener('DOMContentLoaded', initApp);
