// ============================================================================
// НАСТРОЙКИ ПОДКЛЮЧЕНИЯ К SUPABASE (УЖЕ ВШИТЫ ПОД ВАШ ПРОЕКТ Planer2027)
// ============================================================================
const SUPABASE_URL = 'https://fuppjooytivrzegcyfte.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_bG4xz6tmjNfTShLyts-NUg_NTivZqQb';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Регистрация Service Worker для работы PWA на iPhone и Android
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// ============================================================================
// ГЛОБАЛЬНОЕ СОСТОЯНИЕ ПРИЛОЖЕНИЯ
// ============================================================================
const state = {
  user: null,
  profile: null,
  group: null,
  myRole: null,
  members: [],
  profilesMap: {},
  weekStart: getInitialWeekStart(),
  plannerScope: 'personal', // 'personal' | 'group'
  budgetScope: 'personal',  // 'personal' | 'group'
  budgetMonth: 1,           // 1..12 (2027)
  txType: 'expense',
  tasks: [],
  habits: [],
  habitLogs: [],
  categories: [],
  transactions: [],
  realtimeChannel: null,
  // Данные онбординга
  obStep: 1,
  obTheme: 'olive',
  obHabits: new Set(['Спорт', '10 тыс. шагов', 'Чтение', 'Вода 2 л', 'Сон до 23:00']),
  obAllHabits: ['Спорт', '10 тыс. шагов', 'Чтение', 'Вода 2 л', 'Сон до 23:00', 'Без сахара', 'Медитация', 'Планирование'],
  obCategories: new Set(['Продукты', 'Кафе и доставка', 'Транспорт', 'ЖКХ и связь', 'Здоровье', 'Дом и покупки', 'Развлечения']),
  obAllCategories: ['Продукты', 'Кафе и доставка', 'Транспорт', 'ЖКХ и связь', 'Здоровье', 'Дом и покупки', 'Развлечения', 'Одежда', 'Подарки', 'Путешествия']
};

const MONTHS_RU = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const MONTHS_GEN = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'
];

const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const DAYS_FULL = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

// ============================================================================
// УТИЛИТЫ ДАТ И ФОРМАТИРОВАНИЯ
// ============================================================================
function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(date, days) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function getMonday(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1 - day);
  d.setDate(d.getDate() + diff);
  return d;
}

function getInitialWeekStart() {
  const today = new Date();
  if (today.getFullYear() === 2027) {
    return getMonday(today);
  }
  // Первая неделя планера 2027 стартует с понедельника 28 декабря 2026
  return new Date(2026, 11, 28);
}

