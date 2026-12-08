-- MediBox — DEVELOPMENT / DEMO SEED ONLY. Never run against production.
--
-- Rules for this file:
--  * No fabricated personal health data.
--  * Directory rows are clearly labelled as demo and is_verified = false, so the app shows
--    an "unverified" badge. Replace with verified imports (e.g. DGHS facility registry,
--    DGDA medicine register) before launch — see docs/DEPLOYMENT.md.
--  * No medicine prices are seeded: prices must come from a verified source.

insert into public.medicine_catalog (brand_name, generic_name, strength, dosage_form, manufacturer, source)
values
  ('Napa', 'Paracetamol', '500 mg', 'Tablet', 'Beximco Pharmaceuticals Ltd.', 'DEMO SEED — verify against DGDA register'),
  ('Ace', 'Paracetamol', '500 mg', 'Tablet', 'Square Pharmaceuticals PLC', 'DEMO SEED — verify against DGDA register'),
  ('Seclo', 'Omeprazole', '20 mg', 'Capsule', 'Square Pharmaceuticals PLC', 'DEMO SEED — verify against DGDA register'),
  ('Monas', 'Montelukast', '10 mg', 'Tablet', 'ACME Laboratories Ltd.', 'DEMO SEED — verify against DGDA register'),
  ('Fexo', 'Fexofenadine', '120 mg', 'Tablet', 'Square Pharmaceuticals PLC', 'DEMO SEED — verify against DGDA register')
on conflict do nothing;

-- Two textbook interactions, included so the safety check can be exercised in development.
-- Must be re-reviewed by a medical reviewer before production use.
insert into public.medicine_interactions (generic_a, generic_b, severity, description_en, description_bn, source)
values
  ('aspirin', 'warfarin', 'major',
   'Taking these together increases the risk of serious bleeding. Do not combine unless your doctor has told you to.',
   'একসাথে সেবন করলে মারাত্মক রক্তপাতের ঝুঁকি বাড়ে। চিকিৎসকের পরামর্শ ছাড়া একসাথে খাবেন না।',
   'DEMO SEED — warfarin prescribing information; requires medical review'),
  ('clopidogrel', 'omeprazole', 'moderate',
   'Omeprazole can reduce how well clopidogrel works. Ask your doctor whether a different stomach medicine is better.',
   'ওমিপ্রাজল ক্লোপিডোগ্রেলের কার্যকারিতা কমাতে পারে। অন্য গ্যাস্ট্রিকের ওষুধ ভালো হবে কিনা চিকিৎসককে জিজ্ঞাসা করুন।',
   'DEMO SEED — clopidogrel prescribing information; requires medical review')
on conflict do nothing;

insert into public.hospitals (name_en, name_bn, facility_type, division, district, address, latitude, longitude, is_24_7, services, source, is_verified)
values
  ('Demo General Hospital (sample)', 'ডেমো জেনারেল হাসপাতাল (নমুনা)', 'government_hospital', 'Dhaka', 'Dhaka',
   'Sample address — not a real facility', 23.7260, 90.3970, true, array['Emergency', 'Medicine', 'Surgery'], 'DEMO SEED', false),
  ('Demo Private Clinic (sample)', 'ডেমো প্রাইভেট ক্লিনিক (নমুনা)', 'clinic', 'Dhaka', 'Dhaka',
   'Sample address — not a real facility', 23.7510, 90.3900, false, array['General practice'], 'DEMO SEED', false)
on conflict do nothing;

insert into public.pharmacies (name_en, name_bn, division, district, address, latitude, longitude, is_24_7, source, is_verified)
values
  ('Demo Pharmacy (sample)', 'ডেমো ফার্মেসি (নমুনা)', 'Dhaka', 'Dhaka', 'Sample address — not a real pharmacy', 23.7400, 90.3950, true, 'DEMO SEED', false)
on conflict do nothing;
