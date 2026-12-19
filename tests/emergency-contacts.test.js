// Emergency contacts (owner, 2026-12-19): PassportCard numbers in the emergency list, plus the user's own
// emergency contacts (family etc.) saved on the phone only. Written before the code (rule 12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from './helpers.js';
import { validateInfo, emergencyNumbers, cleanEmergencyContacts, addEmergencyContact, removeEmergencyContact } from '../src/js/core/info.js';

const DATA = readJson('data/info/th.json');
const TODAY = new Date().toISOString().slice(0, 10);

test('PassportCard emergency numbers are in the verified emergency list', () => {
  assert.deepEqual(validateInfo(DATA, '2026-12-19'), []);
  const values = emergencyNumbers(DATA).map((x) => x.value);
  assert.ok(values.includes('+972-9-8920930'), 'PassportCard from abroad');
  assert.ok(values.includes('+972-50-670-8544'), 'PassportCard WhatsApp');
});

test('own emergency contacts: add, clean, remove; bad phone is dropped', () => {
  let info = addEmergencyContact({}, 'אמא', '050-1234567');
  info = addEmergencyContact(info, '  ', '050-1234567');
  info = addEmergencyContact(info, 'אבא', 'not a phone');
  assert.deepEqual(cleanEmergencyContacts(info.emergencyContacts), [{ name: 'אמא', phone: '050-1234567' }]);
  info = removeEmergencyContact(info, 0);
  assert.deepEqual(info.emergencyContacts, []);
});