function formatRub(val) {
  const num = Number(val) || 0;
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(num) + ' ₽';
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function applyTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'olive';
  document.documentElement.setAttribute('data-theme', t);
  state.obTheme = t;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// ИНИЦИАЛИЗАЦИЯ И АВТОРИЗАЦИЯ
// ============================================================================
document.addEventListener('DOMContentLoaded', async () => {
  bindEvents();
  const { data: { session } } = await sb.auth.getSession();
  if (session?.user) {
    await onSignedIn(session.user);
  } else {
    showScreen('auth-screen');
  }
});

function showScreen(screenId) {
  ['auth-screen', 'onboarding-screen', 'app-shell'].forEach(id => {
    document.getElementById(id).classList.toggle('hidden', id !== screenId);
  });
}

let authMode = 'login';

function bindEvents() {
  // Переключатель Вход / Регистрация
  document.querySelectorAll('#auth-tabs .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      authMode = btn.dataset.mode;
      document.querySelectorAll('#auth-tabs .pill-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.getElementById('auth-submit-btn').textContent = authMode === 'login' ? 'Войти' : 'Создать аккаунт';
    });
  });

  // Форма входа/регистрации
  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const btn = document.getElementById('auth-submit-btn');
    btn.disabled = true;

    try {
      if (authMode === 'login') {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await onSignedIn(data.user);
      } else {
        const { data, error } = await sb.auth.signUp({ email, password });
        if (error) throw error;
        if (data.user) {
          showToast('Аккаунт создан!');
          await onSignedIn(data.user);
        }
      }
    } catch (err) {
      showToast(err.message || 'Ошибка авторизации');
    } finally {
      btn.disabled = false;
    }
  });

  // Онбординг: радиокнопки пространства
  document.querySelectorAll('input[name="ob-space"]').forEach(r => {
    r.addEventListener('change', () => {
      document.getElementById('ob-invite-wrap').classList.toggle('hidden', r.value !== 'join_group');
    });
  });

  // Онбординг: добавление своей привычки
  document.getElementById('ob-add-habit-btn').addEventListener('click', () => {
    const inp = document.getElementById('ob-custom-habit');
    const val = inp.value.trim();
    if (!val) return;
    if (!state.obAllHabits.includes(val)) state.obAllHabits.push(val);
    state.obHabits.add(val);
    inp.value = '';
    renderOnboardingChips();
  });

  // Онбординг: добавление своей категории
  document.getElementById('ob-add-cat-btn').addEventListener('click', () => {
    const inp = document.getElementById('ob-custom-cat');
    const val = inp.value.trim();
    if (!val) return;
    if (!state.obAllCategories.includes(val)) state.obAllCategories.push(val);
    state.obCategories.add(val);
    inp.value = '';
    renderOnboardingChips();
  });

  // Онбординг: выбор темы
  document.querySelectorAll('[data-ob-theme]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-ob-theme]').forEach(b => b.classList.toggle('active', b === btn));
      applyTheme(btn.dataset.obTheme);
    });
  });

  // Онбординг: кнопки Назад / Далее
  document.getElementById('ob-prev-btn').addEventListener('click', () => {
    if (state.obStep > 1) {
      state.obStep--;
      updateOnboardingStepUI();
    }
  });

  document.getElementById('ob-next-btn').addEventListener('click', async () => {
    if (state.obStep < 3) {
      state.obStep++;
      updateOnboardingStepUI();
    } else {
      await finishOnboarding();
    }
  });

  // Нижняя навигация
  document.querySelectorAll('.bottom-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.bottom-nav .nav-item').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-view').forEach(v => v.classList.toggle('hidden', v.id !== `tab-${target}`));
    });
  });

  // Переключение темы в шапке
  document.getElementById('theme-toggle-btn').addEventListener('click', async () => {
    const nextTheme = state.profile?.theme === 'dark' ? 'olive' : 'dark';
    applyTheme(nextTheme);
    if (state.profile) {
      state.profile.theme = nextTheme;
      await sb.from('profiles').update({ theme: nextTheme }).eq('id', state.user.id);
    }
  });

  // Навигация по неделям
  document.getElementById('prev-week-btn').addEventListener('click', async () => {
    state.weekStart = addDays(state.weekStart, -7);
    await loadWeekData();
  });

  document.getElementById('next-week-btn').addEventListener('click', async () => {
    state.weekStart = addDays(state.weekStart, 7);
    await loadWeekData();
  });

  // Переключатель Личные / Общие дела
  document.querySelectorAll('#planner-scope-tabs .pill-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      state.plannerScope = btn.dataset.scope;
      document.querySelectorAll('#planner-scope-tabs .pill-btn').forEach(b => b.classList.toggle('active', b === btn));
      await loadWeekData();
    });
  });

  // Добавление цели недели
  document.getElementById('add-goal-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = document.getElementById('new-goal-input');
    const title = inp.value.trim();
    if (!title) return;
    inp.value = '';
    await createTask(toISODate(state.weekStart), title, true);
  });

  // Кнопка переноса невыполненных задач на сегодня
  document.getElementById('carry-over-btn').addEventListener('click', async () => {
    await carryOverPastTasks();
  });

  // Добавление привычки
  document.getElementById('add-habit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = document.getElementById('new-habit-input');
    const title = inp.value.trim();
    if (!title) return;
    inp.value = '';
    const { error } = await sb.from('habits').insert({
      user_id: state.user.id,
      title,
      sort_order: state.habits.length
    });
    if (error) showToast(error.message);
    else await loadWeekData();
  });

  // Трекер сна и настроения
  const sleepRange = document.getElementById('sleep-range');
  const moodRange = document.getElementById('mood-range');
  sleepRange.addEventListener('input', () => {
    document.getElementById('sleep-val-label').textContent = sleepRange.value;
  });
  moodRange.addEventListener('input', () => {
    document.getElementById('mood-val-label').textContent = moodRange.value;
  });

  const wellnessDate = document.getElementById('wellness-date');
  wellnessDate.value = toISODate(new Date());
  wellnessDate.addEventListener('change', () => loadWellnessForDate(wellnessDate.value));

  document.getElementById('save-wellness-btn').addEventListener('click', async () => {
    const logDate = wellnessDate.value || toISODate(new Date());
    const payload = {
      user_id: state.user.id,
      log_date: logDate,
      sleep_score: Number(sleepRange.value),
      mood_score: Number(moodRange.value),
      note: document.getElementById('wellness-note').value.trim()
    };
    const { error } = await sb.from('wellness_logs').upsert(payload);
    if (error) showToast(error.message);
    else showToast('Состояние сохранено');
  });

  // Бюджет: переключатель Личный / Семейный
  document.querySelectorAll('#budget-scope-tabs .pill-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      state.budgetScope = btn.dataset.bscope;
      document.querySelectorAll('#budget-scope-tabs .pill-btn').forEach(b => b.classList.toggle('active', b === btn));
      await loadBudgetData();
    });
  });

  // Бюджет: выбор месяца 2027
  const monthSel = document.getElementById('budget-month-select');
  MONTHS_RU.forEach((m, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx + 1);
    opt.textContent = `${m} 2027`;
    monthSel.appendChild(opt);
  });
  const now = new Date();
  state.budgetMonth = now.getFullYear() === 2027 ? now.getMonth() + 1 : 1;
  monthSel.value = String(state.budgetMonth);
  monthSel.addEventListener('change', async () => {
    state.budgetMonth = Number(monthSel.value);
    await loadBudgetData();
  });

  // Бюджет: тип операции (Расход / Доход)
  document.querySelectorAll('#tx-type-tabs .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.txType = btn.dataset.txtype;
      document.querySelectorAll('#tx-type-tabs .pill-btn').forEach(b => b.classList.toggle('active', b === btn));
      populateCategorySelect();
    });
  });

  // Бюджет: добавление операции
  document.getElementById('tx-date').value = toISODate(new Date());
  document.getElementById('add-tx-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = Number(document.getElementById('tx-amount').value);
    const txDate = document.getElementById('tx-date').value;
    const category = document.getElementById('tx-category').value;
    const comment = document.getElementById('tx-comment').value.trim();
    if (!amount || !txDate || !category) return;

    const groupId = state.budgetScope === 'group' && state.group ? state.group.id : null;
    const { error } = await sb.from('transactions').insert({
      user_id: state.user.id,
      group_id: groupId,
      type: state.txType,
      category,
      amount,
      tx_date: txDate,
      comment
    });
    if (error) {
      showToast(error.message);
    } else {
      document.getElementById('tx-amount').value = '';
      document.getElementById('tx-comment').value = '';
      showToast('Операция записана');
      await loadBudgetData();
    }
  });

  // Группа и админ-панель
  document.getElementById('create-group-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-group-name').value.trim() || 'Семейный планер';
    await createNewGroup(name);
    await loadGroupState();
    await loadAllAppData();
  });

  document.getElementById('join-group-btn').addEventListener('click', async () => {
    const code = document.getElementById('join-code-input').value.trim();
    if (!code) return;
    const { error } = await sb.rpc('join_group_by_code', { p_code: code });
    if (error) {
      showToast(error.message);
    } else {
      showToast('Вы вступили в группу!');
      await loadGroupState();
      await loadAllAppData();
    }
  });

  document.getElementById('copy-invite-btn').addEventListener('click', () => {
    if (!state.group) return;
    navigator.clipboard?.writeText(state.group.invite_code);
    showToast('Код приглашения скопирован');
  });

  document.getElementById('admin-add-member-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.group) return;
    const email = document.getElementById('admin-member-email').value.trim();
    const role = document.getElementById('admin-member-role').value;
    const { error } = await sb.rpc('admin_add_member_by_email', {
      p_group_id: state.group.id,
      p_email: email,
      p_role: role
    });
    if (error) {
      showToast(error.message);
    } else {
      document.getElementById('admin-member-email').value = '';
      showToast('Участник добавлен в группу');
      await loadGroupState();
    }
  });

  // Настройки профиля
  document.getElementById('save-name-btn').addEventListener('click', async () => {
    const name = document.getElementById('settings-name-input').value.trim();
    if (!name) return;
    const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', state.user.id);
    if (error) showToast(error.message);
    else {
      state.profile.display_name = name;
      updateHeader();
      showToast('Имя обновлено');
    }
  });

  document.getElementById('settings-auto-carry').addEventListener('change', async (e) => {
    const val = e.target.checked;
    state.profile.auto_carry_over = val;
    await sb.from('profiles').update({ auto_carry_over: val }).eq('id', state.user.id);
    showToast('Настройка переноса сохранена');
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await sb.auth.signOut();
    location.reload();
  });
}

