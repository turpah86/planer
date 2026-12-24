const SUPABASE_URL = 'https://fuppjooytivrzegcyfte.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_bG4xz6tmjNfTShLyts-NUg_NTivZqQb';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const DEFAULT_CATEGORIES = [
  'Продукты',
  'Жильё и ЖКХ',
  'Транспорт и авто',
  'Кафе и доставка',
  'Здоровье',
  'Одежда и покупки',
  'Зарплата / Доход'
];

const THEMES_META = {
  ice: { icon: '❄️', color: '#0284C7', label: 'Ледяная' },
  polar: { icon: '🌌', color: '#0B1120', label: 'Полярная ночь' },
  graphite: { icon: '🏔️', color: '#18181B', label: 'Графит' },
  sand: { icon: '🏜️', color: '#C85A32', label: 'Теплый песок' },
  olive: { icon: '🌿', color: '#556B44', label: 'Оливковая' }
};

const state = {
  user: null,
  profile: null,
  group: null,
  groupRole: null,
  groupMembers: [],
  weekIndex: 0,
  selectedDate: '2027-01-04',
  taskFilter: 'all',
  newTaskShared: false,
  selectedMentionUserId: null,
  budgetScope: 'personal',
  tasks: [],
  weeklyGoals: [],
  habits: [],
  habitLogs: [],
  wellnessLog: null,
  transactions: [],
  realtimeSub: null
};

document.addEventListener('DOMContentLoaded', async () => {
  initAuthUI();
  initOnboardingUI();
  initMentionInput();

  const savedTheme = localStorage.getItem('planer_theme') || 'ice';
  applyThemeLocally(savedTheme);

  const { data: { session } } = await sb.auth.getSession();
  if (session?.user) {
    state.user = session.user;
    await bootUserApp();
  } else {
    showScreen('auth-screen');
  }
});

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id)?.classList.add('active');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 2800);
}

function applyThemeLocally(themeKey) {
  const key = THEMES_META[themeKey] ? themeKey : 'ice';
  document.documentElement.setAttribute('data-theme', key);
  localStorage.setItem('planer_theme', key);

  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', THEMES_META[key].color);

  const quickBtn = document.getElementById('quick-theme-btn');
  if (quickBtn) quickBtn.textContent = THEMES_META[key].icon;

  document.querySelectorAll('.theme-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === key);
  });
}

async function selectAppTheme(themeKey, syncCloud = true) {
  applyThemeLocally(themeKey);
  if (syncCloud && state.user) {
    await sb.from('profiles').update({ theme: themeKey }).eq('id', state.user.id);
    if (state.profile) state.profile.theme = themeKey;
    showToast(`Тема: ${THEMES_META[themeKey].label}`);
  }
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'quick-theme-btn') {
    const keys = Object.keys(THEMES_META);
    const current = document.documentElement.getAttribute('data-theme') || 'ice';
    const next = keys[(keys.indexOf(current) + 1) % keys.length];
    selectAppTheme(next, true);
  }
});

function initAuthUI() {
  let mode = 'login';
  const tabs = document.querySelectorAll('#auth-tabs .tab-btn');
  const submitBtn = document.getElementById('auth-submit-btn');
  const errorBox = document.getElementById('auth-error');

  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      tabs.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      mode = btn.dataset.mode;
      submitBtn.textContent = mode === 'login' ? 'Войти' : 'Создать аккаунт';
      errorBox.classList.add('hidden');
    });
  });

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    errorBox.classList.add('hidden');
    submitBtn.disabled = true;

    try {
      let res;
      if (mode === 'login') {
        res = await sb.auth.signInWithPassword({ email, password });
      } else {
        res = await sb.auth.signUp({ email, password });
      }
      if (res.error) throw res.error;
      state.user = res.data.user;
      await bootUserApp();
    } catch (err) {
      errorBox.textContent = err.message || 'Ошибка авторизации';
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });
}

async function logoutUser() {
  await sb.auth.signOut();
  location.reload();
}

async function bootUserApp() {
  showScreen('loader-screen');

  let { data: profile } = await sb
    .from('profiles')
    .select('*')
    .eq('id', state.user.id)
    .single();

  if (!profile) {
    const { data: created } = await sb
      .from('profiles')
      .insert({
        id: state.user.id,
        email: state.user.email,
        display_name: state.user.email.split('@')[0],
        onboarding_completed: false,
        theme: 'ice',
        auto_carryover: true,
        reminder_minutes: 15,
        budget_categories: DEFAULT_CATEGORIES
      })
      .select()
      .single();
    profile = created;
  }

  state.profile = profile;
  if (profile.theme) applyThemeLocally(profile.theme);

  if (!profile.onboarding_completed) {
    document.getElementById('ob-name').value = profile.display_name || '';
    showScreen('onboarding-screen');
    return;
  }

  await loadGroupInfo();
  init2027CalendarPosition();

  if (profile.auto_carryover !== false) {
    await runAutoCarryover();
  }

  await refreshAllData();
  setupRealtime();
  renderAll();
  showScreen('app-screen');
}

