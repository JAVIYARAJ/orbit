// Projects, live timer, note editing, calendar, learning and email templates.
// Payloads follow src/lib/db.js. No delete tools.
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const list = (description) => ({ type: 'array', items: { type: 'string' }, description });
const bool = (description) => ({ type: 'boolean', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });
const schema = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const live = (rows) => (rows || []).filter((r) => !r.deleted_at);
const defined = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

const PROJECT_STATUS = ['planning', 'progress', 'review', 'done', 'hold'];
const LEARNING_STATUS = ['to_learn', 'in_progress', 'completed'];

// "YYYY-MM-DD" means local midnight, as the web app saves all-day events.
const iso = (value) => {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) throw new Error(`Not a date: "${value}"`);
  return d.toISOString();
};

// Seconds in the segment still running (0 when paused).
export const segmentSeconds = (entry, now = Date.now()) => {
  if (entry.status !== 'running') return 0;
  const last = [...(entry.events || [])].reverse().find((e) => e.event === 'start' || e.event === 'resume');
  return Math.max(0, Math.round((now - new Date(last?.at || entry.startedAt).getTime()) / 1000));
};

export function moreTools({ rpc, load, pick, project, task }) {
  const ws = str('Workspace name. Defaults to your active workspace.');

  // Some update functions match a text ID across every workspace you belong to.
  const onlyHere = async (ctx, w, key, matches, what) => {
    for (const other of ctx.workstations.filter((x) => x.id !== w.id)) {
      const data = await rpc('load_workstation_data', { p_workstation_id: other.id });
      if (live(data[key]).some(matches)) throw new Error(`${what} also exists in workspace "${other.name}". Nothing was modified; change it in the web app.`);
    }
  };

  // ── Projects ──
  const projectFields = {
    name: str('Project name'),
    client: str('Client or owner'),
    description: str('Description'),
    status: oneOf(PROJECT_STATUS, 'Project status'),
    stack: list('Technologies'),
    start: str('Start date YYYY-MM-DD; empty clears'),
    end: str('End date YYYY-MM-DD; empty clears'),
    estimate_hours: int('Estimated hours'),
    repo: str('Repository URL'),
    budget: str('Budget, free text'),
  };
  const projectColumns = (a) => defined({
    name: a.name, client: a.client, description: a.description, status: a.status, stack: a.stack,
    start_date: a.start, end_date: a.end, hours_est: a.estimate_hours, repo: a.repo, budget: a.budget,
  });
  const projectPayload = (p) => ({
    short_id: p.short_id, name: p.name, client: p.client || '', description: p.description || '',
    project_type_id: p.project_type_id || null, start_date: p.start_date || null, end_date: p.end_date || null,
    status: p.status, stack: p.stack || [], progress: p.progress || 0, tasks_count: p.tasks_count || 0,
    open_tasks: p.open_tasks || 0, hours_logged: Number(p.hours_logged) || 0, hours_est: Number(p.hours_est) || 0,
    repo: p.repo || '', budget: p.budget || '',
  });
  const projectView = (p) => ({ id: p.short_id, name: p.name, status: p.status });

  // ── Timer ──
  const activeTimer = async (workspace) => {
    const loaded = await load(workspace);
    const entry = await rpc('get_active_time_entry', { p_workstation_id: loaded.ws.id });
    return { ...loaded, entry };
  };
  const timerView = (e) => e && ({
    project: e.projectShort, task: e.taskShort || null, status: e.status,
    seconds: (e.totalSeconds || 0) + segmentSeconds(e),
  });
  const needTimer = (entry, status) => {
    if (!entry) throw new Error('No active timer.');
    if (status && entry.status !== status) throw new Error(`The timer is ${entry.status}, not ${status}.`);
  };

  // ── Calendar ──
  const eventFields = {
    title: str('Title'),
    description: str('Description'),
    location: str('Location'),
    start: str('YYYY-MM-DD for all-day, or date-time such as 2026-12-05T14:00'),
    end: str('Same format as start'),
    all_day: bool('All-day event'),
    project: str('Linked project ID or name'),
    remind_minutes: int('Reminder, minutes before'),
  };
  const eventColumns = (raw, a) => defined({
    title: a.title, description: a.description, location: a.location,
    starts_at: a.start === undefined ? undefined : iso(a.start),
    ends_at: a.end === undefined ? undefined : iso(a.end),
    all_day: a.all_day,
    project_short_id: a.project === undefined ? undefined : a.project ? project(raw, a.project).short_id : '',
    remind_minutes: a.remind_minutes,
  });
  const eventView = (e) => ({ id: e.id, title: e.title, start: e.starts_at, end: e.ends_at, all_day: e.all_day, project: e.project_short_id, repeats: e.recurrence_rule || null });

  // ── Learning ──
  const learningFields = {
    topic: str('Topic'),
    category: str('Category'),
    status: oneOf(LEARNING_STATUS, 'Column'),
    estimate_hours: int('Estimated hours'),
    actual_hours: { type: 'number', description: 'Hours spent so far' },
    progress: int('Progress 0-100'),
    link: str('Link'),
    note: str('Note'),
    needs_review: bool('Flag for revision'),
  };
  // Only the keys sent are changed by update_learning_item.
  const learningColumns = (a) => defined({
    topic: a.topic, cat: a.category, status: a.status, est_hours: a.estimate_hours, actual_hours: a.actual_hours,
    progress: a.progress, link: a.link, note: a.note, needs_review: a.needs_review,
  });
  const learningView = (i) => ({ id: i.id, topic: i.topic, category: i.cat, status: i.status, progress: i.progress, actual_hours: i.actual_hours, link: i.link, note: i.note });

  const templateView = (t) => ({ id: t.template_id, name: t.name, category: t.cat });

  return [
    {
      name: 'create_project',
      description: 'Create a project.',
      inputSchema: schema({ ...projectFields, workspace: ws }, ['name']),
      async run(a) {
        const { ws: w, raw } = await load(a.workspace);
        const base = a.name.replace(/[^a-zA-Z]/g, '').slice(0, 5).toUpperCase() || 'PROJ';
        const taken = new Set((raw.projects || []).map((p) => p.short_id));
        let n = 10;
        while (taken.has(base + n)) n += 1;
        const row = { short_id: base + n, status: 'planning', ...projectColumns(a) };
        const saved = await rpc('create_project', { p_workstation_id: w.id, p_data: projectPayload(row) });
        return { created: projectView(saved) };
      },
    },
    {
      name: 'update_project',
      description: 'Change a project. Only the fields you pass are changed.',
      inputSchema: schema({ project: str('Project ID or name'), ...projectFields, workspace: ws }, ['project']),
      async run(a) {
        const { ctx, ws: w, raw } = await load(a.workspace);
        const current = project(raw, a.project);
        const c = projectColumns(a);
        if (!Object.keys(c).length) throw new Error('Nothing to change.');
        await onlyHere(ctx, w, 'projects', (p) => p.short_id === current.short_id, `Project ID ${current.short_id}`);
        const saved = await rpc('update_project', { p_short_id: current.short_id, p_data: projectPayload({ ...current, ...c }) });
        return { updated: projectView(saved) };
      },
    },
    {
      name: 'get_timer',
      description: 'Show the live timer, if any.',
      inputSchema: schema({ workspace: ws }),
      async run(a) { return { timer: timerView((await activeTimer(a.workspace)).entry) || null }; },
    },
    {
      name: 'start_timer',
      description: 'Start the live timer on a task, or on a project.',
      inputSchema: schema({ task_id: str('Task'), project: str('Project, when there is no task'), workspace: ws }),
      async run(a) {
        const { ws: w, raw, entry } = await activeTimer(a.workspace);
        if (entry) throw new Error(`A timer is already ${entry.status} on ${entry.taskShort || entry.projectShort}. Stop it first.`);
        const t = a.task_id ? task(raw, a.task_id) : null;
        if (!t && !a.project) throw new Error('Pass task_id or project.');
        const p = project(raw, t ? t.project_short_id : a.project);
        const started = await rpc('start_time_entry', { p_workstation_id: w.id, p_project_id: p.id, p_task_id: t?.id ?? null });
        return { started: timerView(started) };
      },
    },
    {
      name: 'pause_timer',
      description: 'Pause the running timer.',
      inputSchema: schema({ workspace: ws }),
      async run(a) {
        const { entry } = await activeTimer(a.workspace);
        needTimer(entry, 'running');
        return { paused: timerView(await rpc('pause_time_entry', { p_entry_id: entry.id, p_elapsed_seconds: segmentSeconds(entry) })) };
      },
    },
    {
      name: 'resume_timer',
      description: 'Resume the paused timer.',
      inputSchema: schema({ workspace: ws }),
      async run(a) {
        const { entry } = await activeTimer(a.workspace);
        needTimer(entry, 'paused');
        return { resumed: timerView(await rpc('resume_time_entry', { p_entry_id: entry.id })) };
      },
    },
    {
      name: 'stop_timer',
      description: 'Stop the timer and save the time.',
      inputSchema: schema({ notes: str('What was done'), workspace: ws }),
      async run(a) {
        const { entry } = await activeTimer(a.workspace);
        needTimer(entry);
        const done = await rpc('complete_time_entry', { p_entry_id: entry.id, p_elapsed_seconds: segmentSeconds(entry), p_notes: a.notes || '' });
        return { saved: { project: done.projectShort, task: done.taskShort || null, seconds: done.totalSeconds } };
      },
    },
    {
      name: 'update_note',
      description: 'Edit a note. Use append to add text without replacing the body.',
      inputSchema: schema({ note_id: str('Note ID or title'), title: str('New title'), body: str('Replacement body'), append: str('Text to add at the end'), tags: list('Tags (replaces)'), pinned: bool('Pinned'), workspace: ws }, ['note_id']),
      async run(a) {
        const { raw } = await load(a.workspace);
        const n = pick(live(raw.notes), a.note_id, ['id', 'title'], 'note');
        if (a.body !== undefined && a.append !== undefined) throw new Error('Pass body or append, not both.');
        const body = a.append !== undefined ? `${n.body || ''}\n\n${a.append}` : a.body ?? n.body ?? '';
        await rpc('update_note', { p_note_id: n.id, p_data: { title: a.title ?? n.title, folder_id: n.folder_id ?? null, tags: a.tags ?? n.tags ?? [], pinned: a.pinned ?? n.pinned, body } });
        return { updated: { id: n.id, title: a.title ?? n.title } };
      },
    },
    {
      name: 'list_calendar',
      description: 'Events, Google events, task due dates and projects between two dates (default: the next 14 days).',
      inputSchema: schema({ from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD, not included'), workspace: ws }),
      async run(a) {
        const { ws: w } = await load(a.workspace);
        const from = a.from ? new Date(iso(a.from)) : new Date(new Date().setHours(0, 0, 0, 0));
        const to = a.to ? new Date(iso(a.to)) : new Date(from.getTime() + 14 * 86400000);
        const data = await rpc('list_calendar_window', { p_workstation_id: w.id, p_from: from.toISOString(), p_to: to.toISOString() });
        return {
          events: (data.events || []).map(eventView),
          google: (data.google || []).map((g) => ({ title: g.title ?? g.summary, start: g.starts_at, end: g.ends_at })),
          tasks_due: (data.tasks || []).map((t) => ({ id: t.task_id, title: t.title, due: t.due_date })),
          projects: (data.projects || []).map(projectView),
        };
      },
    },
    {
      name: 'create_event',
      description: 'Create a one-off calendar event.',
      inputSchema: schema({ ...eventFields, workspace: ws }, ['title', 'start']),
      async run(a) {
        const { ws: w, raw } = await load(a.workspace);
        const allDay = a.all_day ?? /^\d{4}-\d{2}-\d{2}$/.test(a.start);
        const start = iso(a.start);
        const end = a.end ? iso(a.end) : allDay ? start : new Date(new Date(start).getTime() + 3600000).toISOString();
        const data = { description: '', location: null, ...eventColumns(raw, a), starts_at: start, ends_at: end, all_day: allDay };
        return { created: eventView(await rpc('create_calendar_event', { p_workstation_id: w.id, p_data: data })) };
      },
    },
    {
      name: 'update_event',
      description: 'Change a calendar event. Get its ID from list_calendar.',
      inputSchema: schema({ event_id: str('Event ID'), ...eventFields, workspace: ws }, ['event_id']),
      async run(a) {
        const { raw } = await load(a.workspace);
        const data = eventColumns(raw, a);
        if (!Object.keys(data).length) throw new Error('Nothing to change.');
        return { updated: eventView(await rpc('update_calendar_event', { p_id: a.event_id, p_data: data })) };
      },
    },
    {
      name: 'list_learning',
      description: 'List learning topics.',
      inputSchema: schema({ status: oneOf(LEARNING_STATUS, 'Only this column'), workspace: ws }),
      async run(a) {
        const { raw } = await load(a.workspace);
        return live(raw.learning).filter((i) => !a.status || i.status === a.status).map(learningView);
      },
    },
    {
      name: 'create_learning',
      description: 'Add a learning topic.',
      inputSchema: schema({ ...learningFields, workspace: ws }, ['topic']),
      async run(a) {
        const { ws: w } = await load(a.workspace);
        const data = { status: 'to_learn', ...learningColumns(a) };
        return { created: learningView(await rpc('create_learning_item', { p_workstation_id: w.id, p_data: data })) };
      },
    },
    {
      name: 'update_learning',
      description: 'Change a learning topic of yours, including moving it between columns.',
      inputSchema: schema({ item: str('Topic or ID'), ...learningFields, workspace: ws }, ['item']),
      async run(a) {
        const { raw } = await load(a.workspace);
        const i = pick(live(raw.learning), a.item, ['id', 'topic'], 'learning topic');
        const data = learningColumns(a);
        if (!Object.keys(data).length) throw new Error('Nothing to change.');
        return { updated: learningView(await rpc('update_learning_item', { p_item_id: i.id, p_data: data })) };
      },
    },
    {
      name: 'list_email_templates',
      description: 'List email templates.',
      inputSchema: schema({ workspace: ws }),
      async run(a) { return live((await load(a.workspace)).raw.email_templates).map(templateView); },
    },
    {
      name: 'get_email_template',
      description: 'Read one email template.',
      inputSchema: schema({ template: str('Template name or ID'), workspace: ws }, ['template']),
      async run(a) {
        const t = pick(live((await load(a.workspace)).raw.email_templates), a.template, ['template_id', 'name'], 'template');
        return { ...templateView(t), body: t.body };
      },
    },
    {
      name: 'create_email_template',
      description: 'Create an email template. This does not send anything.',
      inputSchema: schema({ name: str('Name'), category: str('Category'), body: str('Body, with {{placeholders}}'), workspace: ws }, ['name', 'category', 'body']),
      async run(a) {
        const { ws: w } = await load(a.workspace);
        const saved = await rpc('create_email_template', { p_workstation_id: w.id, p_data: { template_id: `tpl-${Date.now()}`, cat: a.category, name: a.name, body: a.body } });
        return { created: templateView(saved) };
      },
    },
    {
      name: 'update_email_template',
      description: 'Edit an email template.',
      inputSchema: schema({ template: str('Template name or ID'), name: str('New name'), category: str('Category'), body: str('Body'), workspace: ws }, ['template']),
      async run(a) {
        const { ctx, ws: w, raw } = await load(a.workspace);
        const t = pick(live(raw.email_templates), a.template, ['template_id', 'name'], 'template');
        await onlyHere(ctx, w, 'email_templates', (x) => x.template_id === t.template_id, `Template ID ${t.template_id}`);
        await rpc('update_email_template', { p_template_id: t.template_id, p_data: { cat: a.category ?? t.cat, name: a.name ?? t.name, body: a.body ?? t.body } });
        return { updated: { id: t.template_id, name: a.name ?? t.name } };
      },
    },
  ];
}