// ============================================================================
// ЗАГРУЗКА ПРОФИЛЯ И ОНБОРДИНГ
// ============================================================================
async function onSignedIn(user) {
  state.user = user;
  let { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).single();

  if (!profile) {
    const { data: created } = await sb.from('profiles').insert({
      id: user.id,
      email: user.email,
      display_name: user.email.split('@')[0]
    }).select().single();
    profile = created;
  }

  state.profile = profile;
  applyTheme(profile.theme);

  if (!profile.onboarding_completed) {
    document.getElementById('ob-name').value = profile.display_name || '';
    renderOnboardingChips();
    updateOnboardingStepUI();
    showScreen('onboarding-screen');
  } else {
    await enterMainApp();
  }
}

function renderOnboardingChips() {
  const habitsBox = document.getElementById('ob-habits-presets');
  habitsBox.innerHTML = '';
  state.obAllHabits.forEach(h => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (state.obHabits.has(h) ? ' selected' : '');
    chip.textContent = h;
    chip.addEventListener('click', () => {
      if (state.obHabits.has(h)) state.obHabits.delete(h);
      else state.obHabits.add(h);
      chip.classList.toggle('selected');
    });
    habitsBox.appendChild(chip);
  });

  const catsBox = document.getElementById('ob-categories-presets');
  catsBox.innerHTML = '';
  state.obAllCategories.forEach(c => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (state.obCategories.has(c) ? ' selected' : '');
    chip.textContent = c;
    chip.addEventListener('click', () => {
      if (state.obCategories.has(c)) state.obCategories.delete(c);
      else state.obCategories.add(c);
      chip.classList.toggle('selected');
    });
    catsBox.appendChild(chip);
  });
}

