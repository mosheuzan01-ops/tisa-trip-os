// Stage 11: country info and emergency (data/info/<id>.json). Pure functions, no DOM, no network.
// Every item carries one of four statuses. A value is shown as verified only with a source and the date it was checked;
// an item not verified yet keeps no value at all (nothing made up is stored), and a hidden item is never shown.
import { isIsoDate } from './trip.js';

export const INFO_STATUSES = ['verified-official', 'user-provided', 'unverified', 'hidden'];
export const NOTE_MAX = 1000;
/** No travel insurance bought yet: these stay "not verified" until checked against the policy. */
export const INSURANCE_FIELDS = ['insurance', 'preapproval', 'payment'];
const KINDS = ['phone', 'address', 'text', 'url'];
// 1.3.4: the Thai guide. Topics and labels for conduct rules; source kinds (a community dictionary is never "official").
export const CONDUCT_GROUPS = ['temple', 'people', 'shopping', 'law'];
export const CONDUCT_TYPES = ['law', 'site-rule', 'custom', 'advice', 'gov-warning'];
export const SOURCE_TYPES = ['government', 'tourism-authority', 'organization', 'community-dictionary',
  // 1.4.9: a travel guide, a published dictionary, a university language centre. None of them is "official".
  'travel-media', 'reference-dictionary', 'education'];
/** 1.4.9: how far a phrase was checked. "words": the whole sentence is in one source, and each word in another. */
const VERIFY = ['phrase', 'words'];
// 1.3.9 PR 4: "talk" = a phrase shown only in Travel Talk ("נימוס בתאית"), never in "מידע וחירום".
const PHRASE_GROUPS = ['phrase', 'particle', 'talk'];
/** 1.3.9 PR 4: the topics of "נימוס בתאית" in Travel Talk. A phrase joins one with its `topic` field (no copy of it). */
export const TALK_TOPICS = ['basic', 'food', 'greet', 'travel', 'taxi', 'hotel']; // 1.4.9: + taxi, hotel
const THAI_ONLY = /^[\u0E00-\u0E7F\s/]+$/;
const PRIORITIES = ['high', 'normal', 'low'];
const THAI = /[฀-๿]/;
const PHONE = /^\+?\d[\d\s-]*$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasValue = (v) => (typeof v === 'string' && v.trim() !== '') || (isObj(v) && Object.values(v).some((x) => typeof x === 'string' && x.trim()));
const isHttps = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const datedOk = (d, today) => isIsoDate(d) && (!isIsoDate(today) || d <= today);

/** Every item in the file with a path, for checks and for the sources table. */
export function allItems(data) {
  const out = [];
  for (const x of data?.emergency ?? []) out.push({ ...x, path: `emergency.${x.key}` });
  for (const c of data?.contacts ?? []) for (const f of c.fields ?? []) out.push({ ...f, path: `contacts.${c.key}.${f.key}` });
  for (const h of data?.hospitals?.list ?? []) for (const f of h.fields ?? []) out.push({ ...f, path: `hospitals.${h.key}.${f.key}` });
  for (const part of ['phrases', 'conduct']) for (const x of data?.[part]?.items ?? []) out.push({ ...x, path: `${part}.${x.key}` });
  return out;
}

function checkItem(it, sources, today) {
  const errs = [];
  const at = it.path ?? it.key;
  if (typeof it.key !== 'string' || !it.key) errs.push(`${at}.key`);
  if (!INFO_STATUSES.includes(it.status)) return [...errs, `${at}.status`];
  if (it.kind !== undefined && !KINDS.includes(it.kind)) errs.push(`${at}.kind`);
  if (it.status === 'verified-official') {
    if (!hasValue(it.value)) errs.push(`${at}.value`);
    if (!it.source || !isObj(sources?.[it.source])) errs.push(`${at}.source`);
    if (!datedOk(it.checkedAt, today)) errs.push(`${at}.checkedAt`);
  }
  if (it.status === 'user-provided') {
    if (!hasValue(it.value)) errs.push(`${at}.value`);
    if (!datedOk(it.checkedAt, today)) errs.push(`${at}.checkedAt`);
  }
  if (it.status === 'unverified' && (it.value ?? null) !== null) errs.push(`${at}.unverifiedValue`);
  if (it.kind === 'phone' && hasValue(it.value) && !(typeof it.value === 'string' && PHONE.test(it.value))) errs.push(`${at}.phone`);
  if (it.status !== 'verified-official' && THAI.test(JSON.stringify(it.value ?? ''))) errs.push(`${at}.thai`);
  return errs;
}

