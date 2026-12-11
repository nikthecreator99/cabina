// Подменный сервер «Коллег» для браузерных проверок 2.15–2.16: ведёт себя как наш Supabase с миграциями 0002 и 0003
// (кому из коллег что видно: access; станции статуса — отдельно, status_places). Коллеги в нём свои статусы мне показывают.
// Все люди, станции и ключи — выдуманные.
import { NOW, seed } from './helpers.js';
import { CONSENT_VERSION as CUR } from '../../js/legal.js';
export { CUR };

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const EXP = Math.floor(Date.parse(NOW) / 1000) + 30 * 86400;
export const ME = '6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d';
export const ANNA = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
export const OLEG = '11111111-2222-4333-8444-555555555555';
export const ACCESS = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: ME, email: 'ivan@example.com', role: 'authenticated', exp: EXP })}.c2ln`;

// Подменный сервер: хранит состояние как настоящий и записывает всё, что ему прислали
export async function mockServer(context, init = {}) {
  const db = {
    consents: [{ document: 'privacy-1', withdrawn_at: null }],
    cards: { [ANNA]: { user_id: ANNA, name: 'Анна Тестовая', role: 'other', depot: 'Сосновка', avatar: null, searchable: true }, [OLEG]: { user_id: OLEG, name: 'Олег Пробный', role: 'driver', depot: null, avatar: null, searchable: true } },
    links: [], statuses: {}, access: [],
    // 2.20: приглашения (как в миграции 0005: в ответе — только числа и срок, без кодов) и идеи
    role: 'user', invites: { open: [], joined: 0, counted: 0 }, ideas: [], ideasToday: 0,
    // 2.22: группы (как в миграции 0007). groupsOff — сервер без групп (старый): таблиц нет, 404
    groups: [], members: [], ginvites: [], codes: {}, bans: [], groupsOff: false, oldGroups: false,
    // 2.28: просьбы показать статус (как в миграции 0010). asksOff — сервер без шага 10; sentAsks — что отправил я
    asks: [], sentAsks: [], asksOff: false,
    // 2.31: часы для коллег (как в миграции 0011): hours — по id, hoursOff — сервер без шага 11. Часы коллег в подменном
    // сервере видны мне, если коллега их сюда положил (будто он разрешил мне)
    // заметки о локомотивах (как в миграции 0012): чужие — от коллег; мои — то, что прислал sync_loco_notes. notesOff — сервер без шага 12
    hours: {}, hoursOff: false, colNotes: [], myNotes: [], votes: [], notesOff: false,
    // 2.33: поиск групп и заявки (как в миграции 0013): у группы listed / open, заявки greqs {group_id, user_id, state}.
    // searchOff — сервер без шага 13
    greqs: [], searchOff: false,
    // 2.44: обращения в поддержку (как в миграции 0017): tickets [{id, state, created_at, updated_at, user_seen_at, admin_seen_at, platform, version, msgs [{admin, body, at}]}],
    // supportOff — сервер без шага 17; supportToday — сколько сообщений я написал сегодня
    tickets: [], supportOff: false, supportToday: 0,
    // 2.50: «Семья» (как в миграции 0018): family [{id, created_at, expires_at, joined_at, show_status, show_place, code, device}]
    // (code и device — как бы отпечатки), familyOff — сервер без шага 18. Телефон близкого ходит без входа (anon).
    family: [], familyOff: false, ...init,
  };
  let seq = 0;
  const uuid = () => `aaaaaaaa-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
  const log = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS' };
  const main = () => db.consents.some((c) => c.document === CUR && !c.withdrawn_at);
  const mine = (l) => l.state !== 'declined' && (l.from_id === ME || l.to_id === ME);
  const other = (l) => (l.from_id === ME ? l.to_id : l.from_id);
  // группы: в каких я, кто со мной в общей группе, показывает ли он мне статус через группу
  const myGroups = () => new Set(db.members.filter((m) => m.user_id === ME).map((m) => m.group_id));
  const mates = () => new Set(db.members.filter((m) => myGroups().has(m.group_id) && m.user_id !== ME).map((m) => m.user_id));
  // взаимно (шаг 9, 2.27): статус — только если я сам показываю этой группе свой, станции — за станции
  const meIn = (g) => db.members.find((m) => m.group_id === g && m.user_id === ME);
  const viaGroup = (id, what) => db.members.some((m) => m.user_id === id && myGroups().has(m.group_id) && m.show_status && (what === 'status' || m.show_place)
    && (db.oldGroups || (meIn(m.group_id)?.show_status && (what === 'status' || meIn(m.group_id)?.show_place))));
  const gShares = (what) => db.members.some((m) => m.user_id === ME && (what === 'place' ? m.show_place : m.show_status) && db.members.some((x) => x.group_id === m.group_id && x.user_id !== ME));
  const isAdmin = (g) => db.members.some((m) => m.group_id === g && m.user_id === ME && m.role === 'admin');
  const gone = (g) => { // ушёл участник: нет админа — дольше всех в группе; никого — группы нет
    const left = db.members.filter((m) => m.group_id === g);
    if (!left.length) { db.groups = db.groups.filter((x) => x.id !== g); db.ginvites = db.ginvites.filter((i) => i.group_id !== g); delete db.codes[g]; return; }
    if (!left.some((m) => m.role === 'admin')) left.sort((a, b) => a.joined_at.localeCompare(b.joined_at))[0].role = 'admin';
  };
  await context.route('https://api.cabina-app.ru/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url());
    const path = url.pathname;
    let body = null;
    try { body = req.postDataJSON(); } catch {}
    const h = req.headers();
    log.push({ path, search: url.search, method: req.method(), body, auth: h.authorization || null });
    const send = (status, b) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: b === undefined ? '' : JSON.stringify(b) });
    const fail = (m) => send(400, { code: 'P0001', message: `cabina: ${m}` });
    const rpc = path.replace('/rest/v1/rpc/', '');
    // 2.55: «Новости CABINA» (как в миграции 0020): news [{id, title, body, link, at, counts, reacts: {ME: kind}}]; без db.news — лента пустая.
    // Читать — и без входа; реакция — с входом и согласием; публикует — администратор
    if (/^(my_|admin_)?news_/.test(rpc)) {
      if (!db.news) return send(200, rpc === 'news_feed' ? [] : null);
      if (db.newsOff) return send(404, { code: 'PGRST202', message: 'not found' });
      const signed = !!h.authorization;
      const view = (n) => ({ id: n.id, title: n.title, body: n.body, link: n.link || null, at: n.at, edited: !!n.edited,
        counts: Object.values(n.reacts || {}).reduce((c, k) => ({ ...c, [k]: (c[k] || 0) + 1 }), { ...(n.counts || {}) }),
        mine: signed ? n.reacts?.[ME] || null : null, photo: n.photo ? n.photoV || 1 : null,
        ...(n.by ? { by: { name: n.by.name || null, card: signed && n.by.name && n.by.card ? n.by.card : null } } : {}) });
      const list = () => [...db.news].sort((a, b) => b.at.localeCompare(a.at));
      if (rpc === 'news_feed') return send(200, list().filter((n) => !body?.p_before || n.at < body.p_before).slice(0, 30).map(view));
      if (rpc === 'news_one') { const n = db.news.find((x) => x.id === body.p_id); return send(200, n ? view(n) : null); }
      if (rpc === 'news_search') {
        const q = String(body?.p_q || '').toLowerCase().replace(/ё/g, 'е');
        if (q.length < 2) return send(200, []);
        return send(200, list().filter((n) => `${n.title} ${n.body}`.toLowerCase().replace(/ё/g, 'е').includes(q)).slice(0, 30).map(view));
      }
      if (rpc === 'news_photo') { const n = db.news.find((x) => x.id === body.p_id); return send(200, n?.photo || null); }
      if (!signed) return send(401, { code: '42501', message: 'permission denied' });
      if (rpc === 'news_react') {
        if (!main()) return fail('consent required');
        const n = db.news.find((x) => x.id === body.p_id);
        if (!n) return fail('not found');
        n.reacts = { ...(n.reacts || {}) };
        if (body.p_kind) n.reacts[ME] = body.p_kind; else delete n.reacts[ME];
        return send(200, view(n));
      }
      // шаг 21: предложения (db.sugMode: off / admin / on; db.plusMe — у меня Плюс); db.sugs [{id, title, body, link, photo, sign, name, state, news}]
      db.sugs = db.sugs || [];
      const mode = db.sugMode ?? 'admin';
      const can = () => (db.role === 'admin' && mode !== 'off' ? 'on' : mode !== 'on' ? 'off' : db.plusMe ? 'on' : 'plus');
      const sv = (s) => ({ id: s.id, title: s.title, body: s.body, link: s.link || null, photo: !!s.photo, sign: !!s.sign, name: s.sign ? s.name : null, state: s.state, news: s.news || null, at: s.at });
      if (rpc === 'news_suggest_state') return send(200, can());
      if (rpc === 'my_news_suggestions') return send(200, { list: db.sugs.map(sv), unseen: db.sugs.filter((s) => s.state !== 'new' && !s.seen).length });
      if (rpc === 'news_suggestions_seen') { db.sugs.forEach((s) => { if (s.state !== 'new') s.seen = true; }); return send(204); }
      if (rpc === 'news_suggest_delete') { db.sugs = db.sugs.filter((s) => s.id !== body.p_id || s.state === 'published'); return send(204); }
      if (rpc === 'news_suggest') {
        if (can() === 'off') return fail('suggest off');
        if (can() === 'plus') return fail('plus required');
        const id = uuid();
        db.sugs.push({ id, title: body.p_title, body: body.p_body, link: body.p_link, photo: body.p_photo, sign: !!body.p_sign, name: body.p_sign ? body.p_name : null, state: 'new', at: NOW });
        return send(200, id);
      }
      if (db.role !== 'admin') {
        if (rpc === 'admin_news_pending') return send(200, 0);
        return send(403, { code: '42501', message: 'cabina: forbidden' });
      }
      if (rpc === 'admin_news_pending') return send(200, db.sugs.filter((s) => s.state === 'new').length);
      if (rpc === 'admin_news_suggestions') return send(200, db.sugs.filter((s) => s.state === 'new').map(sv));
      if (rpc === 'admin_news_suggestion_photo') return send(200, db.sugs.find((s) => s.id === body.p_id)?.photo || null);
      if (rpc === 'admin_news_decide') {
        const s = db.sugs.find((x) => x.id === body.p_id && x.state === 'new');
        if (!s) return fail('not found');
        if (!body.p_ok) { s.state = 'rejected'; s.photo = null; return send(200, null); }
        const id = uuid();
        db.news.push({ id, title: body.p_title || s.title, body: body.p_body || s.body, link: body.p_link, at: new Date(Date.parse(NOW) + seq * 1000).toISOString(),
          photo: body.p_photo !== false ? s.photo : null, by: { name: s.sign ? s.name : null, card: db.sugCard || null } });
        Object.assign(s, { state: 'published', news: id, photo: null });
        return send(200, id);
      }
      if (rpc === 'news_post') { const id = uuid(); db.news.push({ id, title: body.p_title, body: body.p_body, link: body.p_link, at: new Date(Date.parse(NOW) + seq * 1000).toISOString() }); return send(200, id); }
      if (rpc === 'news_edit') { const n = db.news.find((x) => x.id === body.p_id); if (!n) return fail('not found'); Object.assign(n, { title: body.p_title, body: body.p_body, link: body.p_link, edited: true }); return send(204); }
      if (rpc === 'news_set_photo') {
        const n = db.news.find((x) => x.id === body.p_id);
        if (!n) return fail('not found');
        if (body.p_photo && !String(body.p_photo).startsWith('/9j/')) return fail('bad photo');
        n.photo = body.p_photo || null; n.photoV = (n.photoV || 0) + 1;
        return send(204);
      }
      if (rpc === 'news_delete') { db.news = db.news.filter((x) => x.id !== body.p_id); return send(204); }
    }
    // «Семья»: телефон близкого (без входа)
    if (/^family_(peek|claim|view|leave)$/.test(rpc)) {
      if (db.familyOff) return send(404, { code: 'PGRST202', message: 'not found' });
      const view = (f) => {
        const st = f.show_status && db.statuses[ME] ? { ...db.statuses[ME], place: f.show_place ? db.statuses[ME].place : null, dest: f.show_place ? db.statuses[ME].dest : null, after_kind: db.statuses[ME].after_kind ?? null } : null;
        return { id: f.id, name: db.cards[ME]?.name || 'Без имени', avatar: db.cards[ME]?.avatar || null, shown: f.show_status, status: st };
      };
      const live = (f) => f.code && f.code === String(body?.p_code || '').toUpperCase() && Date.parse(f.expires_at) > Date.parse(NOW);
      if (rpc === 'family_peek') { const f = db.family.find(live); return send(200, f ? { name: db.cards[ME]?.name, avatar: db.cards[ME]?.avatar || null } : null); }
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(String(body?.p_device || ''))) return fail('bad device');
      if (rpc === 'family_claim') {
        const f = db.family.find(live);
        if (!f) return fail('not found');
        if (db.family.some((x) => x.device === body.p_device)) return fail('already');
        Object.assign(f, { code: null, device: body.p_device, joined_at: NOW, expires_at: null });
        return send(200, view(f));
      }
      if (rpc === 'family_view') return send(200, db.family.filter((f) => f.device === body.p_device).map(view));
      db.family = db.family.filter((f) => !(f.device === body.p_device && f.id === body.p_id));
      return send(204);
    }
    if (h.authorization !== `Bearer ${ACCESS}`) return send(401, { code: '42501', message: 'permission denied' });
    if (path === '/rest/v1/family') {
      if (db.familyOff) return send(404, { code: 'PGRST205', message: 'not found' });
      return send(200, db.family.map(({ id, created_at, expires_at, joined_at, show_status, show_place }) => ({ id, created_at, expires_at, joined_at, show_status, show_place })));
    }
    if (rpc === 'family_invite') {
      if (!main()) return fail('consent required');
      if (!db.cards[ME]) return fail('name required');
      if (db.family.length >= 3) return fail('family full');
      const id = uuid(); const code = `C0DE${String(seq).padStart(16, '0')}`;
      db.family.push({ id, created_at: NOW, expires_at: '2026-11-03T09:00:00Z', joined_at: null, show_status: true, show_place: false, code, device: null });
      return send(200, { id, code });
    }
    if (rpc === 'family_set') {
      const f = db.family.find((x) => x.id === body.p_id);
      if (!f) return fail('not found');
      if (body.p_status && !main()) return fail('consent required');
      Object.assign(f, { show_status: !!body.p_status, show_place: !!body.p_status && !!body.p_place });
      if (!db.family.some((x) => x.joined_at && x.show_status)) delete db.statuses[ME];
      return send(204);
    }
    if (rpc === 'family_all') {
      for (const f of db.family) { f.show_status = !!body.p_on; f.show_place = f.show_place && !!body.p_on; }
      if (!body.p_on) delete db.statuses[ME];
      return send(204);
    }
    if (rpc === 'family_remove') { db.family = db.family.filter((x) => x.id !== body.p_id); return send(204); }
    switch (path) {
      case '/rest/v1/profiles': return send(200, [{ role: db.role }]);
      case '/rest/v1/ideas': {
        if (db.asksOff) return send(200, [...db.ideas].reverse().map(({ id, body: b, state, created_at, answered_at, reply_ok = false }) => ({ id, body: b, state, created_at, answered_at, reply_ok })));
        // seen_at не задан — «прочитано» (старые тесты); null — ответ ещё не открыт
        return send(200, [...db.ideas].reverse().map(({ id, body: b, state, created_at, answered_at, reply_ok = false, admin_note = null, seen_at }) => ({ id, body: b, state, created_at, answered_at, reply_ok, admin_note, seen_at: seen_at === undefined ? created_at : seen_at })));
      }
      case '/rest/v1/status_asks': {
        if (db.asksOff) return send(404, { code: 'PGRST205', message: 'not found' });
        return send(200, db.asks.filter((a) => a.target === ME && a.state === 'open'));
      }
      case '/rest/v1/consents': return send(200, db.consents);
      case '/rest/v1/links': return send(200, db.links.filter(mine).map(({ from_id, to_id, state }) => ({ from_id, to_id, state })));
      case '/rest/v1/group_requests': {
        if (db.groupsOff || db.searchOff) return send(404, { code: 'PGRST205', message: 'not found' });
        return send(200, db.greqs.filter((r) => r.user_id === ME || (r.state === 'pending' && isAdmin(r.group_id))));
      }
      case '/rest/v1/groups': case '/rest/v1/group_members': case '/rest/v1/group_invites': {
        if (db.groupsOff) return send(404, { code: 'PGRST205', message: 'not found' });
        const mg = myGroups();
        const strip = (g) => (db.searchOff ? (({ listed, open, ...x }) => x)(g) : g);
        if (path.endsWith('/groups')) return send(200, db.groups.filter((g) => mg.has(g.id) || db.ginvites.some((i) => i.group_id === g.id && i.user_id === ME)
          || db.greqs.some((r) => r.group_id === g.id && r.user_id === ME)).map(strip));
        if (path.endsWith('/group_members')) return send(200, db.members.filter((m) => mg.has(m.group_id)));
        return send(200, db.ginvites.filter((i) => i.user_id === ME || isAdmin(i.group_id)));
      }
      case '/rest/v1/cards': {
        const seen = new Set([ME, ...db.links.filter((l) => mine(l)).map(other), ...mates(),
          ...db.greqs.filter((r) => r.state === 'pending' && isAdmin(r.group_id)).map((r) => r.user_id)]);
        return send(200, Object.values(db.cards).filter((c) => seen.has(c.user_id)));
      }
      case '/rest/v1/statuses': {
        const seen = new Set([ME, ...db.links.filter((l) => mine(l) && l.state === 'accepted').map(other), ...[...mates()].filter((id) => viaGroup(id, 'status'))]);
        return send(200, Object.entries(db.statuses).filter(([k]) => seen.has(k)).map(([user_id, { place, dest, ...s }]) => ({ user_id, ...s, place: null, dest: null })));
      }
      case '/rest/v1/status_places': {
        const seen = new Set([ME, ...db.links.filter((l) => mine(l) && l.state === 'accepted').map(other), ...[...mates()].filter((id) => viaGroup(id, 'place'))]);
        return send(200, Object.entries(db.statuses).filter(([k, s]) => seen.has(k) && (s.place || s.dest)).map(([user_id, s]) => ({ user_id, place: s.place || null, dest: s.dest || null })));
      }
      case '/rest/v1/access': return send(200, db.access.filter((a) => a.user_id === ME));
      case '/rest/v1/hours': {
        if (db.hoursOff) return send(404, { code: 'PGRST205', message: 'not found' });
        const seen = new Set([ME, ...db.links.filter((l) => mine(l) && l.state === 'accepted').map(other)]);
        return send(200, Object.entries(db.hours).filter(([k]) => seen.has(k)).map(([user_id, h]) => ({ user_id, ...h })));
      }
      case '/rest/v1/loco_notes': {
        if (db.notesOff) return send(404, { code: 'PGRST205', message: 'not found' });
        // коллеге видны заметки, только если он мне их показывает (правило 'notes' у автора — в db.access авторов не храним: colNotes уже «видимые»)
        const cols = new Set(db.links.filter((l) => mine(l) && l.state === 'accepted').map(other));
        return send(200, [...db.colNotes.filter((n) => cols.has(n.user_id)), ...db.myNotes.map((n) => ({ ...n, user_id: ME }))]);
      }
      case '/rest/v1/loco_note_votes': {
        if (db.notesOff) return send(404, { code: 'PGRST205', message: 'not found' });
        return send(200, db.votes.map((note_id) => ({ note_id })));
      }
      default: break;
    }
    if (rpc === 'touch') return send(204);
    if (rpc === 'my_invites') return send(200, { ...db.invites, open: db.invites.open.map(({ id, created_at, expires_at }) => ({ id, created_at, expires_at })), limit: 10, need_days: 3 });
    if (rpc === 'drop_invite') { db.invites.open = db.invites.open.filter((x) => x.id !== body.p_id); return send(204); }
    if (rpc === 'delete_idea') { db.ideas = db.ideas.filter((x) => x.id !== body.p_id); return send(204); }
    if (rpc === 'admin_ideas') return db.role === 'admin' ? send(200, db.ideas.map(({ id, body: b, state, created_at, answered_at, reply_ok, email, admin_note = null }) => ({ id, body: b, state, created_at, answered_at, note: admin_note, email: reply_ok ? (email || 'avtor@example.com') : null }))) : send(403, { code: '42501', message: 'cabina: forbidden' });
    if (rpc === 'admin_answer_idea') {
      if (db.role !== 'admin') return send(403, { code: '42501', message: 'cabina: forbidden' });
      if (db.asksOff && 'p_note' in (body || {})) return send(404, { code: 'PGRST202', message: 'not found' });
      const d = db.ideas.find((x) => x.id === body.p_id);
      if (d) {
        if (typeof body.p_accept === 'boolean') Object.assign(d, { state: body.p_accept ? 'accepted' : 'declined', answered_at: NOW });
        if (typeof body.p_note === 'string') d.admin_note = body.p_note || null;
        d.seen_at = d.state === 'new' ? NOW : null;
      }
      return send(204);
    }
    if (rpc === 'mark_ideas_seen') { for (const d of db.ideas) if (d.seen_at === null) d.seen_at = NOW; return send(204); }
    if (rpc === 'ask_status') {
      if (db.asksOff) return send(404, { code: 'PGRST202', message: 'not found' });
      if (!db.links.some((l) => l.state === 'accepted' && mine(l) && other(l) === body.p_to)) return fail('not found');
      if (db.access.some((a) => a.user_id === body.p_to && a.item === 'status' && (!a.viewer_id || a.viewer_id === ME))) return send(200, 'already');
      if (db.sentAsks.includes(body.p_to)) return send(200, 'later');
      db.sentAsks.push(body.p_to);
      return send(200, 'sent');
    }
    if (rpc === 'answer_status_ask') {
      if (db.asksOff) return send(404, { code: 'PGRST202', message: 'not found' });
      const a = db.asks.find((x) => x.asker === body.p_asker && x.target === ME);
      if (a) a.state = body.p_mute ? 'muted' : 'dismissed';
      return send(204);
    }
    if (rpc === 'clear_status') { delete db.statuses[ME]; return send(204); }
    if (rpc === 'drop_colleague') { db.links = db.links.filter((l) => !(mine(l) && other(l) === body.p_other)); db.access = db.access.filter((a) => a.viewer_id !== body.p_other); return send(204); }
    if (rpc === 'set_access') {
      const grant = body.p_all || body.p_ids?.length;
      if (grant && !main()) return fail('consent required');
      db.access = db.access.filter((a) => !(a.user_id === ME && a.item === body.p_item));
      const colleague = (id) => db.links.some((l) => mine(l) && l.state === 'accepted' && other(l) === id);
      if (body.p_all) db.access.push({ user_id: ME, item: body.p_item, viewer_id: null });
      else for (const id of body.p_ids || []) if (colleague(id)) db.access.push({ user_id: ME, item: body.p_item, viewer_id: id });
      // включил показ статуса просящему (или всем) — его просьба выполнена (триггер на сервере)
      if (body.p_item === 'status') db.asks = db.asks.filter((x) => !(x.target === ME && (body.p_all || (body.p_ids || []).includes(x.asker))));
      const has = (item) => db.access.some((a) => a.user_id === ME && a.item === item);
      if (!has('notes')) db.myNotes = [];
      if (!has('status') && !gShares('status')) delete db.statuses[ME];
      if (!has('place') && !gShares('place') && db.statuses[ME]) { db.statuses[ME].place = null; db.statuses[ME].dest = null; }
      if (!has('hours')) delete db.hours[ME];
      return send(204);
    }
    // группы: выйти, отказаться, отменить, исключить, удалить — без согласия; остальное — ниже, после проверки согласия
    if (rpc === 'leave_group') { db.members = db.members.filter((m) => !(m.group_id === body.p_group && m.user_id === ME)); gone(body.p_group); return send(204); }
    if (rpc === 'answer_group_invite' && !body.p_accept) { db.ginvites = db.ginvites.filter((i) => !(i.group_id === body.p_group && i.user_id === ME)); return send(204); }
    if (rpc === 'cancel_group_invite') { if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' }); db.ginvites = db.ginvites.filter((i) => !(i.group_id === body.p_group && i.user_id === body.p_user)); return send(204); }
    if (rpc === 'remove_from_group') {
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      db.members = db.members.filter((m) => !(m.group_id === body.p_group && m.user_id === body.p_user)); db.bans.push({ group_id: body.p_group, user_id: body.p_user });
      return send(204);
    }
    if (rpc === 'delete_group') {
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      db.members = db.members.filter((m) => m.group_id !== body.p_group); gone(body.p_group); return send(204);
    }
    if (rpc === 'set_group_share' && !body.p_status) {
      const m = db.members.find((x) => x.group_id === body.p_group && x.user_id === ME);
      if (!m) return fail('not found');
      Object.assign(m, { show_status: false, show_place: false });
      if (!gShares('status') && !db.access.some((a) => a.user_id === ME && a.item === 'status')) delete db.statuses[ME];
      return send(204);
    }
    if (rpc === 'leave_colleagues') { db.links = db.links.filter((l) => !mine(l)); db.access = db.access.filter((a) => a.user_id !== ME); delete db.cards[ME]; delete db.statuses[ME]; delete db.hours[ME]; db.consents.forEach((c) => { if (c.document === 'publish-2') c.withdrawn_at = NOW; }); return send(204); }
    if (rpc === 'give_consent') {
      if (body.p_document === 'publish-2' && !main()) return fail('consent required');
      if (![CUR, 'publish-2'].includes(body.p_document)) return fail('consent required');
      db.consents.push({ document: body.p_document, withdrawn_at: null });
      return send(204);
    }
    if (rpc.startsWith('support_') || rpc === 'my_support' || rpc.startsWith('admin_support')) {
      if (db.supportOff) return send(404, { code: 'PGRST202', message: 'not found' });
      const pub = (t) => ({ id: t.id, state: t.state, created_at: t.created_at, updated_at: t.updated_at,
        unseen: t.msgs.some((m) => m.admin && m.at > t.user_seen_at), msgs: t.msgs.map((m) => ({ ...m })) });
      const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
      const find = () => db.tickets.find((x) => x.id === body.p_ticket);
      const later = () => new Date(Date.parse(NOW) + (++seq) * 1000).toISOString(); // каждое следующее сообщение — на секунду позже
      if (rpc === 'my_support') return send(200, db.tickets.map(pub));
      if (rpc === 'support_seen') { for (const t of db.tickets) t.user_seen_at = later(); return send(204); }
      if (rpc === 'support_delete') { db.tickets = db.tickets.filter((x) => x.id !== body.p_ticket); return send(204); }
      if (rpc.startsWith('admin_support')) {
        if (db.role !== 'admin') return send(403, { code: '42501', message: 'cabina: forbidden' });
        if (rpc === 'admin_support') return send(200, db.tickets.map((t) => ({ ...pub(t), platform: t.platform, version: t.version,
          unseen: t.state === 'open' && (!t.admin_seen_at || t.admin_seen_at < t.updated_at) })));
        if (rpc === 'admin_support_seen') { for (const t of db.tickets) if (t.state === 'open') t.admin_seen_at = later(); return send(204); }
        const t = find();
        if (!t) return fail('not found');
        const b = body.p_body == null ? '' : clean(body.p_body);
        if (b.length < 2 && !body.p_close) return fail('empty');
        const at = later();
        if (b.length >= 2) t.msgs.push({ admin: true, body: b, at });
        Object.assign(t, { state: body.p_close ? 'closed' : 'answered', updated_at: at, admin_seen_at: at });
        return send(204);
      }
      if (!main()) return fail('consent required');
      const b = clean(body.p_body);
      if (b.length < 2) return fail('empty');
      if (db.supportToday >= 20) return fail('limit');
      const at = later();
      if (rpc === 'support_ask') {
        const t = { id: uuid(), state: 'open', created_at: at, updated_at: at, user_seen_at: at, admin_seen_at: null, platform: body.p_platform, version: body.p_version, msgs: [{ admin: false, body: b, at }] };
        db.tickets.unshift(t); db.supportToday++;
        return send(200, t.id);
      }
      if (rpc === 'support_reply') {
        const t = find();
        if (!t) return fail('not found');
        if (t.state === 'closed') return fail('closed');
        t.msgs.push({ admin: false, body: b, at }); db.supportToday++;
        Object.assign(t, { state: 'open', updated_at: at, user_seen_at: at });
        return send(204);
      }
    }
    if (!main()) return fail('consent required');
    if (rpc === 'sync_loco_notes') {
      if (db.notesOff) return send(404, { code: 'PGRST202', message: 'not found' });
      const has = db.access.some((a) => a.user_id === ME && a.item === 'notes');
      db.myNotes = !has ? [] : (body.p_notes || []).map((x) => ({ id: uuid(), note_key: x.k, loco_type: x.t || null, loco_num: x.n, body: x.b, month: `${x.m}-01`, useful: db.myNotes.find((m) => m.note_key === x.k)?.useful || 0 }));
      return send(204);
    }
    if (rpc === 'rate_loco_note') {
      const n = db.colNotes.find((x) => x.id === body.p_id);
      if (!n) return fail('not found');
      const had = db.votes.includes(n.id);
      if (body.p_useful && !had) { db.votes.push(n.id); n.useful++; }
      if (!body.p_useful && had) { db.votes = db.votes.filter((x) => x !== n.id); n.useful--; }
      return send(200, n.useful);
    }
    if (rpc === 'create_invite') {
      if (db.invites.open.length >= 10) return fail('limit');
      const code = `${'7F3A9C21B'}${seq % 10}`;
      const inv = { id: uuid(), code, created_at: NOW, expires_at: new Date(Date.parse(NOW) + 14 * 864e5).toISOString() };
      db.invites.open.push(inv);
      return send(200, { id: inv.id, code, expires_at: inv.expires_at });
    }
    if (rpc === 'send_idea') {
      const b = String(body.p_body || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (b.length < 3) return fail('empty');
      if (++db.ideasToday > 5) return fail('limit');
      db.ideas.push({ id: uuid(), body: b, state: 'new', created_at: NOW, answered_at: null, reply_ok: body.p_reply === true });
      return send(200, db.ideas.at(-1).id);
    }
    if (rpc === 'create_group') {
      if (!db.cards[ME]) return fail('name required');
      if (myGroups().size >= 10) return fail('groups limit');
      const g = { id: uuid(), name: String(body.p_name || '').trim().slice(0, 30) };
      db.groups.push(g); db.members.push({ group_id: g.id, user_id: ME, role: 'admin', show_status: false, show_place: false, joined_at: NOW });
      return send(200, g.id);
    }
    if (rpc === 'rename_group') { if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' }); db.groups.find((g) => g.id === body.p_group).name = String(body.p_name).trim().slice(0, 30); return send(204); }
    if (rpc === 'group_code') {
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      if (!db.codes[body.p_group] || body.p_new) db.codes[body.p_group] = `G7K2M9Q4X${++seq % 10}`;
      return send(200, db.codes[body.p_group]);
    }
    if (rpc === 'peek_group' || rpc === 'join_group') {
      const code = String(body.p_code || '').toUpperCase().replace(/[\s-]/g, '');
      const gid = Object.keys(db.codes).find((k) => db.codes[k] === code);
      if (!gid) return send(200, null);
      const g = db.groups.find((x) => x.id === gid);
      const member = db.members.some((m) => m.group_id === gid && m.user_id === ME);
      if (rpc === 'peek_group') return send(200, { id: gid, name: g.name, members: db.members.filter((m) => m.group_id === gid).length, member });
      if (member) return send(200, gid);
      if (db.bans.some((b) => b.group_id === gid && b.user_id === ME)) return fail('banned');
      if (!db.cards[ME]) return fail('name required');
      if (myGroups().size >= 10) return fail('groups limit');
      db.members.push({ group_id: gid, user_id: ME, role: 'member', show_status: false, show_place: false, joined_at: NOW });
      return send(200, gid);
    }
    if (rpc === 'invite_to_group') {
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      if (!db.links.some((l) => mine(l) && l.state === 'accepted' && other(l) === body.p_user)) return fail('not found');
      if (!db.ginvites.some((i) => i.group_id === body.p_group && i.user_id === body.p_user)) db.ginvites.push({ group_id: body.p_group, user_id: body.p_user, invited_by: ME });
      return send(200, 'sent');
    }
    if (rpc === 'answer_group_invite') {
      if (!db.ginvites.some((i) => i.group_id === body.p_group && i.user_id === ME)) return fail('not found');
      if (!db.cards[ME]) return fail('name required');
      db.ginvites = db.ginvites.filter((i) => !(i.group_id === body.p_group && i.user_id === ME));
      db.members.push({ group_id: body.p_group, user_id: ME, role: 'member', show_status: false, show_place: false, joined_at: NOW });
      return send(204);
    }
    if (rpc === 'make_group_admin') {
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      const t = db.members.find((m) => m.group_id === body.p_group && m.user_id === body.p_user);
      if (!t) return fail('not found');
      db.members.find((m) => m.group_id === body.p_group && m.user_id === ME).role = 'member'; t.role = 'admin';
      return send(204);
    }
    if (rpc === 'set_group_share') {
      const m = db.members.find((x) => x.group_id === body.p_group && x.user_id === ME);
      if (!m) return fail('not found');
      Object.assign(m, { show_status: true, show_place: !!body.p_place });
      return send(204);
    }
    if (rpc === 'save_card') {
      if (body.p_searchable && !db.consents.some((c) => c.document === 'publish-2' && !c.withdrawn_at)) return fail('publish consent required');
      if (!body.p_searchable) db.consents.forEach((c) => { if (c.document === 'publish-2') c.withdrawn_at = NOW; });
      db.cards[ME] = { user_id: ME, name: body.p_name, role: body.p_role, depot: body.p_depot, avatar: body.p_avatar, searchable: body.p_searchable };
      return send(204);
    }
    if (rpc === 'find_colleagues') {
      const q = String(body.p_name).toLowerCase();
      if (q.replace(/[^a-zа-яё0-9]/g, '').length < 3) return fail('name too short');
      return send(200, Object.values(db.cards).filter((c) => c.searchable && c.user_id !== ME && c.name.toLowerCase().includes(q) && (!body.p_role || c.role === body.p_role))
        .map((c) => ({ id: c.user_id, name: c.name, role: c.role, depot: c.depot, avatar: c.avatar })));
    }
    if (rpc === 'set_group_pic') {
      if (db.oldGroups) return send(404, { code: 'PGRST202', message: 'not found' });
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      db.groups.find((g) => g.id === body.p_group).pic = body.p_pic;
      return send(204);
    }
    // 2.33: поиск групп и заявки
    if (['set_group_search', 'find_groups', 'request_group', 'cancel_group_request', 'answer_group_request'].includes(rpc)) {
      if (db.groupsOff || db.searchOff) return send(404, { code: 'PGRST202', message: 'not found' });
      if (rpc !== 'cancel_group_request' && !main()) return fail('consent required');
      const g = db.groups.find((x) => x.id === body.p_group);
      if (rpc === 'set_group_search') {
        if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
        g.listed = !!body.p_listed; g.open = !!body.p_open; return send(204);
      }
      if (rpc === 'find_groups') {
        const fold = (v) => String(v || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, '');
        const q = fold(body.p_q);
        if (q.length < 3) return fail('short query');
        db.searches = (db.searches || 0) + 1;
        if (db.searches > 30) return fail('limit');
        return send(200, db.groups.filter((x) => x.listed && fold(x.name).includes(q)).slice(0, 10).map((x) => ({ id: x.id, name: x.name, pic: x.pic ?? null, open: !!x.open,
          me: db.members.some((m) => m.group_id === x.id && m.user_id === ME) ? 'member' : db.greqs.find((r) => r.group_id === x.id && r.user_id === ME)?.state || null })));
      }
      if (rpc === 'request_group') {
        if (!g?.listed) return fail('not found');
        if (db.members.some((m) => m.group_id === g.id && m.user_id === ME)) return send(200, 'member');
        const r = db.greqs.find((x) => x.group_id === g.id && x.user_id === ME);
        if (r?.state === 'declined' || db.bans.some((b) => b.group_id === g.id && b.user_id === ME)) return fail('later');
        if (!db.cards[ME]) return fail('name required');
        if (g.open) {
          db.greqs = db.greqs.filter((x) => !(x.group_id === g.id && x.user_id === ME));
          db.members.push({ group_id: g.id, user_id: ME, role: 'member', show_status: false, show_place: false, joined_at: NOW });
          return send(200, 'joined');
        }
        if (!r) db.greqs.push({ group_id: g.id, user_id: ME, state: 'pending', created_at: NOW });
        return send(200, 'sent');
      }
      if (rpc === 'cancel_group_request') { db.greqs = db.greqs.filter((x) => !(x.group_id === body.p_group && x.user_id === ME && x.state === 'pending')); return send(204); }
      if (!isAdmin(body.p_group)) return send(403, { code: '42501', message: 'cabina: forbidden' });
      const r = db.greqs.find((x) => x.group_id === body.p_group && x.user_id === body.p_user && x.state === 'pending');
      if (!r) return fail('not found');
      if (body.p_accept) {
        db.greqs = db.greqs.filter((x) => x !== r);
        db.members.push({ group_id: body.p_group, user_id: body.p_user, role: 'member', show_status: false, show_place: false, joined_at: NOW });
      } else r.state = 'declined';
      return send(204);
    }
    if (rpc === 'offer_colleague') {
      if (!db.cards[ME]) return fail('name required');
      if (!db.cards[body.p_to]?.searchable && (db.oldGroups || !mates().has(body.p_to))) return fail('not found');
      const inc = db.links.find((x) => x.from_id === body.p_to && x.to_id === ME && x.state === 'pending');
      if (inc) { inc.state = 'accepted'; return send(200, 'accepted'); }
      db.links.push({ from_id: ME, to_id: body.p_to, state: 'pending' });
      return send(200, 'sent');
    }
    if (rpc === 'answer_colleague') {
      const l = db.links.find((x) => x.from_id === body.p_from && x.to_id === ME && x.state === 'pending');
      if (!l) return fail('not found');
      l.state = body.p_accept ? 'accepted' : 'declined';
      return send(204);
    }
    if (rpc === 'set_hours') {
      if (db.hoursOff) return send(404, { code: 'PGRST202', message: 'not found' });
      const has = db.access.some((a) => a.user_id === ME && a.item === 'hours') && db.links.some((l) => mine(l) && l.state === 'accepted');
      if (!has) { delete db.hours[ME]; return send(204); }
      db.hours[ME] = { month: body.p_month, cur_min: body.p_cur, prev_min: body.p_prev, updated_at: NOW };
      return send(204);
    }
    if (rpc === 'set_status') {
      const has = (item) => db.access.some((a) => a.user_id === ME && a.item === item);
      const fam = (what) => db.family.some((f) => f.joined_at && f.show_status && (what === 'status' || f.show_place));
      if ((!db.links.some((l) => mine(l) && l.state === 'accepted') || !has('status')) && !gShares('status') && !fam('status')) { delete db.statuses[ME]; return send(204); }
      const pl = has('place') || gShares('place') || fam('place');
      db.statuses[ME] = { kind: body.p_kind, place: pl ? body.p_place : null, dest: pl ? body.p_dest : null, part: body.p_part, note: body.p_note, until_at: body.p_until, updated_at: NOW };
      return send(204);
    }
    return send(404, { code: 'PGRST202', message: 'not found' });
  });
  return { db, log, calls: (name) => log.filter((r) => r.path === `/rest/v1/rpc/${name}`) };
}