function updateOnboardingStepUI() {
  document.getElementById('onboarding-step-label').textContent = `Шаг ${state.obStep} из 3`;
  document.getElementById('onboarding-progress-fill').style.width = `${state.obStep * 33.33}%`;
  document.querySelectorAll('.onboarding-step').forEach(el => {
    el.classList.toggle('hidden', Number(el.dataset.step) !== state.obStep);
  });
  document.getElementById('ob-prev-btn').classList.toggle('hidden', state.obStep === 1);
  document.getElementById('ob-next-btn').textContent = state.obStep === 3 ? 'Запустить планер' : 'Далее';
}

async function finishOnboarding() {
  const btn = document.getElementById('ob-next-btn');
  btn.disabled = true;

  try {
    const displayName = document.getElementById('ob-name').value.trim() || state.user.email.split('@')[0];
    const spaceChoice = document.querySelector('input[name="ob-space"]:checked')?.value || 'personal';
    const autoCarry = document.getElementById('ob-auto-carry').checked;

    // 1. Обработка группы
    let createdGroupId = null;
    if (spaceChoice === 'create_group') {
      createdGroupId = await createNewGroup('Семейный планер');
    } else if (spaceChoice === 'join_group') {
      const code = document.getElementById('ob-invite-code').value.trim();
      if (!code) throw new Error('Введите код приглашения группы');
      const { data: gid, error: joinErr } = await sb.rpc('join_group_by_code', { p_code: code });
      if (joinErr) throw joinErr;
      createdGroupId = gid;
    }

    // 2. Сохранение привычек
    const habitsArr = Array.from(state.obHabits).map((title, idx) => ({
      user_id: state.user.id,
      title,
      sort_order: idx
    }));
    if (habitsArr.length > 0) {
      await sb.from('habits').insert(habitsArr);
    }

    // 3. Сохранение категорий бюджета (расходы + базовые доходы)
    const catsArr = [
      ...Array.from(state.obCategories).map(name => ({
        user_id: state.user.id,
        group_id: null,
        type: 'expense',
        name
      })),
      { user_id: state.user.id, group_id: null, type: 'income', name: 'Зарплата' },
      { user_id: state.user.id, group_id: null, type: 'income', name: 'Подработка / Фриланс' },
      { user_id: state.user.id, group_id: null, type: 'income', name: 'Прочие доходы' }
    ];
    await sb.from('budget_categories').insert(catsArr);

    // 4. Обновление профиля
    const { data: updated } = await sb.from('profiles').update({
      display_name: displayName,
      auto_carry_over: autoCarry,
      theme: state.obTheme,
      onboarding_completed: true
    }).eq('id', state.user.id).select().single();

    state.profile = updated;
    await enterMainApp();
  } catch (err) {
    showToast(err.message || 'Ошибка сохранения анкеты');
  } finally {
    btn.disabled = false;
  }
}