/** Problems in an info file, as short codes. Empty array = valid. `today` (YYYY-MM-DD) rules out future check dates. */
export function validateInfo(data, today) {
  if (!isObj(data)) return ['info.notObject'];
  const errs = [];
  const sources = isObj(data.sources) ? data.sources : {};
  for (const [k, s] of Object.entries(sources)) {
    // 1.4.9: a source with no https page (thai-language.com) is named as plain text: no link at all, and its site name.
    const linkless = isObj(s) && s.linkless === true && s.url === undefined && hasValue(s.site);
    if (!isObj(s) || !(linkless || (s.linkless === undefined && isHttps(s.url)))) errs.push(`sources.${k}.url`);
    if (!datedOk(s?.checkedAt, today)) errs.push(`sources.${k}.checkedAt`);
    if (s?.type !== undefined && !SOURCE_TYPES.includes(s.type)) errs.push(`sources.${k}.type`);
  }
  for (const x of data.emergency ?? []) if (x.useSource !== undefined && !isObj(sources[x.useSource])) errs.push(`emergency.${x.key}.useSource`);
  for (const x of data.phrases?.items ?? []) {
    const v = x.value ?? {};
    if (!PHRASE_GROUPS.includes(x.group ?? 'phrase')) errs.push(`phrases.${x.key}.group`);
    if (!(typeof v.th === 'string' && THAI_ONLY.test(v.th))) errs.push(`phrases.${x.key}.th`);
    if (!hasValue(v.latin) || !hasValue(v.he)) errs.push(`phrases.${x.key}.sound`);
    if (!hasValue(x.meaning) || !hasValue(x.when)) errs.push(`phrases.${x.key}.meaning`);
    if (!Array.isArray(x.langSources) || !x.langSources.length || x.langSources.some((k) => !isObj(sources[k]))) errs.push(`phrases.${x.key}.langSources`);
    if (x.topic !== undefined ? !TALK_TOPICS.includes(x.topic) : x.group === 'talk') errs.push(`phrases.${x.key}.topic`);
    if (x.note !== undefined && !hasValue(x.note)) errs.push(`phrases.${x.key}.note`);
    if (x.verify !== undefined && !VERIFY.includes(x.verify)) errs.push(`phrases.${x.key}.verify`);
    if (x.useSource !== undefined && !isObj(sources[x.useSource])) errs.push(`phrases.${x.key}.useSource`);
    if (x.sos !== undefined && x.sos !== true) errs.push(`phrases.${x.key}.sos`);
  }
  for (const x of data.conduct?.items ?? []) {
    if (!CONDUCT_TYPES.includes(x.type)) errs.push(`conduct.${x.key}.type`);
    if (!CONDUCT_GROUPS.includes(x.group)) errs.push(`conduct.${x.key}.group`);
  }
  if (!Array.isArray(data.emergency)) errs.push('emergency');
  if (!Array.isArray(data.contacts)) errs.push('contacts');
  if (!isObj(data.hospitals) || !Array.isArray(data.hospitals.list)) errs.push('hospitals');
  for (const h of data.hospitals?.list ?? []) if (!PRIORITIES.includes(h.priority)) errs.push(`hospitals.${h.key}.priority`);
  for (const part of ['phrases', 'conduct']) {
    const p = data[part];
    if (!isObj(p) || !INFO_STATUSES.includes(p.status) || !Array.isArray(p.items)) { errs.push(part); continue; }
    if (p.status !== 'hidden' && p.items.some((x) => x.status !== 'verified-official')) errs.push(`${part}.unsourced`);
  }
  for (const it of allItems(data)) errs.push(...checkItem(it, sources, today));
  // 1.3.9: entry rules (optional). Checked like every item, kept out of allItems so nothing new is listed or shown.
  if (data.entry !== undefined) {
    const e = data.entry;
    if (!isObj(e) || !Array.isArray(e.items)) errs.push('entry');
    else {
      const s = e.stayLimit;
      if (s !== undefined) {
        if (!isObj(s)) errs.push('entry.stayLimit');
        else {
          if (!Number.isInteger(s.days) || s.days <= 0) errs.push('entry.stayLimit.days');
          if (!Array.isArray(s.sources) || !s.sources.length || s.sources.some((k) => !isObj(sources[k]))) errs.push('entry.stayLimit.sources');
          if (!datedOk(s.checkedAt, today)) errs.push('entry.stayLimit.checkedAt');
          if (!isIsoDate(s.effectiveFrom)) errs.push('entry.stayLimit.effectiveFrom');
          if (s.status !== 'verified-official') errs.push('entry.stayLimit.status');
        }
      }
      for (const x of e.items) {
        if (!isObj(x)) { errs.push('entry.items'); continue; }
        errs.push(...checkItem({ ...x, path: `entry.${x.key}` }, sources, today));
      }
    }
  }
  if (data.talk !== undefined) errs.push(...validateTalkText(data.talk)); // 1.3.9 PR 4
  return errs;
}