function initOnboardingUI() {
  document.querySelectorAll('input[name="ob-space-mode"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      document.querySelectorAll('.radio-card').forEach(c => c.classList.remove('active'));
      e.target.closest('.radio-card').classList.add('active');
      document.getElementById('ob-group-name-wrap').classList.toggle('hidden', e.target.value !== 'create_group');
    });
  });

  document.querySelectorAll('#ob-habit-presets .chip, #ob-budget-cats .chip').forEach(chip => {
    chip.addEventListener('click', () => chip.classList.toggle('active'));
  });

  document.querySelectorAll('#ob-theme-selector .theme-pill').forEach(pill => {
    pill.addEventListener('click', () => applyThemeLocally(pill.dataset.theme));
  });
}

window.nextOnboardingStep = function(step) {
  document.querySelectorAll('.onboarding-step').forEach(s => s.classList.remove('active'));
  document.getElementById(`ob-step-${step}`)?.classList.add('active');
  document.querySelectorAll('.step-dot').forEach(d => {
    d.classList.toggle('active', Number(d.dataset.step) <= step);
  });
};

window.addCustomHabitPreset = function() {
  const input = document.getElementById('ob-custom-habit');
  const val = input.value.trim();
  if (!val) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'chip active';
  btn.dataset.icon = '✨';
  btn.dataset.title = val;
  btn.textContent = `✨ ${val}`;
  btn.addEventListener('click', () => btn.classList.toggle('active'));
  document.getElementById('ob-habit-presets').appendChild(btn);
  input.value = '';
};

window.finishOnboarding = async function() {
  const btn = document.getElementById('ob-finish-btn');
  btn.disabled = true;

  try {
    const displayName = document.getElementById('ob-name').value.trim() || state.user.email.split('@')[0];
    const spaceMode = document.querySelector('input[name="ob-space-mode"]:checked').value;
    const groupName = document.getElementById('ob-group-name').value.trim() || 'Семья';
    const autoCarryover = document.getElementById('ob-carryover').checked;
    const chosenTheme = document.documentElement.getAttribute('data-theme') || 'ice';

    const selectedCats = Array.from(document.querySelectorAll('#ob-budget-cats .chip.active'))
      .map(c => c.dataset.cat);
    const categories = selectedCats.length ? selectedCats : DEFAULT_CATEGORIES;

    await sb.from('profiles').update({
      display_name: displayName,
      onboarding_completed: true,
      auto_carryover: autoCarryover,
      theme: chosenTheme,
      budget_categories: categories
    }).eq('id', state.user.id);

    if (spaceMode === 'create_group') {
      const { data: grp } = await sb
        .from('groups')
        .insert({ name: groupName, owner_id: state.user.id })
        .select()
        .single();
      if (grp) {
        await sb.from('group_members').insert({
          group_id: grp.id,
          user_id: state.user.id,
          role: 'admin'
        });
      }
    }

    const habitChips = Array.from(document.querySelectorAll('#ob-habit-presets .chip.active'));
    if (habitChips.length) {
      const rows = habitChips.map((c, idx) => ({
        user_id: state.user.id,
        title: c.dataset.title,
        icon: c.dataset.icon || '✨',
        sort_order: idx
      }));
      await sb.from('habits').insert(rows);
    }

    await bootUserApp();
  } catch (err) {
    showToast('Ошибка сохранения настроек');
  } finally {
    btn.disabled = false;
  }
};

function init2027CalendarPosition() {
  const now = new Date();
  if (now.getFullYear() === 2027) {
    const start2027 = new Date(2027, 0, 4);
    const diffDays = Math.floor((now - start2027) / 86400000);
    state.weekIndex = Math.max(0, Math.min(51, Math.floor(diffDays / 7)));
    state.selectedDate = formatDateISO(now);
  } else {
    state.weekIndex = 0;
    state.selectedDate = '2027-01-04';
  }
}

function getWeekDates(weekIdx) {
  const base = new Date(2027, 0, 4 + weekIdx * 7);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    days.push(d);
  }
  return days;
}

function formatDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

window.changeWeek = async function(delta) {
  state.weekIndex = Math.max(0, Math.min(51, state.weekIndex + delta));
  const weekDays = getWeekDates(state.weekIndex);
  state.selectedDate = formatDateISO(weekDays[0]);
  await refreshAllData();
  renderAll();
};

window.selectDay = async function(isoDate) {
  state.selectedDate = isoDate;
  await loadWellnessForSelectedDay();
  renderPlanner();
  renderHabits();
};

