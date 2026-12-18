// Run with: node --test
// Sample emails below use fictional shops and products.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../public/email-import.js');

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
const encWord = (s) => `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;

const plainOrder = `From: "ShopKart.in" <auto-confirm@shopkart.in>
Subject: Your ShopKart.in order of "Sitwell Ergo Chair - Black" and 1 more item
Date: Tue, 12 Mar 2024 10:15:00 +0530
Content-Type: text/plain; charset=utf-8

Hello,
Thanks for your order.
Sitwell Ergo Chair - Black   Qty: 1   ₹19,999.00
Cable organiser   Qty: 1   ₹1,500.00
Order Total: ₹21,499.00
`;

const shippedDup = `From: ShopKart.in <shipment-tracking@shopkart.in>
Subject: Shipped: "Sitwell Ergo Chair - Black"
Date: Thu, 14 Mar 2024 09:00:00 +0530
Content-Type: text/plain

Your package is on the way.
`;

const htmlBase64 = `From: Kettlewise Store <no-reply@mail.kettlewise.com>
Subject: ${encWord('Order Confirmed: Kettlewise Air Fryer 4L ✓')}
Date: Sat, 05 Aug 2023 18:30:00 +0000
MIME-Version: 1.0
Content-Type: multipart/alternative; boundary="b1"

--b1
Content-Type: text/html; charset=UTF-8
Content-Transfer-Encoding: base64

${b64('<html><head><style>td{color:red}</style></head><body><table><tr><td>Kettlewise Air Fryer 4L</td><td>&#8377;6,499</td></tr><tr><td>Grand Total</td><td>&#8377;6,499.00</td></tr></table></body></html>')}
--b1--
`;

const qpCourse = `From: Brightpath Learning <hello@brightpath.example>
Subject: You're enrolled in Brightpath Data Science Course!
Date: Mon, 02 Jan 2023 08:00:00 +0530
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: quoted-printable

Welcome aboard. Your payment was successful.=0A
Amount paid: Rs. 45,000 for the self-paced track. We hope you enjoy the =
course =E2=80=94 the Brightpath team
`;

const forwarded = `From: Me <me@example.com>
Subject: Fwd: Your order receipt
Date: Wed, 10 Dec 2025 10:00:00 +0530
Content-Type: text/plain

---------- Forwarded message ---------
Order date: 14 March 2024
Item: Tidewave Pro earbuds
Total: $99.00
`;

const marketing = `From: ShopKart.in <deals@shopkart.in>
Subject: Flash sale: 50% off on chairs, order now
Date: Tue, 12 Mar 2024 10:15:00 +0530
Content-Type: text/plain

Big savings.
`;

const refund = `From: ShopKart.in <auto-confirm@shopkart.in>
Subject: Refund processed for your order #402-1234567
Date: Tue, 12 Mar 2024 10:15:00 +0530
Content-Type: text/plain

Refund of ₹1,500.
`;

test('plain-text order: name from subject, labelled total wins, date from header', () => {
  const c = E.parseMessage(plainOrder);
  assert.equal(c.name, 'Sitwell Ergo Chair - Black');
  assert.equal(c.price, 21499);
  assert.equal(c.currency, 'INR');
  assert.equal(c.priceSure, true);
  assert.equal(c.date, '2024-03-12');
  assert.equal(c.category, 'furniture');
  assert.equal(c.merchant, 'ShopKart.in');
});

test('base64 HTML with encoded subject', () => {
  const c = E.parseMessage(htmlBase64);
  assert.equal(c.name, 'Kettlewise Air Fryer 4L ✓');
  assert.equal(c.price, 6499);
  assert.equal(c.category, 'kitchen');
  assert.equal(c.date, '2023-08-05');
  assert.equal(c.merchant, 'Kettlewise Store');
});

test('quoted-printable course enrolment', () => {
  const c = E.parseMessage(qpCourse);
  assert.equal(c.name, 'Brightpath Data Science Course');
  assert.equal(c.price, 45000);
  assert.equal(c.category, 'course');
});

test('forwarded email: order date in body beats forward date; foreign currency kept', () => {
  const c = E.parseMessage(forwarded);
  assert.equal(c.name, 'Tidewave Pro earbuds');
  assert.equal(c.date, '2024-03-14');
  assert.equal(c.currency, 'USD');
  assert.equal(c.price, 99);
  assert.equal(c.category, 'audio');
});

test('marketing and refund emails are ignored', () => {
  assert.equal(E.parseMessage(marketing), null);
  assert.equal(E.parseMessage(refund), null);
});

test('shipping email merges into the order, keeping order price and earliest date', () => {
  const list = E.dedupe([E.parseMessage(shippedDup), E.parseMessage(plainOrder)]);
  assert.equal(list.length, 1);
  assert.equal(list[0].price, 21499);
  assert.equal(list[0].date, '2024-03-12');
});

test('pasted text without headers', () => {
  const c = E.parseMessage('Order confirmed: Northloom Hybrid Mattress (Queen)\nOrdered on 3 Feb 2024\nTotal amount: ₹38,000', { force: true });
  assert.equal(c.name, 'Northloom Hybrid Mattress (Queen)');
  assert.equal(c.price, 38000);
  assert.equal(c.date, '2024-02-03');
  assert.equal(c.category, 'mattress');
});

test('mbox scan splits messages and pre-filters on headers', async () => {
  const mbox = [plainOrder, marketing, htmlBase64, refund, qpCourse]
    .map((m, i) => `From ${i}@x Tue Mar 12 10:15:00 2024\n${m}`)
    .join('\n');
  const file = new File([mbox], 'mail.mbox');
  const found = [];
  const total = await E.scanMbox(file, {
    onMessage: (raw) => { if (E.looksLikeOrder(raw)) found.push(E.parseMessage(raw)); },
  });
  assert.equal(total, 5);
  assert.deepEqual(found.filter(Boolean).map((c) => c.price).sort((a, b) => a - b), [6499, 21499, 45000]);
});