async function createNewGroup(groupName) {
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  const { data: grp, error } = await sb.from('groups').insert({
    name: groupName,
    owner_id: state.user.id,
    invite_code: code
  }).select().single();
  if (error) throw error;

  await sb.from('group_members').insert({
    group_id: grp.id,
    user_id: state.user.id,
    role: 'admin'
  });

  // Базовые категории для семейного бюджета
  await sb.from('budget_categories').insert([
    { user_id: state.user.id, group_id: grp.id, type: 'expense', name: 'Продукты' },
    { user_id: state.user.id, group_id: grp.id, type: 'expense', name: 'ЖКХ и квартира' },
    { user_id: state.user.id, group_id: grp.id, type: 'expense', name: 'Дети и семья' },
    { user_id: state.user.id, group_id: grp.id, type: 'expense', name: 'Транспорт и авто' },
    { user_id: state.user.id, group_id: grp.id, type: 'expense', name: 'Отдых и покупки' },
    { user_id: state.user.id, group_id: grp.id, type: 'income', name: 'Общий бюджет / Пополнение' }
  ]);

  return grp.id;
}

// ============================================================================
// ЗАПУСК ОСНОВНОГО ПРИЛОЖЕНИЯ И REALTIME
// ============================================================================
async function enterMainApp() {
  showScreen('app-shell');
  document.getElementById('profile-email-label').textContent = state.user.email;
  document.getElementById('settings-name-input').value = state.profile.display_name || '';
  document.getElementById('settings-auto-carry').checked = Boolean(state.profile.auto_carry_over);

  await loadGroupState();
  updateHeader();

  if (state.profile.auto_carry_over) {
    await carryOverPastTasks(true);
  }

  await loadAllAppData();
  await loadWellnessForDate(document.getElementById('wellness-date').value);
  subscribeRealtime();
}

function updateHeader() {
  document.getElementById('header-title').textContent = `Привет, ${state.profile.display_name || 'друг'}`;
  document.getElementById('header-subtitle').textContent = state.group
    ? `Группа: ${state.group.name}`
    : 'Личный режим · 2027';
}

async function loadAllAppData() {
  await Promise.all([loadWeekData(), loadBudgetData()]);
}

function subscribeRealtime() {
  if (state.realtimeChannel) {
    sb.removeChannel(state.realtimeChannel);
  }
  state.realtimeChannel = sb.channel('planer-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => loadWeekData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'habit_logs' }, () => loadWeekData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => loadBudgetData())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, () => loadGroupState())
    .subscribe();
}

// ============================================================================
// ГРУППА И АДМИН-ПАНЕЛЬ
// ============================================================================
async function loadGroupState() {
  const { data: memberships } = await sb.from('group_members')
    .select('group_id, role, groups(*)')
    .eq('user_id', state.user.id);

  if (memberships && memberships.length > 0 && memberships[0].groups) {
    const m = memberships[0];
    state.group = m.groups;
    state.myRole = m.groups.owner_id === state.user.id ? 'admin' : m.role;

    document.getElementById('planner-scope-tabs').classList.remove('hidden');
    document.getElementById('budget-scope-tabs').classList.remove('hidden');
    document.getElementById('no-group-box').classList.add('hidden');
    document.getElementById('has-group-box').classList.remove('hidden');

    document.getElementById('group-title-label').textContent = state.group.name;
    document.getElementById('group-invite-code').textContent = state.group.invite_code;
    document.getElementById('my-role-badge').textContent =
      state.myRole === 'admin' ? 'Администратор' : (state.myRole === 'editor' ? 'Редактор' : 'Просмотр');

    const isAdmin = state.myRole === 'admin';
    document.getElementById('admin-add-member-form').classList.toggle('hidden', !isAdmin);

    // Загрузка всех участников группы
    const { data: members } = await sb.from('group_members')
      .select('user_id, role, profiles(id, email, display_name)')
      .eq('group_id', state.group.id);

    state.members = members || [];
    state.members.forEach(item => {
      if (item.profiles) state.profilesMap[item.user_id] = item.profiles;
    });

    renderGroupMembers(isAdmin);
  } else {
    state.group = null;
    state.myRole = null;
    state.plannerScope = 'personal';
    state.budgetScope = 'personal';
    document.getElementById('planner-scope-tabs').classList.add('hidden');
    document.getElementById('budget-scope-tabs').classList.add('hidden');
    document.getElementById('no-group-box').classList.remove('hidden');
    document.getElementById('has-group-box').classList.add('hidden');
    document.getElementById('my-role-badge').textContent = 'Личный';
  }
}

function renderGroupMembers(isAdmin) {
  const list = document.getElementById('group-members-list');
  list.innerHTML = '';
  const roleNames = { admin: 'Админ', editor: 'Редактор', viewer: 'Просмотр' };

  state.members.forEach(m => {
    const p = m.profiles || {};
    const isOwner = state.group && state.group.owner_id === m.user_id;
    const row = document.createElement('div');
    row.className = 'member-item';
    row.innerHTML = `
      <div>
        <strong>${escapeHtml(p.display_name || p.email || 'Участник')}</strong>
        <small style="display:block;color:var(--text-muted)">${escapeHtml(p.email || '')} · ${isOwner ? 'Создатель' : roleNames[m.role]}</small>
      </div>
    `;

    if (isAdmin && !isOwner && m.user_id !== state.user.id) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm btn-danger';
      delBtn.textContent = 'Удалить';
      delBtn.addEventListener('click', async () => {
        const { error } = await sb.from('group_members')
          .delete()
          .eq('group_id', state.group.id)
          .eq('user_id', m.user_id);
        if (error) showToast(error.message);
        else {
          showToast('Участник удален из группы');
          await loadGroupState();
        }
      });
      row.appendChild(delBtn);
    }
    list.appendChild(row);
  });
}