async function runAutoCarryover() {
  const todayStr = new Date().getFullYear() === 2027 ? formatDateISO(new Date()) : '2027-01-04';
  await sb
    .from('tasks')
    .update({ task_date: todayStr })
    .eq('user_id', state.user.id)
    .eq('is_done', false)
    .eq('is_weekly_goal', false)
    .lt('task_date', todayStr);
}

async function loadGroupInfo() {
  const { data: memberships } = await sb
    .from('group_members')
    .select('group_id, role, groups(id, name, owner_id)')
    .eq('user_id', state.user.id);

  if (memberships && memberships.length > 0) {
    const m = memberships[0];
    state.group = m.groups;
    state.groupRole = m.role;

    const { data: members } = await sb
      .from('group_members')
      .select('id, user_id, role, profiles(id, display_name, email)')
      .eq('group_id', state.group.id);
    state.groupMembers = members || [];
  } else {
    state.group = null;
    state.groupRole = null;
    state.groupMembers = [];
  }
}

async function refreshAllData() {
  const weekDays = getWeekDates(state.weekIndex);
  const startIso = formatDateISO(weekDays[0]);
  const endIso = formatDateISO(weekDays[6]);
  const monthPrefix = state.selectedDate.slice(0, 7);

  const [tasksRes, habitsRes, logsRes, txRes] = await Promise.all([
    sb.from('tasks')
      .select('*, profiles:user_id(display_name)')
      .gte('task_date', startIso)
      .lte('task_date', endIso)
      .order('created_at', { ascending: true }),
    sb.from('habits')
      .select('*')
      .eq('user_id', state.user.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    sb.from('habit_logs')
      .select('*')
      .eq('user_id', state.user.id)
      .gte('log_date', startIso)
      .lte('log_date', endIso),
    sb.from('transactions')
      .select('*, profiles:user_id(display_name)')
      .gte('tx_date', `${monthPrefix}-01`)
      .lte('tx_date', `${monthPrefix}-31`)
      .order('tx_date', { ascending: false })
  ]);

  const allWeekTasks = tasksRes.data || [];
  state.tasks = allWeekTasks.filter(t => !t.is_weekly_goal);
  state.weeklyGoals = allWeekTasks.filter(t => t.is_weekly_goal);
  state.habits = habitsRes.data || [];
  state.habitLogs = logsRes.data || [];
  state.transactions = txRes.data || [];

  await loadWellnessForSelectedDay();
}

async function loadWellnessForSelectedDay() {
  const { data } = await sb
    .from('wellness_logs')
    .select('*')
    .eq('user_id', state.user.id)
    .eq('log_date', state.selectedDate)
    .maybeSingle();
  state.wellnessLog = data;
}

function setupRealtime() {
  if (state.realtimeSub) return;
  state.realtimeSub = sb
    .channel('planer-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, async () => {
      await refreshAllData();
      renderPlanner();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, async () => {
      await refreshAllData();
      renderBudget();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, async () => {
      await loadGroupInfo();
      renderGroupTab();
    })
    .subscribe();
}

function renderAll() {
  document.getElementById('header-user-greeting').textContent = `Привет, ${state.profile?.display_name || 'Пользователь'}!`;
  renderPlanner();
  renderHabits();
  renderBudget();
  renderGroupTab();
  renderSettingsTab();
}

function renderPlanner() {
  const weekDays = getWeekDates(state.weekIndex);
  const monthsShort = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const monthsFull = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const daysShort = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const daysFull = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

  const first = weekDays[0];
  const last = weekDays[6];
  document.getElementById('week-range-title').textContent =
    `${first.getDate()} ${monthsShort[first.getMonth()]} — ${last.getDate()} ${monthsShort[last.getMonth()]} 2027`;
  document.getElementById('week-number-subtitle').textContent = `Неделя ${state.weekIndex + 1} из 52`;

  const selObj = new Date(state.selectedDate + 'T00:00:00');
  document.getElementById('header-month-label').textContent = `${monthsFull[selObj.getMonth()]} 2027`;
  document.getElementById('selected-day-title').textContent =
    `${daysFull[selObj.getDay()]}, ${selObj.getDate()} ${monthsShort[selObj.getMonth()]}`;

  const strip = document.getElementById('days-strip');
  strip.innerHTML = weekDays.map((d, idx) => {
    const iso = formatDateISO(d);
    const active = iso === state.selectedDate ? 'active' : '';
    return `<button type="button" class="day-pill ${active}" onclick="selectDay('${iso}')">
      <span>${daysShort[idx]}</span>
      <strong>${d.getDate()}</strong>
    </button>`;
  }).join('');

  let dayTasks = state.tasks.filter(t => t.task_date === state.selectedDate);
  const totalCount = dayTasks.length;
  const doneCount = dayTasks.filter(t => t.is_done).length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  document.getElementById('day-ring-percent').textContent = `${pct}%`;
  document.getElementById('day-tasks-summary').textContent = `Выполнено ${doneCount} из ${totalCount} задач`;
  const circle = document.getElementById('day-ring-circle');
  const circumference = 2 * Math.PI * 26;
  circle.style.strokeDashoffset = circumference - (pct / 100) * circumference;

  if (state.taskFilter === 'personal') {
    dayTasks = dayTasks.filter(t => !t.group_id);
  } else if (state.taskFilter === 'group') {
    dayTasks = dayTasks.filter(t => Boolean(t.group_id));
  } else if (state.taskFilter === 'mentions') {
    dayTasks = dayTasks.filter(t => t.mentioned_user_id === state.user.id);
  }

  const listEl = document.getElementById('tasks-list');
  if (!dayTasks.length) {
    listEl.innerHTML = `<div class="card"><p class="muted" style="margin:0;text-align:center;">На этот день задач по выбранному фильтру пока нет.</p></div>`;
  } else {
    listEl.innerHTML = dayTasks.map(t => {
      const isShared = Boolean(t.group_id);
      const authorName = t.profiles?.display_name || '';
      const formattedTitle = highlightMentions(escapeHtml(t.title));
      const timeBadge = t.due_time ? `<span>🕒 ${escapeHtml(t.due_time)}</span>` : '';
      const visLabel = isShared ? `👥 Группа (${escapeHtml(authorName)})` : '🔒 Лично';
      const tagClass = t.tag_color && t.tag_color !== 'none' ? `tag-${t.tag_color}` : '';

      return `<div class="task-item ${t.is_done ? 'done' : ''} ${tagClass}">
        <button type="button" class="task-check" onclick="toggleTaskDone('${t.id}', ${!t.is_done})">${t.is_done ? '✓' : ''}</button>
        <div class="task-body">
          <div class="task-title">${formattedTitle}</div>
          <div class="task-meta">
            <span>${visLabel}</span>
            ${timeBadge}
          </div>
        </div>
        <div class="task-actions">
          <button type="button" class="mini-icon-btn" onclick="sendTaskToPhoneCalendar('${t.id}')" title="Напомнить в телефоне">🔔</button>
          <button type="button" class="mini-icon-btn" onclick="toggleExistingTaskVisibility('${t.id}', ${!isShared})" title="Переключить Лично / Группе">${isShared ? '👥' : '🔒'}</button>
          <button type="button" class="mini-icon-btn danger" onclick="deleteTask('${t.id}')" title="Удалить">✕</button>
        </div>
      </div>`;
    }).join('');
  }

  const goalsEl = document.getElementById('weekly-goals-list');
  if (!state.weeklyGoals.length) {
    goalsEl.innerHTML = `<p class="muted" style="margin:0;">Добавьте 2–3 главные цели на эту неделю.</p>`;
  } else {
    goalsEl.innerHTML = state.weeklyGoals.map(g => `
      <div class="goal-row ${g.is_done ? 'done' : ''}">
        <label class="checkbox-row" style="margin:0;flex:1;">
          <input type="checkbox" ${g.is_done ? 'checked' : ''} onchange="toggleTaskDone('${g.id}', this.checked)" />
          <span>${escapeHtml(g.title)}</span>
        </label>
        <button type="button" class="mini-icon-btn danger" onclick="deleteTask('${g.id}')">✕</button>
      </div>
    `).join('');
  }
}

window.setTaskFilter = function(filter) {
  state.taskFilter = filter;
  document.querySelectorAll('.filter-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.filter === filter);
  });
  renderPlanner();
};

window.toggleNewTaskVisibility = function() {
  if (!state.group) {
    showToast('Сначала создайте группу во вкладке «Группа»');
    return;
  }
  state.newTaskShared = !state.newTaskShared;
  const btn = document.getElementById('task-visibility-toggle');
  btn.textContent = state.newTaskShared ? '👥 Группе' : '🔒 Лично';
  btn.classList.toggle('shared', state.newTaskShared);
};

function initMentionInput() {
  const input = document.getElementById('new-task-input');
  input.addEventListener('input', () => {
    const val = input.value;
    const atIndex = val.lastIndexOf('@');
    if (atIndex !== -1 && state.groupMembers.length > 0) {
      const query = val.slice(atIndex + 1).toLowerCase();
      if (!query.includes(' ')) {
        renderMentionDropdown(query);
        return;
      }
    }
    document.getElementById('mention-dropdown').classList.add('hidden');
  });
}

window.triggerMentionList = function() {
  if (!state.group || state.groupMembers.length === 0) {
    showToast('Упоминания работают для участников группы');
    return;
  }
  const input = document.getElementById('new-task-input');
  if (!input.value.endsWith('@')) {
    input.value = (input.value ? input.value + ' ' : '') + '@';
  }
  input.focus();
  renderMentionDropdown('');
};

function renderMentionDropdown(query) {
  const box = document.getElementById('mention-dropdown');
  const matches = state.groupMembers.filter(m => {
    const name = (m.profiles?.display_name || '').toLowerCase();
    return name.includes(query);
  });

  if (!matches.length) {
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = matches.map(m => {
    const name = m.profiles?.display_name || m.profiles?.email || 'Участник';
    return `<div class="mention-item" onclick="selectMentionMember('${m.user_id}', '${escapeHtml(name)}')">
      <strong>@${escapeHtml(name)}</strong>
      <span class="muted" style="margin:0;">${escapeHtml(m.profiles?.email || '')}</span>
    </div>`;
  }).join('');
  box.classList.remove('hidden');
}

window.selectMentionMember = function(userId, name) {
  const input = document.getElementById('new-task-input');
  const val = input.value;
  const atIndex = val.lastIndexOf('@');
  input.value = (atIndex !== -1 ? val.slice(0, atIndex) : val) + `@${name} `;
  state.selectedMentionUserId = userId;

  if (state.group && !state.newTaskShared) {
    state.newTaskShared = true;
    const btn = document.getElementById('task-visibility-toggle');
    btn.textContent = '👥 Группе';
    btn.classList.add('shared');
  }

  document.getElementById('mention-dropdown').classList.add('hidden');
  input.focus();
};

function highlightMentions(safeText) {
  return safeText.replace(/(@[А-Яа-яЁёA-Za-z0-9_-]+)/g, '<span class="mention-badge">$1</span>');
}

window.createTask = async function() {
  const input = document.getElementById('new-task-input');
  const title = input.value.trim();
  if (!title) return;

  const dueTime = document.getElementById('new-task-time').value || null;
  const tagColor = document.getElementById('new-task-tag').value || 'none';
  const groupId = (state.newTaskShared && state.group) ? state.group.id : null;

  const { error } = await sb.from('tasks').insert({
    user_id: state.user.id,
    group_id: groupId,
    title,
    task_date: state.selectedDate,
    due_time: dueTime,
    tag_color: tagColor,
    mentioned_user_id: state.selectedMentionUserId,
    is_weekly_goal: false
  });

  if (error) {
    showToast('Не удалось добавить задачу');
    return;
  }

  input.value = '';
  document.getElementById('new-task-time').value = '';
  state.selectedMentionUserId = null;
  await refreshAllData();
  renderPlanner();
};

window.addWeeklyGoal = async function() {
  const title = prompt('Введите цель недели:');
  if (!title || !title.trim()) return;
  const weekDays = getWeekDates(state.weekIndex);

  await sb.from('tasks').insert({
    user_id: state.user.id,
    title: title.trim(),
    task_date: formatDateISO(weekDays[0]),
    is_weekly_goal: true
  });

  await refreshAllData();
  renderPlanner();
};

window.toggleTaskDone = async function(taskId, isDone) {
  await sb.from('tasks').update({ is_done: isDone }).eq('id', taskId);
  await refreshAllData();
  renderPlanner();
};

window.toggleExistingTaskVisibility = async function(taskId, makeShared) {
  if (makeShared && !state.group) {
    showToast('Сначала создайте группу');
    return;
  }
  const newGroupId = makeShared ? state.group.id : null;
  await sb.from('tasks').update({ group_id: newGroupId }).eq('id', taskId);
  await refreshAllData();
  renderPlanner();
  showToast(makeShared ? 'Задача открыта для группы 👥' : 'Задача стала личной 🔒');
};

window.deleteTask = async function(taskId) {
  await sb.from('tasks').delete().eq('id', taskId);
  await refreshAllData();
  renderPlanner();
};

window.sendTaskToPhoneCalendar = function(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;

  const reminderMin = state.profile?.reminder_minutes ?? 15;
  const timeStr = task.due_time || '09:00';
  const [hh, mm] = timeStr.split(':');
  const dateCompact = task.task_date.replace(/-/g, '');
  const startStamp = `${dateCompact}T${hh}${mm}00`;
  const endHour = String((Number(hh) + 1) % 24).padStart(2, '0');
  const endStamp = `${dateCompact}T${endHour}${mm}00`;

  const cleanSummary = task.title.split('\r').join(' ').split('\n').join(' ');
  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Planer2027//RU',
    'BEGIN:VEVENT',
    `UID:${task.id}@planer2027`,
    `DTSTAMP:${startStamp}`,
    `DTSTART:${startStamp}`,
    `DTEND:${endStamp}`,
    `SUMMARY:${cleanSummary}`,
    'DESCRIPTION:Напоминание из Планера 2027',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Напоминание',
    `TRIGGER:-PT${reminderMin}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ];

  const blob = new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reminder-${dateCompact}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Событие создано (сигнал за ${reminderMin} мин) 🔔`);
};

function renderHabits() {
  const weekDays = getWeekDates(state.weekIndex);
  const daysShort = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const matrix = document.getElementById('habits-matrix');

  if (!state.habits.length) {
    matrix.innerHTML = `<p class="muted" style="margin:0;">Добавьте привычки в разделе «Настройки».</p>`;
    document.getElementById('habits-week-percent').textContent = '0%';
  } else {
    let totalCells = state.habits.length * 7;
    let checkedCells = 0;

    matrix.innerHTML = state.habits.map(h => {
      const btns = weekDays.map((d, idx) => {
        const iso = formatDateISO(d);
        const isChecked = state.habitLogs.some(l => l.habit_id === h.id && l.log_date === iso);
        if (isChecked) checkedCells++;
        return `<button type="button" class="habit-day-btn ${isChecked ? 'checked' : ''}" onclick="toggleHabitLog('${h.id}', '${iso}')">${daysShort[idx]}</button>`;
      }).join('');

      return `<div class="habit-row-card">
        <div class="habit-row-top">
          <span>${escapeHtml(h.icon || '✨')} ${escapeHtml(h.title)}</span>
        </div>
        <div class="habit-days-grid">${btns}</div>
      </div>`;
    }).join('');

    const pct = totalCells ? Math.round((checkedCells / totalCells) * 100) : 0;
    document.getElementById('habits-week-percent').textContent = `${pct}% за неделю`;
  }

  document.getElementById('wellness-date-label').textContent = `Дата: ${state.selectedDate}`;
  const sleep = state.wellnessLog?.sleep_score ?? 7;
  const mood = state.wellnessLog?.mood_score ?? 8;
  document.getElementById('sleep-slider').value = sleep;
  document.getElementById('mood-slider').value = mood;
  document.getElementById('sleep-val-display').textContent = sleep;
  document.getElementById('mood-val-display').textContent = mood;
  document.getElementById('wellness-note').value = state.wellnessLog?.reflection || '';
}

window.toggleHabitLog = async function(habitId, isoDate) {
  const existing = state.habitLogs.find(l => l.habit_id === habitId && l.log_date === isoDate);
  if (existing) {
    await sb.from('habit_logs').delete().eq('id', existing.id);
  } else {
    await sb.from('habit_logs').insert({
      habit_id: habitId,
      user_id: state.user.id,
      log_date: isoDate
    });
  }
  await refreshAllData();
  renderHabits();
};

window.updateWellnessPreview = function() {
  document.getElementById('sleep-val-display').textContent = document.getElementById('sleep-slider').value;
  document.getElementById('mood-val-display').textContent = document.getElementById('mood-slider').value;
};

window.saveWellnessLog = async function() {
  const sleep = Number(document.getElementById('sleep-slider').value);
  const mood = Number(document.getElementById('mood-slider').value);
  const reflection = document.getElementById('wellness-note').value.trim();

  await sb.from('wellness_logs').upsert({
    user_id: state.user.id,
    log_date: state.selectedDate,
    sleep_score: sleep,
    mood_score: mood,
    reflection
  }, { onConflict: 'user_id,log_date' });

  showToast('Состояние сохранено');
};

window.setBudgetScope = function(scope) {
  if (scope === 'group' && !state.group) {
    showToast('Сначала создайте группу во вкладке «Группа»');
    return;
  }
  state.budgetScope = scope;
  document.querySelectorAll('#budget-scope-tabs .tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.scope === scope);
  });
  renderBudget();
};

