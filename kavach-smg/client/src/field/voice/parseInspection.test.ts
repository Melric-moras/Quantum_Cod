import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseIndianAmount, parseInspection } from './parseInspection';

test('Case 1: full unpunctuated Emergency sentence', () => {
  const input =
    'Vehicle number KA 14 CD 5678 Truck Exit Emergency Driver name Ramesh Kumar Coming from Thirthahalli Going to Shivamogga Reason Cash Cash amount 2,50,000.';
  const res = parseInspection(input);

  assert.equal(res.fields.vehicle_no, 'KA14CD5678');
  assert.equal(res.fields.vehicle_type, 'truck');
  assert.equal(res.fields.movement, 'exit');
  assert.equal(res.fields.result, 'emergency');
  assert.equal(res.fields.driver_name, 'Ramesh Kumar');
  assert.equal(res.fields.source, 'Thirthahalli');
  assert.equal(res.fields.destination, 'Shivamogga');
  assert.equal(res.fields.reason, 'cash');
  assert.equal(res.fields.cash_goods?.[0]?.cash_amount, 250000);
  assert.equal(res.incomplete_plate, false);
  assert.ok(res.accordions.includes('driver'));
  assert.ok(res.accordions.includes('cash_goods'));
  assert.ok(res.accordions.includes('seizure'));
});

test('Case 2: incomplete plate fills heard text and warns', () => {
  const input = 'Vehicle number K 14, CD 5678.';
  const res = parseInspection(input);

  assert.equal(res.fields.vehicle_no, 'K14CD5678');
  assert.equal(res.incomplete_plate, true);
  assert.ok(res.warnings.some((w) => /incomplete|non-standard/i.test(w)));
});

test('Case 3: multi-passenger seized check with spoken Indian lakh amount', () => {
  const input =
    'Vehicle number KA 20 MC 7342, car, entry, seized, driver name Abdul Rahim, reason cash, cash amount three lakh seventy five thousand, passenger one name Kiran, passenger two name Deepa, coming from Mangaluru, going to Shivamogga';
  const res = parseInspection(input);

  assert.equal(res.fields.vehicle_no, 'KA20MC7342');
  assert.equal(res.fields.vehicle_type, 'car');
  assert.equal(res.fields.movement, 'entry');
  assert.equal(res.fields.result, 'seized');
  assert.equal(res.fields.driver_name, 'Abdul Rahim');
  assert.equal(res.fields.reason, 'cash');
  assert.equal(res.fields.cash_goods?.[0]?.cash_amount, 375000);
  assert.equal(res.fields.passengers?.[0]?.passenger_name, 'Kiran');
  assert.equal(res.fields.passengers?.[1]?.passenger_name, 'Deepa');
  assert.equal(res.fields.source, 'Mangaluru');
  assert.equal(res.fields.destination, 'Shivamogga');
  assert.equal(res.incomplete_plate, false);
});

test('Case 4: chatter sentence fills nothing', () => {
  const input = 'Hello, testing, one two three';
  const res = parseInspection(input);

  assert.deepEqual(res.fields, {});
  assert.equal(res.filled.length, 0);
  assert.ok(res.unmatched.length > 0);
});

test('NATO alphabet, double digits, and state code without keyword', () => {
  const res = parseInspection('Kilo Alpha 14 Mike Alpha double four double two');
  assert.equal(res.fields.vehicle_no, 'KA14MA4422');
  assert.equal(res.incomplete_plate, false);

  const plain = parseInspection('KA 14 CD 5678');
  assert.equal(plain.fields.vehicle_no, 'KA14CD5678');
  assert.equal(plain.incomplete_plate, false);

  const shortPlate = parseInspection('Vehicle number K 14');
  assert.equal(shortPlate.fields.vehicle_no, 'K14');
  assert.equal(shortPlate.incomplete_plate, true);
});

test('all remaining fields: phone, licence, count, purpose, expiry, goods, proof, case_no', () => {
  const res = parseInspection(
    'driver phone 9876543210 licence KA14 20220012345 passenger count 4 purpose election rally document type insurance document status valid expiry 15 May 2026 goods type Liquor quantity 20 bottles goods value 1.5 lakh owner name Mohan proof not shown case number 42'
  );
  assert.equal(res.fields.driver_phone, '9876543210');
  assert.equal(res.fields.licence_no, 'KA1420220012345');
  assert.equal(res.fields.passenger_count, 4);
  assert.equal(res.fields.purpose, 'election rally');
  assert.equal(res.fields.documents?.[0]?.doc_type, 'insurance');
  assert.equal(res.fields.documents?.[0]?.doc_status, 'valid');
  assert.equal(res.fields.documents?.[0]?.expiry_date, '2026-05-15');
  assert.equal(res.fields.cash_goods?.[0]?.goods_type, 'Liquor');
  assert.equal(res.fields.cash_goods?.[0]?.quantity, '20 bottles');
  assert.equal(res.fields.cash_goods?.[0]?.goods_value, 150000);
  assert.equal(res.fields.cash_goods?.[0]?.owner_name, 'Mohan');
  assert.equal(res.fields.cash_goods?.[0]?.proof_status, 'not_shown');
  assert.equal(res.fields.case_no, 42);
  assert.equal(res.has_id_number, true);
});

test('Indian currency amount variants', () => {
  assert.equal(parseIndianAmount('2,50,000'), 250000);
  assert.equal(parseIndianAmount('2.5 lakh'), 250000);
  assert.equal(parseIndianAmount('2 lakh'), 200000);
  assert.equal(parseIndianAmount('two lakh fifty thousand'), 250000);
  assert.equal(parseIndianAmount('three lakh seventy five thousand'), 375000);
});

test('change X to Y, clear X, filler words, aadhaar, and ID warning', () => {
  const res = parseInspection(
    'um driver name Ravi uh change driver name to Suresh document type aadhaar document number 1234 5678 9012 document status expired clear remarks please remarks suspicious bag'
  );
  assert.equal(res.fields.driver_name, 'Suresh');
  assert.equal(res.fields.documents?.[0]?.doc_type, 'aadhaar');
  assert.equal(res.fields.documents?.[0]?.doc_number, '123456789012');
  assert.equal(res.fields.documents?.[0]?.doc_status, 'expired');
  assert.equal(res.fields.remarks, 'suspicious bag');
  assert.equal(res.has_id_number, true);
  assert.ok(res.warnings.some((w) => /verify id/i.test(w)));

  const cleared = parseInspection('driver name Ravi clear driver name');
  assert.equal(cleared.fields.driver_name, undefined);
  assert.ok(cleared.cleared.includes('driver_name'));
});