// ============================================================================
// ПЛАНЕР 2027: НЕДЕЛЯ, ЗАДАЧИ И ПРИВЫЧКИ
// ============================================================================
async function loadWeekData() {
  const start = state.weekStart;
  const end = addDays(start, 6);
  const startStr = toISODate(start);
  const endStr = toISODate(end);

  // Обновляем заголовок недели
  const midDay = addDays(start, 3);
  const weekNum = Math.max(1, Math.round((start - new Date(2026, 11, 28)) / (7 * 86400000)) + 1);
  document.getElementById('week-range-label').textContent =
    `${start.getDate()} ${MONTHS_GEN[start.getMonth()]} — ${end.getDate()} ${MONTHS_GEN[end.getMonth()]} ${end.getFullYear()}`;
  document.getElementById('week-month-label').textContent =
    `${MONTHS_RU[midDay.getMonth()]} ${midDay.getFullYear()} · Неделя ${weekNum}`;

  // Загружаем задачи недели
  let query = sb.from('tasks')
    .select('*')
    .gte('task_date', startStr)
    .lte('task_date', endStr)
    .order('created_at', { ascending: true });

  if (state.plannerScope === 'group' && state.group) {
    query = query.eq('group_id', state.group.id);
  } else {
    query = query.is('group_id', null).eq('user_id', state.user.id);
  }

  const { data: tasks } = await query;
  state.tasks = tasks || [];

  // Проверяем, есть ли невыполненные задачи за прошедшие дни
  const todayStr = toISODate(new Date());
  const hasPastUnfinished = state.tasks.some(t => !t.is_weekly_goal && !t.completed && t.task_date < todayStr);
  document.getElementById('carry-over-btn').classList.toggle('hidden', !hasPastUnfinished);

  renderPlannerWeek();

  // Загружаем привычки и логи за неделю
  const { data: habits } = await sb.from('habits')
    .select('*')
    .eq('user_id', state.user.id)
    .order('sort_order', { ascending: true });
  state.habits = habits || [];

  const { data: logs } = await sb.from('habit_logs')
    .select('*')
    .eq('user_id', state.user.id)
    .gte('log_date', startStr)
    .lte('log_date', endStr);
  state.habitLogs = logs || [];

  renderHabitsMatrix();
}