function renderBudget() {
  const cats = state.profile?.budget_categories?.length ? state.profile.budget_categories : DEFAULT_CATEGORIES;
  const catSelect = document.getElementById('tx-category');
  catSelect.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

  const filtered = state.transactions.filter(t =>
    state.budgetScope === 'group' ? Boolean(t.group_id) : !t.group_id
  );

  let income = 0;
  let expense = 0;
  filtered.forEach(t => {
    const amt = Number(t.amount) || 0;
    if (t.tx_type === 'income') income += amt;
    else expense += amt;
  });

  const balance = income - expense;
  document.getElementById('budget-balance-val').textContent = `${balance.toLocaleString('ru-RU')} ₽`;
  document.getElementById('budget-income-val').textContent = `${income.toLocaleString('ru-RU')} ₽`;
  document.getElementById('budget-expense-val').textContent = `${expense.toLocaleString('ru-RU')} ₽`;

  const listEl = document.getElementById('transactions-list');
  if (!filtered.length) {
    listEl.innerHTML = `<p class="muted" style="margin:0;">Операций за этот месяц пока нет.</p>`;
  } else {
    listEl.innerHTML = filtered.map(t => {
      const isInc = t.tx_type === 'income';
      const sign = isInc ? '+' : '−';
      const cls = isInc ? 'income-text' : 'expense-text';
      const who = state.budgetScope === 'group' ? ` • ${escapeHtml(t.profiles?.display_name || '')}` : '';
      return `<div class="tx-item">
        <div>
          <strong>${escapeHtml(t.category)}</strong>
          <div class="muted" style="margin:0;">${t.tx_date}${who}${t.note ? ' — ' + escapeHtml(t.note) : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <strong class="${cls}">${sign}${Number(t.amount).toLocaleString('ru-RU')} ₽</strong>
          <button type="button" class="mini-icon-btn danger" onclick="deleteTransaction('${t.id}')">✕</button>
        </div>
      </div>`;
    }).join('');
  }
}

