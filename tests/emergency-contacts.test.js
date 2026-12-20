// Emergency contacts (1.7.12): PassportCard in verified list; own contacts add/edit/remove;
 // cards with gold dial; section above "לקרוא לעזרה בתאית"; insurance HTML+JS still present (no Muse crash).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson, readText } from './helpers.js';
import {
  validateInfo, emergencyNumbers, cleanEmergencyContacts,
  addEmergencyContact, removeEmergencyContact, updateEmergencyContact,
} from '../src/js/core/info.js';

const DATA = readJson('data/info/th.json');

test('PassportCard emergency numbers are in the verified emergency list', () => {
  assert.deepEqual(validateInfo(DATA, '2026-12-19'), []);
  const values = emergencyNumbers(DATA).map((x) => x.value);
  assert.ok(values.includes('+972-9-8920930'), 'PassportCard from abroad');
  assert.ok(values.includes('+972-50-670-8544'), 'PassportCard WhatsApp');
  assert.equal(emergencyNumbers(DATA).length, 7);
});

test('own emergency contacts: add, clean, remove; bad phone is dropped', () => {
  let info = addEmergencyContact({}, 'אמא', '050-1234567');
  info = addEmergencyContact(info, '  ', '050-1234567');
  info = addEmergencyContact(info, 'אבא', 'not a phone');
  assert.deepEqual(cleanEmergencyContacts(info.emergencyContacts), [{ name: 'אמא', phone: '050-1234567' }]);
  info = removeEmergencyContact(info, 0);
  assert.deepEqual(info.emergencyContacts, []);
});

test('own emergency contacts: update by index; bad input keeps the previous entry', () => {
  let info = addEmergencyContact({}, 'אמא', '050-1234567');
  info = addEmergencyContact(info, 'אבא', '050-9998888');
  info = updateEmergencyContact(info, 0, 'אמא (חדש)', '050-1112233');
  assert.deepEqual(cleanEmergencyContacts(info.emergencyContacts), [
    { name: 'אמא (חדש)', phone: '050-1112233' },
    { name: 'אבא', phone: '050-9998888' },
  ]);
  const same = updateEmergencyContact(info, 0, '  ', 'not-a-phone');
  assert.deepEqual(cleanEmergencyContacts(same.emergencyContacts), cleanEmergencyContacts(info.emergencyContacts));
  const oob = updateEmergencyContact(info, 9, 'x', '050-1234567');
  assert.deepEqual(cleanEmergencyContacts(oob.emergencyContacts), cleanEmergencyContacts(info.emergencyContacts));
});

test('info screen HTML: own contacts above sos phrase; form card; insurance still present', () => {
  const html = readText('index.html');
  const my = html.indexOf('data-slot="info-my-contacts"');
  const phrase = html.indexOf('data-slot="info-sos-phrase"');
  assert.ok(my > 0 && phrase > my, 'my contacts before sos phrase');
  assert.match(html, /data-slot="info-add-contact"/);
  assert.match(html, /data-action="info-contact-save"/);
  assert.match(html, /data-slot="info-insurance"/);
  assert.match(html, /contacts-172\.css/);
});

test('info-view.js: gold dial cards, edit, null-safe insurance (no Muse crash pattern)', () => {
  const view = readText('src/js/info-view.js');
  assert.match(view, /info-my-card/);
  assert.match(view, /btn-primary info-call/);
  assert.match(view, /info-contact-edit/);
  assert.match(view, /updateEmergencyContact/);
  assert.match(view, /insSlot/);
  assert.doesNotMatch(view, /\$\('\[data-slot="info-insurance"\] details'\)\.open/);
});