function renderPlannerWeek() {
  const goalsList = document.getElementById('weekly-goals-list');
  goalsList.innerHTML = '';

  const goals = state.tasks.filter(t => t.is_weekly_goal);
  const dailyTasks = state.tasks.filter(t => !t.is_weekly_goal);

  goals.forEach(g => goalsList.appendChild(createTaskElement(g)));

  // Статистика и кольцевая диаграмма
  const total = dailyTasks.length;
  const done = dailyTasks.filter(t => t.completed).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  document.getElementById('stat-total-tasks').textContent = total;
  document.getElementById('stat-done-tasks').textContent = done;
  document.getElementById('stat-left-tasks').textContent = total - done;
  document.getElementById('week-ring-text').textContent = `${pct}%`;
  document.getElementById('week-ring-path').setAttribute('stroke-dasharray', `${pct}, 100`);

  // Карточки 7 дней (Пн - Вс)
  const daysContainer = document.getElementById('days-container');
  daysContainer.innerHTML = '';
  const todayStr = toISODate(new Date());

  for (let i = 0; i < 7; i++) {
    const dayDate = addDays(state.weekStart, i);
    const iso = toISODate(dayDate);
    const dayItems = dailyTasks.filter(t => t.task_date === iso);
    const dayDone = dayItems.filter(t => t.completed).length;
    const dayPct = dayItems.length > 0 ? Math.round((dayDone / dayItems.length) * 100) : 0;

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="day-card-header ${iso === todayStr ? 'today' : ''}">
        <div>
          <strong>${DAYS_FULL[i]}</strong>
          <small style="color:var(--text-muted);margin-left:6px;">${dayDate.getDate()} ${MONTHS_GEN[dayDate.getMonth()]}</small>
        </div>
        <span class="badge">${dayDone}/${dayItems.length} (${dayPct}%)</span>
      </div>
    `;

    const listEl = document.createElement('div');
    listEl.className = 'task-list';
    dayItems.forEach(item => listEl.appendChild(createTaskElement(item)));
    card.appendChild(listEl);

    const form = document.createElement('form');
    form.className = 'inline-input-row';
    form.innerHTML = `
      <input type="text" placeholder="Добавить задачу..." required />
      <button type="submit" class="btn btn-secondary">+</button>
    `;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = form.querySelector('input');
      const title = inp.value.trim();
      if (!title) return;
      inp.value = '';
      await createTask(iso, title, false);
    });
    card.appendChild(form);

    daysContainer.appendChild(card);
  }
}

function createTaskElement(task) {
  const row = document.createElement('div');
  row.className = 'task-item' + (task.completed ? ' done' : '');

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = task.completed;
  cb.addEventListener('change', async () => {
    await sb.from('tasks').update({ completed: cb.checked }).eq('id', task.id);
    await loadWeekData();
  });

  const span = document.createElement('span');
  span.textContent = task.title;

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'task-del-btn';
  del.textContent = '×';
  del.addEventListener('click', async () => {
    await sb.from('tasks').delete().eq('id', task.id);
    await loadWeekData();
  });

  row.append(cb, span, del);
  return row;
}

async function createTask(taskDate, title, isWeeklyGoal) {
  const groupId = state.plannerScope === 'group' && state.group ? state.group.id : null;
  const { error } = await sb.from('tasks').insert({
    user_id: state.user.id,
    group_id: groupId,
    task_date: taskDate,
    title,
    is_weekly_goal: isWeeklyGoal
  });
  if (error) showToast(error.message);
  else await loadWeekData();
}

async function carryOverPastTasks(silent = false) {
  const todayStr = toISODate(new Date());
  const { data: overdue } = await sb.from('tasks')
    .select('id')
    .eq('user_id', state.user.id)
    .is('group_id', null)
    .eq('is_weekly_goal', false)
    .eq('completed', false)
    .lt('task_date', todayStr);

  if (overdue && overdue.length > 0) {
    const ids = overdue.map(t => t.id);
    await sb.from('tasks').update({ task_date: todayStr }).in('id', ids);
    if (!silent) {
      showToast(`Перенесено задач: ${ids.length}`);
      await loadWeekData();
    }
  }
}

function renderHabitsMatrix() {
  const table = document.getElementById('habits-matrix');
  table.innerHTML = '';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  headRow.innerHTML = '<th>Привычка</th>' + DAYS_SHORT.map(d => `<th>${d}</th>`).join('');
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  const logSet = new Set(state.habitLogs.filter(l => l.completed).map(l => `${l.habit_id}_${l.log_date}`));
  let totalCells = state.habits.length * 7;
  let checkedCells = 0;

  state.habits.forEach(habit => {
    const tr = document.createElement('tr');
    const nameTd = document.createElement('td');
    nameTd.textContent = habit.title;
    tr.appendChild(nameTd);

    for (let i = 0; i < 7; i++) {
      const iso = toISODate(addDays(state.weekStart, i));
      const key = `${habit.id}_${iso}`;
      const isChecked = logSet.has(key);
      if (isChecked) checkedCells++;

      const td = document.createElement('td');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'habit-check-btn' + (isChecked ? ' checked' : '');
      btn.textContent = '✓';
      btn.addEventListener('click', async () => {
        if (isChecked) {
          await sb.from('habit_logs').delete().eq('habit_id', habit.id).eq('log_date', iso);
        } else {
          await sb.from('habit_logs').upsert({
            habit_id: habit.id,
            user_id: state.user.id,
            log_date: iso,
            completed: true
          });
        }
        await loadWeekData();
      });
      td.appendChild(btn);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  const pct = totalCells > 0 ? Math.round((checkedCells / totalCells) * 100) : 0;
  document.getElementById('habits-week-pct').textContent = `${pct}%`;
}

async function loadWellnessForDate(isoDate) {
  const { data } = await sb.from('wellness_logs')
    .select('*')
    .eq('user_id', state.user.id)
    .eq('log_date', isoDate)
    .maybeSingle();

  const sleep = data?.sleep_score || 8;
  const mood = data?.mood_score || 8;
  document.getElementById('sleep-range').value = sleep;
  document.getElementById('sleep-val-label').textContent = sleep;
  document.getElementById('mood-range').value = mood;
  document.getElementById('mood-val-label').textContent = mood;
  document.getElementById('wellness-note').value = data?.note || '';
}

// ============================================================================
// БЮДЖЕТ В РУБЛЯХ (₽)
// ============================================================================
async function loadBudgetData() {
  const isGroup = state.budgetScope === 'group' && state.group;

  // Загружаем категории
  let catQuery = sb.from('budget_categories').select('*');
  catQuery = isGroup
    ? catQuery.eq('group_id', state.group.id)
    : catQuery.is('group_id', null).eq('user_id', state.user.id);
  const { data: cats } = await catQuery;
  state.categories = cats || [];
  populateCategorySelect();

  // Диапазон выбранного месяца 2027
  const mStr = String(state.budgetMonth).padStart(2, '0');
  const startStr = `2027-${mStr}-01`;
  const lastDay = new Date(2027, state.budgetMonth, 0).getDate();
  const endStr = `2027-${mStr}-${String(lastDay).padStart(2, '0')}`;

  let txQuery = sb.from('transactions')
    .select('*')
    .gte('tx_date', startStr)
    .lte('tx_date', endStr)
    .order('tx_date', { ascending: false })
    .order('created_at', { ascending: false });

  txQuery = isGroup
    ? txQuery.eq('group_id', state.group.id)
    : txQuery.is('group_id', null).eq('user_id', state.user.id);

  const { data: txs } = await txQuery;
  state.transactions = txs || [];
  renderBudget();
}

function populateCategorySelect() {
  const sel = document.getElementById('tx-category');
  sel.innerHTML = '';
  const filtered = state.categories.filter(c => c.type === state.txType);

  if (filtered.length === 0) {
    const fallback = state.txType === 'expense'
      ? ['Продукты', 'Транспорт', 'Дом', 'Прочее']
      : ['Зарплата', 'Пополнение', 'Прочее'];
    fallback.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    });
  } else {
    filtered.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.name;
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
  }
}

function renderBudget() {
  let income = 0;
  let expense = 0;
  state.transactions.forEach(t => {
    if (t.type === 'income') income += Number(t.amount);
    else expense += Number(t.amount);
  });

  document.getElementById('kpi-income').textContent = formatRub(income);
  document.getElementById('kpi-expense').textContent = formatRub(expense);
  document.getElementById('kpi-balance').textContent = formatRub(income - expense);

  const list = document.getElementById('transactions-list');
  list.innerHTML = '';

  if (state.transactions.length === 0) {
    list.innerHTML = '<p class="subtitle" style="margin:0;">За этот месяц операций пока нет.</p>';
    return;
  }

  state.transactions.forEach(t => {
    const author = state.profilesMap[t.user_id]?.display_name || '';
    const d = parseISODate(t.tx_date);
    const dateLabel = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;

    const item = document.createElement('div');
    item.className = 'tx-item';
    item.innerHTML = `
      <div class="tx-meta">
        <strong>${escapeHtml(t.category)}</strong>
        <small>${dateLabel}${t.comment ? ' · ' + escapeHtml(t.comment) : ''}${state.budgetScope === 'group' && author ? ' · ' + escapeHtml(author) : ''}</small>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '-'}${formatRub(t.amount)}</span>
      </div>
    `;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'task-del-btn';
    del.textContent = '×';
    del.addEventListener('click', async () => {
      await sb.from('transactions').delete().eq('id', t.id);
      await loadBudgetData();
    });
    item.lastElementChild.appendChild(del);
    list.appendChild(item);
  });
}