/** 1.3.9 PR 4: the ready sentences of Travel Talk, in the approved order. */
export const TALK_SENTENCE_KEYS = ['returnTicket', 'hotelBooking', 'screen', 'arrivalCard', 'oneMoment'];

/** Problems in the Travel Talk text of an info file (data/info/<id>.json, "talk"), as short codes. Empty = valid. */
export function validateTalkText(text) {
  if (!text || typeof text !== 'object') return ['talk'];
  const errs = [];
  if (typeof text.declaration !== 'string' || !text.declaration.includes('{exitDate}')) errs.push('talk.declaration');
  for (const k of TALK_SENTENCE_KEYS) if (!hasValue(text.sentences?.[k])) errs.push(`talk.sentences.${k}`);
  for (const k of ['work', 'extension']) if (!hasValue(text[k])) errs.push(`talk.${k}`);
  if (!Array.isArray(text.politeEnd) || text.politeEnd.some((x) => !hasValue(x?.th) || !hasValue(x?.he) || !['man', 'woman'].includes(x?.who))) errs.push('talk.politeEnd');
  return errs;
}

export const isShown = (it) => INFO_STATUSES.includes(it?.status) && it.status !== 'hidden';
const callable = (it) => it?.kind === 'phone' && (it.status === 'verified-official' || it.status === 'user-provided') && typeof it.value === 'string' && PHONE.test(it.value);

/** The emergency button: verified numbers only (owner, 2026-11-22). */
export const emergencyNumbers = (data) => (data?.emergency ?? []).filter((x) => x.status === 'verified-official' && callable(x));

/** tel: link for a phone that is verified or given by the user; null otherwise. */
export const telHref = (it) => (callable(it) ? `tel:${it.value.replace(/[^\d+]/g, '')}` : null);

/** Map search link from a verified address only (Latin first, then Thai). Opened only on tap (rule 5). */
export function mapLink(fields, base) {
  if (typeof base !== 'string' || !base) return null;
  const addr = ['address', 'addressTh'].map((k) => (fields ?? []).find((f) => f.key === k))
    .find((f) => f?.status === 'verified-official' && typeof f.value === 'string' && f.value.trim());
  return addr ? `${base}${encodeURIComponent(addr.value.trim())}` : null;
}

/** The source of an item as { title, url, checkedAt }, or null. */
export const sourceOf = (data, it) => (it?.source && isObj(data?.sources?.[it.source]) ? data.sources[it.source] : null);

/** The user's notes (insurance, policy, own remarks) by key; only text is kept. */
export function cleanNotes(notes) {
  if (!isObj(notes)) return {};
  return Object.fromEntries(Object.entries(notes).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.slice(0, NOTE_MAX)]));
}

/** A copy of trip.info with one note set (trimmed, capped) or removed when empty. Other fields stay. */
export function setNote(info, key, text) {
  const base = isObj(info) ? info : {};
  const notes = cleanNotes(base.notes);
  const v = typeof text === 'string' ? text.trim().slice(0, NOTE_MAX) : '';
  if (v) notes[key] = v; else delete notes[key];
  return { ...base, notes };
}