window.addTransaction = async function() {
  const type = document.getElementById('tx-type').value;
  const amount = Number(document.getElementById('tx-amount').value);
  const category = document.getElementById('tx-category').value;
  const note = document.getElementById('tx-note').value.trim();

  if (!amount || amount <= 0) {
    showToast('Укажите корректную сумму в ₽');
    return;
  }

  const groupId = (state.budgetScope === 'group' && state.group) ? state.group.id : null;
  const { error } = await sb.from('transactions').insert({
    user_id: state.user.id,
    group_id: groupId,
    tx_type: type,
    amount,
    category,
    note,
    tx_date: state.selectedDate
  });

  if (error) {
    showToast('Ошибка записи операции');
    return;
  }

  document.getElementById('tx-amount').value = '';
  document.getElementById('tx-note').value = '';
  await refreshAllData();
  renderBudget();
};

window.deleteTransaction = async function(id) {
  await sb.from('transactions').delete().eq('id', id);
  await refreshAllData();
  renderBudget();
};

function renderGroupTab() {
  const noGroup = document.getElementById('no-group-box');
  const adminBox = document.getElementById('group-admin-box');

  if (!state.group) {
    noGroup.classList.remove('hidden');
    adminBox.classList.add('hidden');
    return;
  }

  noGroup.classList.add('hidden');
  adminBox.classList.remove('hidden');
  document.getElementById('group-title-display').textContent = state.group.name;

  const isAdmin = state.groupRole === 'admin';
  document.getElementById('group-role-badge').textContent = isAdmin ? '👑 Администратор' : 'Участник';
  document.getElementById('admin-invite-controls').classList.toggle('hidden', !isAdmin);

  const listEl = document.getElementById('group-members-list');
  listEl.innerHTML = state.groupMembers.map(m => {
    const p = m.profiles || {};
    const isMe = m.user_id === state.user.id;
    const roleLabel = m.role === 'admin' ? 'Админ' : (m.role === 'editor' ? 'Редактор' : 'Просмотр');
    const removeBtn = (isAdmin && !isMe)
      ? `<button type="button" class="mini-icon-btn danger" onclick="removeGroupMember('${m.id}')">Удалить</button>`
      : '';

    return `<div class="member-item">
      <div>
        <strong>${escapeHtml(p.display_name || 'Пользователь')} ${isMe ? '(Вы)' : ''}</strong>
        <div class="muted" style="margin:0;">${escapeHtml(p.email || '')} • ${roleLabel}</div>
      </div>
      ${removeBtn}
    </div>`;
  }).join('');
}