export async function signIn(page) {
  await page.evaluate(({ access, exp, sub }) => localStorage.setItem('cabina-account', JSON.stringify({ access, refresh: 'refresh-secret-1', exp, email: 'ivan@example.com', sub })),
    { access: ACCESS, exp: EXP * 1000, sub: ME });
}
export const setProfile = (page, p) => page.evaluate(async (x) => { const s = await import('./js/store.js'); await s.saveProfile(x); }, p);
// Иван отдыхает в Ольховке до 14:00 (поездка 02:00–10:00, отдых — половина рабочего времени, но не меньше 4 ч)
export const TRIP = { id: 'tr1', start: '2026-10-20T02:00', end: '2026-10-20T10:00', routeLabel: 'Сосновка → Ольховка', locoType: '2ЭС5К', locoNumber: '355', routeNo: '2402' };

export async function ready(context, page, init, tweak) {
  const srv = await mockServer(context, init);
  tweak?.(srv.db);
  await signIn(page);
  await seed(page, { trips: [TRIP] });
  await setProfile(page, { name: 'Иван Тестовый', depot: 'Сосновка-депо', phone: '+7 900 111-22-33' });
  await page.reload(); await page.waitForSelector('.screen');
  return srv;
}


// Профиль → ⚙ Настройки → «Настройки аккаунта» → «Приватность»
// С 2.19.1 коллеги — отдельным экраном: Профиль → «Мои коллеги»
export async function openTeam(page) {
  await page.locator('.tab[data-tab=profile]').click();
  await page.locator('#col-entry').click();
  await page.locator('#col-sec').waitFor();
}
export async function openPrivacy(page) {
  await page.locator('.tab[data-tab=profile]').click();
  await page.locator('.screen [data-page=settings]').click();
  await page.locator('.screen [data-page=account]').click();
  await page.locator('.screen [data-page=privacy]').click();
  await page.locator('#pv-access').waitFor();
  await page.waitForFunction(() => !/Видят: …/.test(document.querySelector('#pv-access')?.innerText || ''));
}
// Выбрать «кому видно» для статуса или «где я»: none | all | some (names — кого отметить)
export async function chooseAccess(page, item, mode, names = []) {
  await page.locator(`[data-act=col-access][data-item=${item}]`).click();
  const sh = page.locator('#layers .layer:not(.closing)').last();
  await sh.locator(`.radio-row[data-mode=${mode}]`).click();
  for (const n of names) await sh.locator('.pick-row', { hasText: n }).click();
  await sh.locator('[data-act=access-save]').click();
}

// 2.26: поиск коллег закрыт, пока человека самого нельзя найти. Пройти: «Меня можно найти» + отдельное согласие → форма поиска
export async function passGate(page) {
  await page.locator('#col-gate').waitFor();
  await page.locator('#col-gate-rows [data-k=find]').click();
  const s = page.locator('#layers .layer:not(.closing)').last();
  await s.locator('#col-agree').check();
  await s.locator('[data-act=col-agree-ok]').click();
  await page.locator('#col-form').waitFor();
}