export const noteOf = (info, key) => cleanNotes(info?.notes)[key] ?? '';

/** The user's own emergency contacts (family etc.), saved on the phone only. Name + callable phone, nothing else. */
export function cleanEmergencyContacts(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((c) => isObj(c) && typeof c.name === 'string' && c.name.trim()
    && typeof c.phone === 'string' && PHONE.test(c.phone.trim()))
    .map((c) => ({ name: c.name.trim().slice(0, 60), phone: c.phone.trim().slice(0, 30) })).slice(0, 20);
}
export function addEmergencyContact(info, name, phone) {
  const base = isObj(info) ? info : {};
  return { ...base, emergencyContacts: cleanEmergencyContacts([...cleanEmergencyContacts(base.emergencyContacts), { name, phone }]) };
}
export function removeEmergencyContact(info, index) {
  const base = isObj(info) ? info : {};
  return { ...base, emergencyContacts: cleanEmergencyContacts(base.emergencyContacts).filter((_, i) => i !== index) };
}

/** Replace one own emergency contact by index. Invalid index or bad name/phone leaves the list unchanged. */
export function updateEmergencyContact(info, index, name, phone) {
  const base = isObj(info) ? info : {};
  const list = cleanEmergencyContacts(base.emergencyContacts);
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return { ...base, emergencyContacts: list };
  const next = cleanEmergencyContacts([{ name, phone }]);
  if (!next.length) return { ...base, emergencyContacts: list };
  list[index] = next[0];
  return { ...base, emergencyContacts: list };
}


/** Shown Thai phrases (group "phrase") and polite particles (group "particle"), in file order. */
const shownPart = (data, part) => (isShown(data?.[part]) ? (data[part].items ?? []).filter((x) => x.status === 'verified-official') : []);
export const phraseItems = (data) => shownPart(data, 'phrases').filter((x) => (x.group ?? 'phrase') === 'phrase');
export const particleItems = (data) => shownPart(data, 'phrases').filter((x) => x.group === 'particle');
/** 1.3.9 PR 4: shown phrases by Travel Talk topic, in TALK_TOPICS order and file order inside each. */
export function talkPhrasesByTopic(data) {
  const out = Object.fromEntries(TALK_TOPICS.map((g) => [g, []]));
  for (const x of shownPart(data, 'phrases')) if (out[x.topic]) out[x.topic].push(x);
  return out;
}

/** 1.4.9: the phrases shown next to the emergency numbers too ("הצילו!"). */
export const sosPhrases = (data) => shownPart(data, 'phrases').filter((x) => x.sos === true);

/** Conduct rules by topic, in CONDUCT_GROUPS order. */
export function conductByGroup(data) {
  const out = Object.fromEntries(CONDUCT_GROUPS.map((g) => [g, []]));
  for (const x of shownPart(data, 'conduct')) if (out[x.group]) out[x.group].push(x);
  return out;
}

/** Every source of an item (its own source, the source of its "when to use" line, its language checks), https only,
 *  without repeats, as { key, title, url, checkedAt, type }. Opened only on tap (RULES.md rule 5). */
export function sourceLinks(data, it) {
  const keys = [it?.source, it?.useSource, ...(Array.isArray(it?.langSources) ? it.langSources : [])].filter(Boolean);
  return [...new Set(keys)].map((k) => ({ key: k, ...data?.sources?.[k] })).filter((s) => isHttps(s.url));
}

/** 1.4.9: every source of an item, like sourceLinks, plus the ones with no https page, which come as
 *  { key, title, site, linkless: true } and are shown as plain text, never as a link. */
export function sourceRefs(data, it) {
  const keys = [it?.source, it?.useSource, ...(Array.isArray(it?.langSources) ? it.langSources : [])].filter(Boolean);
  return [...new Set(keys)].map((k) => ({ key: k, ...data?.sources?.[k] }))
    .filter((s) => (s.linkless === true && typeof s.site === 'string' && s.url === undefined) || isHttps(s.url));
}