window.createNewGroup = async function() {
  const name = document.getElementById('create-group-input').value.trim() || 'Семья';
  const { data: grp, error } = await sb
    .from('groups')
    .insert({ name, owner_id: state.user.id })
    .select()
    .single();

  if (error || !grp) {
    showToast('Не удалось создать группу');
    return;
  }

  await sb.from('group_members').insert({
    group_id: grp.id,
    user_id: state.user.id,
    role: 'admin'
  });

  await loadGroupInfo();
  renderGroupTab();
  showToast('Группа создана!');
};

window.addMemberByEmail = async function() {
  const email = document.getElementById('invite-member-email').value.trim().toLowerCase();
  const role = document.getElementById('invite-member-role').value;
  if (!email) return;

  const { data: targetUser } = await sb
    .from('profiles')
    .select('id, display_name')
    .ilike('email', email)
    .maybeSingle();

  if (!targetUser) {
    showToast('Пользователь с таким Email не найден. Он должен сначала зарегистрироваться.');
    return;
  }

  const { error } = await sb.from('group_members').insert({
    group_id: state.group.id,
    user_id: targetUser.id,
    role
  });

  if (error) {
    showToast('Участник уже в группе или нет прав');
    return;
  }

  document.getElementById('invite-member-email').value = '';
  await loadGroupInfo();
  renderGroupTab();
  showToast(`Добавлен: ${targetUser.display_name || email}`);
};

window.removeGroupMember = async function(memberRowId) {
  await sb.from('group_members').delete().eq('id', memberRowId);
  await loadGroupInfo();
  renderGroupTab();
  showToast('Участник удален из группы');
};

function renderSettingsTab() {
  if (!state.profile) return;
  document.getElementById('settings-display-name').value = state.profile.display_name || '';
  document.getElementById('settings-carryover').checked = state.profile.auto_carryover !== false;
  document.getElementById('settings-reminder-min').value = String(state.profile.reminder_minutes ?? 15);

  const currentTheme = document.documentElement.getAttribute('data-theme') || 'ice';
  document.querySelectorAll('#settings-theme-selector .theme-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.theme === currentTheme);
  });

  const habitsEl = document.getElementById('settings-habits-list');
  habitsEl.innerHTML = state.habits.map(h => `
    <div class="settings-item">
      <span>${escapeHtml(h.icon || '✨')} ${escapeHtml(h.title)}</span>
      <button type="button" class="mini-icon-btn danger" onclick="archiveHabit('${h.id}')">Удалить</button>
    </div>
  `).join('');

  const cats = state.profile.budget_categories?.length ? state.profile.budget_categories : DEFAULT_CATEGORIES;
  const catsEl = document.getElementById('settings-categories-list');
  catsEl.innerHTML = cats.map((c, idx) => `
    <span class="chip active">
      ${escapeHtml(c)}
      <button type="button" style="border:none;background:none;color:inherit;font-weight:700;cursor:pointer;padding:0 2px;" onclick="removeBudgetCategory(${idx})">×</button>
    </span>
  `).join('');
}

window.saveProfileSettings = async function() {
  const displayName = document.getElementById('settings-display-name').value.trim();
  const autoCarryover = document.getElementById('settings-carryover').checked;
  const reminderMin = Number(document.getElementById('settings-reminder-min').value);

  const updates = {
    auto_carryover: autoCarryover,
    reminder_minutes: reminderMin
  };
  if (displayName) updates.display_name = displayName;

  await sb.from('profiles').update(updates).eq('id', state.user.id);
  state.profile = { ...state.profile, ...updates };
  document.getElementById('header-user-greeting').textContent = `Привет, ${state.profile.display_name}!`;
  showToast('Настройки сохранены');
};

window.addHabitFromSettings = async function() {
  const input = document.getElementById('settings-new-habit');
  const title = input.value.trim();
  if (!title) return;

  await sb.from('habits').insert({
    user_id: state.user.id,
    title,
    icon: '✨',
    sort_order: state.habits.length
  });

  input.value = '';
  await refreshAllData();
  renderHabits();
  renderSettingsTab();
  showToast('Привычка добавлена');
};

window.archiveHabit = async function(habitId) {
  await sb.from('habits').update({ is_active: false }).eq('id', habitId);
  await refreshAllData();
  renderHabits();
  renderSettingsTab();
};

window.addBudgetCategoryFromSettings = async function() {
  const input = document.getElementById('settings-new-cat');
  const val = input.value.trim();
  if (!val) return;

  const cats = [...(state.profile.budget_categories || DEFAULT_CATEGORIES), val];
  await sb.from('profiles').update({ budget_categories: cats }).eq('id', state.user.id);
  state.profile.budget_categories = cats;
  input.value = '';
  renderBudget();
  renderSettingsTab();
};

window.removeBudgetCategory = async function(idx) {
  const cats = [...(state.profile.budget_categories || DEFAULT_CATEGORIES)];
  if (cats.length <= 1) return;
  cats.splice(idx, 1);
  await sb.from('profiles').update({ budget_categories: cats }).eq('id', state.user.id);
  state.profile.budget_categories = cats;
  renderBudget();
  renderSettingsTab();
};

window.changeUserPassword = async function() {
  const pwd = document.getElementById('settings-new-password').value;
  if (!pwd || pwd.length < 6) {
    showToast('Пароль должен быть не короче 6 символов');
    return;
  }
  const { error } = await sb.auth.updateUser({ password: pwd });
  if (error) {
    showToast(error.message);
  } else {
    document.getElementById('settings-new-password').value = '';
    showToast('Пароль успешно обновлен');
  }
};

window.exportDataToCSV = function() {
  const rows = [
    ['Тип', 'Дата', 'Название / Категория', 'Сумма / Статус', 'Доступ'],
    ...state.tasks.map(t => ['Задача', t.task_date, t.title, t.is_done ? 'Выполнено' : 'В работе', t.group_id ? 'Группа' : 'Лично']),
    ...state.transactions.map(tx => ['Бюджет', tx.tx_date, tx.category, `${tx.tx_type === 'income' ? '+' : '-'}${tx.amount} ₽`, tx.group_id ? 'Семья' : 'Личный'])
  ];
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).split('"').join('""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planer_2027_backup_${state.selectedDate}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

window.switchNavTab = function(tabKey) {
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  document.getElementById(`tab-${tabKey}`)?.classList.add('active');

  document.querySelectorAll('.bottom-nav .nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabKey);
  });
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
